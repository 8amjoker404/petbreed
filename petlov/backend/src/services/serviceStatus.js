const {query}=require('../config/db');
const {env}=require('../config/env');
const {getRedis}=require('../config/redis');
const nodemailer=require('nodemailer');
const {performance}=require('node:perf_hooks');
const tasks=new Map();
function trackTask(name,intervalMs,work){
 const entry={name,intervalMs,lastSuccess:null,lastFailure:null,running:false};
 tasks.set(name,entry);
 return async()=>{if(entry.running)return;entry.running=true;try{await work();entry.lastSuccess=new Date().toISOString()}catch(error){entry.lastFailure=new Date().toISOString();throw error}finally{entry.running=false}};
}
async function bounded(work,ms=4000){
 let timer;try{return await Promise.race([Promise.resolve().then(work),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Check timed out')),ms)})])}finally{clearTimeout(timer)}
}
async function redisHealth(){
 if(!env.redisUrl)return 'not_configured';
 const c=getRedis();if(!c)return 'down';
 try{await bounded(async()=>{if(c.status==='wait')await c.connect();await c.ping()});return 'up'}catch{return 'down'}
}
let smtpCache=null,smtpPending=null;
async function smtpHealth(){
 if(env.isTest)return {status:'test',checkedAt:null};
 if(!env.smtp.host)return {status:'not_configured',checkedAt:null};
 if(smtpCache&&Date.now()-smtpCache.at<60000)return smtpCache;
 if(smtpPending)return smtpPending;
 smtpPending=(async()=>{
 const t=nodemailer.createTransport({host:env.smtp.host,port:env.smtp.port,secure:env.smtp.secure,auth:env.smtp.user?{user:env.smtp.user,pass:env.smtp.password}:undefined,connectionTimeout:3000,greetingTimeout:3000,socketTimeout:4000});
 let status='down';try{await bounded(()=>t.verify(),5000);status='up'}catch{}finally{t.close()}
 smtpCache={status,at:Date.now(),checkedAt:new Date().toISOString()};return smtpCache
 })().finally(()=>{smtpPending=null});
 return smtpPending;
}
function heartbeatState(age,limit){return age==null?'unknown':!Number.isFinite(Number(age))||Number(age)<0||Number(age)>limit?'stale':'up'}
async function snapshot(){
 const started=performance.now();
 const db=await bounded(async()=>{const start=performance.now();await query('SELECT 1');return Math.round(performance.now()-start)}).then(latencyMs=>({status:'up',latencyMs}),()=>({status:'down',latencyMs:null}));
 let workers=[],chains=[],wallets=null;
 if(db.status==='up'){
 [workers,chains,wallets]=await Promise.all([
 bounded(()=>query('SELECT worker_name,beat_at,TIMESTAMPDIFF(SECOND,beat_at,CURRENT_TIMESTAMP(3)) AS age FROM worker_heartbeats')).then(rows=>['notifications','payments','maintenance','care-reminders'].map(name=>{const r=rows.find(x=>x.worker_name===name);return {name,status:heartbeatState(r?.age,120),checkedAt:r?.beat_at??null}}),()=>[]),
 bounded(()=>query('SELECT network_code,status,checked_at,TIMESTAMPDIFF(SECOND,checked_at,CURRENT_TIMESTAMP(3)) AS age FROM chain_worker_heartbeats')).then(rows=>['bitcoin','ethereum','tron','solana','bnb'].map(network=>{const r=rows.find(x=>x.network_code===network);return {network,status:env.paymentMode!=='live'?'disabled':heartbeatState(r?.age,180)==='up'?(r.status==='ok'?'up':'down'):heartbeatState(r?.age,180),checkedAt:r?.checked_at??null}}),()=>[]),
 bounded(()=>query('SELECT COUNT(*) AS total FROM receiving_wallets WHERE enabled=1')).then(rows=>Number(rows[0].total),()=>null)
 ]);
 }
 const [redis,smtp]=await Promise.all([redisHealth(),smtpHealth()]);
 const optional=(configured)=>configured?'configured':env.isProduction?'not_configured':'standby';
 return {checkedAt:new Date().toISOString(),checkDurationMs:Math.round(performance.now()-started),uptimeSeconds:Math.floor(process.uptime()),database:db.status,databaseLatencyMs:db.latencyMs,redis,smtp:smtp.status,smtpCheckedAt:smtp.checkedAt,smtpConfigured:!!env.smtp.host,storage:env.storageDriver,objectStorageConfigured:!!(env.r2.bucket&&env.r2.accessKeyId&&env.r2.secretAccessKey),paymentMode:env.paymentMode,animalSalesMode:env.animalSalesMode,activeWallets:wallets,turnstileConfigured:!!env.turnstileSecret,malwareScannerConfigured:!!env.clamav.host,aiConfigured:!!(env.ai.apiKey&&env.ai.baseUrl),turnstile:optional(!!env.turnstileSecret),malwareScanner:optional(!!env.clamav.host),ai:optional(!!(env.ai.apiKey&&env.ai.baseUrl)),workers,chains,localTasks:[...tasks.values()].map(t=>({...t,status:t.lastFailure&&(!t.lastSuccess||t.lastFailure>=t.lastSuccess)?'down':heartbeatState(t.lastSuccess?(Date.now()-Date.parse(t.lastSuccess))/1000:null,Math.max(120,t.intervalMs/1000*4))}))};
}
module.exports={snapshot,trackTask,heartbeatState};
