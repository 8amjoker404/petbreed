const {query,exec,withTransaction}=require('../config/db');
const {AppError}=require('../utils/errors');
const {normalizeAddress}=require('./orderDesk');
const fields='id,label,recipient,line1,line2,city,region,postal_code AS postalCode,country_code AS countryCode,phone,is_default AS isDefault';
const missing=()=>new AppError(404,'address_not_found','That saved address was not found.');
function labelFor(input){const label=String(input.label||'Home').trim();if(!label||label.length>40)throw new AppError(400,'invalid_label','Enter an address label of up to 40 characters.');return label;}
async function list(user){return query('SELECT '+fields+' FROM user_addresses WHERE user_id=? ORDER BY is_default DESC,id DESC',[user.id]);}
async function get(run,userId,id){if(!/^\d+$/.test(String(id)))throw missing();const [row]=await run('SELECT '+fields+' FROM user_addresses WHERE user_id=? AND id=?',[userId,id]);if(!row)throw missing();return row;}
async function locked(user,fn){return withTransaction(async c=>{await exec(c,'SELECT id FROM users WHERE id=? FOR UPDATE',[user.id]);return fn(c,(sql,p)=>exec(c,sql,p));});}
async function select(run,user,id){await get(run,user.id,id);await run('UPDATE user_addresses SET is_default=(id=?) WHERE user_id=?',[id,user.id]);}
async function save(user,input,id=null){return locked(user,async(c,run)=>{
 const a=await normalizeAddress(c,input),label=labelFor(input);if(!a)throw new AppError(400,'invalid_address','Enter an address.');
 const values=[label,a.recipient,a.line1,a.line2,a.city,a.region,a.postalCode,a.countryCode,a.phone];
 if(id!==null){await get(run,user.id,id);await run('UPDATE user_addresses SET label=?,recipient=?,line1=?,line2=?,city=?,region=?,postal_code=?,country_code=?,phone=? WHERE user_id=? AND id=?',[...values,user.id,id]);}
 else{const [count]=await run('SELECT COUNT(*) AS n FROM user_addresses WHERE user_id=?',[user.id]);if(Number(count.n)>=30)throw new AppError(409,'address_limit','Remove a saved address before adding another.');const result=await run('INSERT INTO user_addresses(user_id,label,recipient,line1,line2,city,region,postal_code,country_code,phone) VALUES (?,?,?,?,?,?,?,?,?,?)',[user.id,...values]);id=String(result.insertId);}
 await select(run,user,id);return get(run,user.id,id);
 });}
async function choose(user,id){return locked(user,async(c,run)=>{await select(run,user,id);return get(run,user.id,id);});}
async function remove(user,id){return locked(user,async(c,run)=>{const row=await get(run,user.id,id);await run('DELETE FROM user_addresses WHERE user_id=? AND id=?',[user.id,id]);if(Number(row.isDefault)){const [next]=await run('SELECT id FROM user_addresses WHERE user_id=? ORDER BY id DESC LIMIT 1',[user.id]);if(next)await select(run,user,next.id);}return {removed:true};});}
module.exports={list,get,save,choose,remove};
