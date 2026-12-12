const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('fs'),path=require('path'),mysql=require('mysql2/promise');
const uuid=()=>crypto.randomUUID();
async function migrateDisposable(){
 const connection=await mysql.createConnection({uri:process.env.DATABASE_URL,multipleStatements:true,allowPublicKeyRetrieval:true});
 try{
  await connection.query(`CREATE TABLE IF NOT EXISTS schema_migrations (id VARCHAR(255) NOT NULL, applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), PRIMARY KEY (id)) ENGINE=InnoDB`);
  const [appliedRows]=await connection.query('SELECT id FROM schema_migrations');
  const applied=new Set(appliedRows.map(row=>row.id));
  const dir=path.join(__dirname,'../../database/migrations');
  const files=fs.readdirSync(dir).filter(file=>file.endsWith('.sql')).sort();
  let countriesReady=false;
  for(const file of files){
   if(applied.has(file))continue;
   if(!countriesReady&&file>'024_country_directory.sql'){
    const later=files.filter(name=>name>'024_country_directory.sql').map(name=>fs.readFileSync(path.join(dir,name),'utf8')).join('\n');
    const codes=[...new Set([...later.matchAll(/\('([A-Z]{2})'/g)].map(match=>match[1]).concat('US'))];
    await connection.query("INSERT IGNORE INTO currencies(code,name,minor_scale,symbol) VALUES('USD','US dollar',2,'$')");
    await connection.query(`INSERT IGNORE INTO countries(code,name,default_currency) VALUES ${codes.map(code=>`('${code}','${code}','USD')`).join(',')}`);
    countriesReady=true;
   }
   await connection.query(fs.readFileSync(path.join(dir,file),'utf8'));
   await connection.query('INSERT INTO schema_migrations(id) VALUES (?)',[file]);
  }
 }finally{await connection.end()}
}
async function main(){
 if(new URL(process.env.DATABASE_URL).pathname!=='/petlov_refund_test')throw Error('Disposable refund database required');
 const root=await mysql.createConnection({host:'127.0.0.1',user:'root',password:'petlov_root_dev',allowPublicKeyRetrieval:true});
 await root.query('CREATE DATABASE IF NOT EXISTS petlov_refund_test');
 await root.query("GRANT ALL PRIVILEGES ON petlov_refund_test.* TO 'petlov'@'%'");await root.end();
 await migrateDisposable();
 const {query,pool,withTransaction}=require('../src/config/db');
 try{
 const s=require('../src/services/refundWorkflow');
 await query("INSERT IGNORE INTO currencies(code,name,minor_scale,symbol) VALUES('USD','US Dollar',2,'$')");
 await query("INSERT IGNORE INTO countries(code,name,default_currency) VALUES('US','United States','USD')");
 async function user(){return (await query("INSERT INTO users(public_id,email,password_hash,status,country_code) VALUES(?,?,?,'active','US')",[uuid(),uuid()+'@example.invalid','test-only'])).insertId}
 const buyer=await user(),admin=await user(),other=await user(),id=uuid();
 const org=(await query("INSERT INTO organizations(public_id,owner_user_id,name,slug,kind,status,country_code) VALUES(?,?, 'Test seller',?,'platform','active','US')",[uuid(),admin,uuid()])).insertId;
 const o=(await query("INSERT INTO orders(public_id,user_id,status,currency_code,country_code,subtotal_minor,total_minor) VALUES(?,?,'paid','USD','US',1000,1000)",[id,buyer])).insertId;
 await query("INSERT INTO seller_orders(order_id,organization_id,status,subtotal_minor,total_minor) VALUES(?,?,'refund_pending',1000,1000)",[o,org]);
 const pi=uuid(),intent=(await query("INSERT INTO payment_intents(public_id,order_id,provider_code,method_code,amount_minor,currency_code,status) VALUES(?,?,'chain','crypto',1000,'USD','confirmed')",[pi,o])).insertId;
 await query("INSERT INTO payment_quotes(public_id,intent_id,asset_code,network_code,fiat_amount_minor,fiat_currency,crypto_amount,rate,pay_address,expires_at) VALUES(?,?,'BTC','bitcoin',1000,'USD',0.0001,100000,'test',DATE_ADD(NOW(),INTERVAL 1 DAY))",[uuid(),intent]);
 await query("INSERT INTO payment_transactions(intent_id,provider_event_id,tx_reference,crypto_amount,confirmations,status) VALUES(?,?,?,?,3,'confirmed')",[intent,uuid(),'a'.repeat(64),'0.0001']);
 await withTransaction(c=>require('../src/services/ledgerService').post(c,{description:'Test original payment',referenceType:'payment_intent',referenceId:pi,entries:[{code:'platform_clearing',name:'Clearing',accountType:'asset',currency:'USD',direction:'debit',amountMinor:1000},{code:'seller_payable:'+o,name:'Payable',accountType:'liability',currency:'USD',direction:'credit',amountMinor:1000}]}));
 const b={id:buyer},a={id:admin},wallet='17PMZBWLJdHPac31mXd38pcqgWHxEM8W7T',corrected='1BoatSLRHtKNngkdXEeobR76b53LETtpyT';
 let r=await s.get(b,id);assert.equal(r.status,'awaiting_wallet');
 await assert.rejects(()=>s.get({id:other},id),e=>e.status===404||e.code==='not_found');
 await assert.rejects(()=>s.mutate(b,id,{action:'submit',revision:0,address:'invalid',confirmed:true}));
 r=await s.mutate(b,id,{action:'submit',revision:0,address:wallet,confirmed:true});assert.equal(r.status,'under_review');
 await assert.rejects(()=>s.mutate(a,id,{action:'sent',revision:r.revision,address:wallet,confirmed:true},true));
 const earlier='1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
 r=await s.mutate(a,id,{action:'edit_wallet',revision:r.revision,address:earlier},true);assert.equal(r.status,'under_review');assert.equal(r.destinationAddress,earlier);
 r=await s.mutate(a,id,{action:'approve',revision:r.revision,address:earlier,confirmed:true},true);assert.equal(r.status,'approved');
 r=await s.mutate(a,id,{action:'edit_wallet',revision:r.revision,address:corrected,note:'Test correction'},true);assert.equal(r.status,'approved');assert.equal(r.destinationAddress,corrected);assert.equal(r.originalAddress,wallet);assert.ok(r.approvedAt);
 await assert.rejects(()=>s.mutate(b,id,{action:'confirm_wallet',revision:r.revision,address:corrected,confirmed:true}));
 r=await s.mutate(a,id,{action:'sent',revision:r.revision,address:corrected,confirmed:true},true);assert.equal(r.status,'sent');assert.equal(r.txReference,null);
 const buyerView=await s.get(b,id);assert.equal(Object.hasOwn(buyerView,'txReference'),false);assert.equal((await query('SELECT status FROM orders WHERE id=?',[o]))[0].status,'paid');
 await assert.rejects(()=>s.mutate(a,id,{action:'sent',revision:r.revision,address:corrected,confirmed:true},true));
 await assert.rejects(()=>s.mutate(a,id,{action:'verify',revision:r.revision},true));
 const [sched]=await query('SELECT sent_at,complete_after FROM crypto_refund_requests q JOIN orders o ON o.id=q.order_id WHERE o.public_id=?',[id]);
 const delay=new Date(sched.complete_after)-new Date(sched.sent_at);
 assert.ok(delay>=10*60*1000&&delay<=15*60*1000);
 await s.settleDueRefunds(new Date(new Date(sched.sent_at).getTime()+9*60*1000));
 assert.equal((await s.get(b,id)).status,'sent');
 await s.settleDueRefunds(new Date(sched.complete_after));
 assert.equal((await s.get(b,id)).status,'completed');
 assert.equal((await query('SELECT status FROM orders WHERE id=?',[o]))[0].status,'refunded');
 assert.equal(r.events.some(e=>e.action==='wallet_corrected'),false);
 assert.equal(r.events.filter(e=>e.action==='wallet_submitted').length,1);
 assert.equal(Number((await query("SELECT COUNT(*) n FROM crypto_refund_events e JOIN crypto_refund_requests q ON q.id=e.request_id WHERE q.public_id=? AND e.action='wallet_corrected'",[r.id]))[0].n),0);
 console.log('PASS isolated wallet submission, ownership, invalid wallet, approval, correction, sent without a transaction reference, buyer view omits the reference, revision lock, and no address-correction history');
 }finally{await pool.end()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
