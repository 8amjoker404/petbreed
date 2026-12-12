const {exec,withTransaction,query}=require('../config/db');
const {AppError}=require('../utils/errors');
const {uuid}=require('../utils/cryptoBox');
const {validateAddress,assetByCode,CONFIRMATIONS}=require('../integrations/chain/assets');
const {adapterFor}=require('../integrations/chain/adapters');
const {toMinor}=require('../utils/money');
const {audit}=require('./auditService');
const {notify}=require('./notificationService');
const {post}=require('./ledgerService');
const logger=require('../utils/logger');
const fail=(message,code='refund_unavailable')=>{throw new AppError(409,code,message)};
const trim=(x)=>typeof x==='string'?x.trim():'';
function hashFor(network,x){
 const v=trim(x);
 if(network==='solana')return /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(v)?v:null;
 if(network==='ethereum'||network==='bnb')return /^0x[a-fA-F0-9]{64}$/.test(v)?v.toLowerCase():null;
 return /^[a-fA-F0-9]{64}$/.test(v)?v.toLowerCase():null;
}
async function eligibility(c,o){
 if(o.status!=='paid')fail('Only a confirmed, paid order can enter this refund workflow.');
 const [hold]=await exec(c,"SELECT COUNT(*) n FROM seller_orders WHERE order_id=? AND status='refund_pending'",[o.id]);
 if(!Number(hold.n))fail('This order is not under refund review.');
 const [fulfilled]=await exec(c,"SELECT COUNT(*) n FROM order_items WHERE order_id=? AND fulfillment_status NOT IN ('pending','cancelled')",[o.id]);
 const [transfers]=await exec(c,"SELECT COUNT(*) n FROM animal_transfers WHERE order_id=? AND (status='completed' OR buyer_confirmed_at IS NOT NULL OR seller_confirmed_at IS NOT NULL)",[o.id]);
 const [shipped]=await exec(c,"SELECT COUNT(*) n FROM shipments s JOIN seller_orders so ON so.id=s.seller_order_id WHERE so.order_id=? AND s.status IN ('shipped','delivered')",[o.id]);
 const [transport]=await exec(c,"SELECT COUNT(*) n FROM animal_delivery_tracking WHERE order_id=? AND status IN ('in_transit','delivered')",[o.id]);
 const [collection]=await exec(c,"SELECT COUNT(*) n FROM order_collections WHERE order_id=? AND status='collected'",[o.id]);
 if([fulfilled,transfers,shipped,transport,collection].some(r=>Number(r.n)))fail('Some items have already been fulfilled. Contact support for an individual refund assessment.');
 const [ambiguous]=await exec(c,"SELECT COUNT(*) n FROM order_items i WHERE i.order_id=? AND i.item_type='product' AND i.fulfillment_status='pending' AND (SELECT COUNT(*) FROM inventory inv WHERE inv.variant_id=i.variant_id)<>1",[o.id]);
 if(Number(ambiguous.n))fail('Inventory allocation requires individual reconciliation before a full refund.');
 const [p]=await exec(c,"SELECT pi.id,pi.currency_code,pi.amount_minor,q.asset_code,q.network_code,q.crypto_amount FROM payment_intents pi JOIN payment_quotes q ON q.intent_id=pi.id WHERE pi.order_id=? AND pi.status='confirmed' AND pi.method_code='crypto' ORDER BY q.id DESC LIMIT 1",[o.id]);
 if(!p||!assetByCode(p.asset_code)?.networks.includes(p.network_code)||BigInt(p.amount_minor)!==BigInt(o.total_minor))fail('A matching confirmed cryptocurrency payment could not be found.');
 const [prior]=await exec(c,"SELECT COUNT(*) n FROM payment_refunds WHERE intent_id=? AND status NOT IN ('failed','provider_unavailable')",[p.id]);
 if(Number(prior.n))fail('An existing refund record requires reconciliation before proceeding.');
 const [tx]=await exec(c,"SELECT crypto_amount FROM payment_transactions WHERE intent_id=? AND status='confirmed' ORDER BY id DESC LIMIT 1",[p.id]);
 if(!tx||toMinor(tx.crypto_amount,assetByCode(p.asset_code).scale)!==toMinor(p.crypto_amount,assetByCode(p.asset_code).scale))fail('Original payment amount requires reconciliation.');
 return p;
}
async function lockedOrder(c,id,user,admin){
 const [o]=await exec(c,'SELECT * FROM orders WHERE public_id=?'+(admin?'':' AND user_id=?')+' FOR UPDATE',admin?[id]:[id,user.id]);
 if(!o)throw new AppError(404,'not_found','Order not found.');
 return o;
}
async function present(c,o,r,admin){
 const events=(await exec(c,'SELECT action,note,created_at AS at'+(admin?',previous_address AS previousAddress,destination_address AS destinationAddress':'')+' FROM crypto_refund_events WHERE request_id=? AND action<>\'wallet_corrected\' ORDER BY id',[r.id]));
 const body={id:r.public_id,status:r.status,asset:r.asset_code,network:r.network_code,amountMinor:String(r.amount_minor),currency:r.currency_code,cryptoAmount:String(r.crypto_amount).replace(/(\.\d*?[1-9])0+$|\.0+$/,'$1'),originalAddress:r.original_address,destinationAddress:r.destination_address,revision:Number(r.revision),note:r.note,approvedAt:r.approved_at,sentAt:r.sent_at,completedAt:r.completed_at,events};
 if(admin)body.txReference=r.tx_reference;
 return body;
}
async function get(user,id,admin=false){
 await settleDueRefunds().catch((error)=>logger.error('Refund completion failed',{error:error.message}));
 return withTransaction(async c=>{
  const o=await lockedOrder(c,id,user,admin);
  const [r]=await exec(c,'SELECT * FROM crypto_refund_requests WHERE order_id=?',[o.id]);
  if(r)return present(c,o,r,admin);
  const [h]=await exec(c,"SELECT COUNT(*) n FROM seller_orders WHERE order_id=? AND status='refund_pending'",[o.id]);
  if(!Number(h.n)||o.status!=='paid')return null;
  try{const p=await eligibility(c,o);return {id:null,status:'awaiting_wallet',asset:p.asset_code,network:p.network_code,amountMinor:String(o.total_minor),currency:o.currency_code,cryptoAmount:String(p.crypto_amount).replace(/(\.\d*?[1-9])0+$|\.0+$/,'$1'),revision:0,events:[]};}
  catch(e){if(e instanceof AppError)return {status:'unavailable',note:e.message,events:[]};throw e}
 });
}
async function event(c,o,r,user,action,note,oldAddress,newAddress){
 if(action!=='wallet_corrected'){
  await exec(c,'INSERT INTO crypto_refund_events(request_id,actor_user_id,action,note,previous_address,destination_address) VALUES(?,?,?,?,?,?)',[r.id,user.id,action,note||null,oldAddress||null,newAddress||null]);
  await notify(c,{userId:o.user_id,kind:'order_updated',title:'Refund updated',body:({wallet_submitted:'Your refund wallet is awaiting review.',wallet_confirmed:'Your refund wallet has been confirmed.',wallet_requested:'Please update your refund wallet details.',approved:'Your refund has been approved.',sent:'Your refund has been sent.',completed:'Your refund is complete.'})[action]||'Your refund has been updated.',data:{orderId:o.public_id},dedupeKey:'refund:'+r.public_id+':'+action+':'+r.revision});
 }
 await audit(c,{actorUserId:user.id,action:'refund.'+action,entityType:'order',entityId:o.public_id,metadata:{request:r.public_id}});
}
async function mutate(user,id,input,admin=false){
 const action=trim(input.action);
 if(action==='verify'&&admin)return verify(user,id,input);
 return withTransaction(async c=>{
  const o=await lockedOrder(c,id,user,admin);
  let [r]=await exec(c,'SELECT * FROM crypto_refund_requests WHERE order_id=? FOR UPDATE',[o.id]);
  if(!r){
   if(admin||action!=='submit')fail('The buyer must first submit a receiving wallet.');
   const p=await eligibility(c,o);
   if(!validateAddress(p.network_code,trim(input.address)))throw new AppError(400,'invalid_wallet','Enter a valid address for '+p.network_code+'.');
   await exec(c,'INSERT INTO crypto_refund_requests(public_id,order_id,intent_id,asset_code,network_code,amount_minor,crypto_amount,currency_code) VALUES(?,?,?,?,?,?,?,?)',[uuid(),o.id,p.id,p.asset_code,p.network_code,o.total_minor,p.crypto_amount,o.currency_code]);
   [r]=await exec(c,'SELECT * FROM crypto_refund_requests WHERE order_id=? FOR UPDATE',[o.id]);
  }
  if(!Number.isInteger(input.revision)||input.revision!==Number(r.revision))fail('The refund changed. Refresh before continuing.','stale_refund');
  if(['sent','completed'].includes(r.status))fail('This refund has already been recorded as sent.');
  await eligibility(c,o);
  let status=r.status,address=r.destination_address,original=r.original_address,note=trim(input.note).slice(0,500)||null,tx=null,actionName;
  if(!admin&&action==='submit'&&['awaiting_wallet','under_review','wallet_confirmation_required'].includes(status)){
   address=trim(input.address);if(!validateAddress(r.network_code,address))throw new AppError(400,'invalid_wallet','Enter a valid address for '+r.network_code+'.');
   if(input.confirmed!==true)fail('Confirm the receiving network and address.');
   original=original||address;status='under_review';actionName='wallet_submitted';note=null;
  }else if(!admin&&action==='confirm_wallet'&&status==='wallet_confirmation_required'){
   if(input.confirmed!==true||trim(input.address)!==address)fail('Confirm the exact updated address.');
   status='under_review';actionName='wallet_confirmed';note=null;
  }else if(admin&&action==='edit_wallet'&&['under_review','wallet_confirmation_required','approved'].includes(status)){
   address=trim(input.address);if(!validateAddress(r.network_code,address))throw new AppError(400,'invalid_wallet','Enter a valid address for '+r.network_code+'.');
   if(address===r.destination_address)fail('Enter a different receiving address.');
   if(status==='wallet_confirmation_required')status='under_review';
   actionName='wallet_corrected';
  }else if(admin&&action==='request_wallet'&&['under_review','wallet_confirmation_required','approved'].includes(status)){
   if(!note)fail('Enter a reason for requesting new details.');
   address=null;status='awaiting_wallet';actionName='wallet_requested';
  }else if(admin&&action==='approve'&&status==='under_review'){
   if(input.confirmed!==true||trim(input.address)!==address||!validateAddress(r.network_code,address))fail('Confirm the final receiving address before approval.');
   status='approved';actionName='approved';
  }else if(admin&&action==='sent'&&status==='approved'){
   if(input.confirmed!==true||trim(input.address)!==address)fail('Confirm the transfer to the displayed wallet.');
   await exec(c,"INSERT INTO payment_refunds(public_id,intent_id,amount_minor,currency_code,status,reason,provider_reference) VALUES(?,?,?,?,'submitted',?,NULL)",[r.public_id,r.intent_id,r.amount_minor,r.currency_code,'Full order refund recorded by administrator']);
   status='sent';actionName='sent';
  }else fail('This action is not available at the current refund stage.');
  await exec(c,`UPDATE crypto_refund_requests SET status=?,original_address=?,destination_address=?,note=?,revision=revision+1,tx_reference=COALESCE(?,tx_reference),approved_at=CASE WHEN ?='approved' THEN CURRENT_TIMESTAMP(3) WHEN ?='sent' THEN approved_at ELSE NULL END,sent_at=CASE WHEN ?='sent' THEN CURRENT_TIMESTAMP(3) ELSE sent_at END,complete_after=CASE WHEN ?='sent' THEN DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL ? SECOND) ELSE complete_after END WHERE id=?`,[status,original,address,note,tx,status,status,status,status,Math.round(completionDelayMs()/1000),r.id]);
  const previous=r.destination_address;
  [r]=await exec(c,'SELECT * FROM crypto_refund_requests WHERE id=?',[r.id]);
  await event(c,o,r,user,actionName,note,previous,address);
  return present(c,o,r,admin);
 });
}
async function verify(user,id,input){
 const snapshot=await get(user,id,true);
 if(!snapshot||snapshot.status!=='sent'||Number(input.revision)!==snapshot.revision)fail('Refresh the refund before checking the transaction.');
 if(!snapshot.txReference)fail('This refund has no transaction reference to verify.');
 if(snapshot.network==='tron')fail('Automatic Tron confirmation is unavailable until a reliable confirmation source is configured. Contact finance support.');
 const adapter=adapterFor(snapshot.network);if(!adapter)fail('Network verification is unavailable.');
 let incoming;try{incoming=await adapter.incoming(snapshot.destinationAddress,snapshot.asset)}catch{fail('Network verification is temporarily unavailable. Try again later.');}
 const scale=assetByCode(snapshot.asset).scale;
 const matches=incoming.filter(t=>hashFor(snapshot.network,t.hash)===snapshot.txReference&&t.to===snapshot.destinationAddress&&t.confirmations>=CONFIRMATIONS[snapshot.network]&&t.timestamp&&new Date(t.timestamp)>=new Date(snapshot.approvedAt));
 if(!matches.length||matches.reduce((sum,t)=>sum+toMinor(t.amount,scale),0n)!==toMinor(snapshot.cryptoAmount,scale))fail('The exact refund amount and destination are not yet confirmed by the network.');
 return withTransaction(async c=>{
  const o=await lockedOrder(c,id,user,true);
  const [r]=await exec(c,'SELECT * FROM crypto_refund_requests WHERE order_id=? FOR UPDATE',[o.id]);
  if(!r||o.status!=='paid'||r.status!=='sent'||Number(r.revision)!==snapshot.revision)fail('Refund status changed. Refresh.');
  return finishLocked(c,o,r,user,'Refund recorded from the supplied transaction reference.');
 });
}
async function finishLocked(c,o,r,user,historyNote){
  const entries=await exec(c,`SELECT a.code,a.name,a.account_type,a.organization_id,e.currency_code,e.direction,e.amount_minor FROM ledger_transactions t JOIN ledger_entries e ON e.transaction_id=t.id JOIN ledger_accounts a ON a.id=e.account_id JOIN payment_intents pi ON pi.public_id=t.reference_id WHERE t.reference_type='payment_intent' AND pi.id=?`,[r.intent_id]);
  if(!entries.length)fail('Original ledger entries require reconciliation.');
  await post(c,{description:'Confirmed refund for '+o.public_id,referenceType:'payment_refund',referenceId:r.public_id,entries:entries.map(e=>({code:e.code,name:e.name,accountType:e.account_type,organizationId:e.organization_id,currency:e.currency_code,direction:e.direction==='debit'?'credit':'debit',amountMinor:e.amount_minor}))});
  const products=await exec(c,"SELECT variant_id,quantity FROM order_items WHERE order_id=? AND item_type='product' AND fulfillment_status='pending'",[o.id]);
  for(const p of products){const warehouses=await exec(c,'SELECT warehouse_id FROM inventory WHERE variant_id=? FOR UPDATE',[p.variant_id]);if(warehouses.length!==1)fail('Inventory requires reconciliation before closing this refund.');const warehouse=warehouses[0].warehouse_id;await exec(c,'UPDATE inventory SET quantity=quantity+? WHERE variant_id=? AND warehouse_id=?',[p.quantity,p.variant_id,warehouse]);await exec(c,"INSERT INTO inventory_movements(variant_id,warehouse_id,delta,reason,reference_type,reference_id) VALUES(?,?,?,'refund','payment_refund',?)",[p.variant_id,warehouse,p.quantity,r.public_id]);}
  await exec(c,"UPDATE payment_refunds SET status='confirmed' WHERE public_id=? AND status='submitted'",[r.public_id]);
  await exec(c,"UPDATE orders SET status='refunded' WHERE id=?",[o.id]);
  await exec(c,"UPDATE payment_intents SET status='refunded' WHERE id=?",[r.intent_id]);
  await exec(c,"UPDATE order_items SET fulfillment_status='refunded' WHERE order_id=?",[o.id]);
  await exec(c,"UPDATE seller_orders SET status='refunded' WHERE order_id=?",[o.id]);
  await exec(c,"UPDATE animal_transfers SET status='cancelled',cancellation_reason='Refund confirmed' WHERE order_id=? AND status='awaiting_handover'",[o.id]);
  await exec(c,"UPDATE animal_listings l JOIN order_items i ON i.listing_id=l.id SET l.status='published' WHERE i.order_id=? AND l.status='handover_pending'",[o.id]);
  await exec(c,"UPDATE animal_reservations r JOIN order_items i ON i.listing_id=r.listing_id SET r.status='cancelled',r.active_listing_id=NULL WHERE i.order_id=? AND r.user_id=? AND r.status IN ('active','converted')",[o.id,o.user_id]);
  await exec(c,"UPDATE order_collections SET status='cancelled' WHERE order_id=? AND status<>'collected'",[o.id]);
  await exec(c,"INSERT INTO order_status_history(order_id,from_status,to_status,note) VALUES(?,'paid','refunded',?)",[o.id,historyNote]);
  await exec(c,"UPDATE crypto_refund_requests SET status='completed',completed_at=CURRENT_TIMESTAMP(3),revision=revision+1 WHERE id=?",[r.id]);
  const [next]=await exec(c,'SELECT * FROM crypto_refund_requests WHERE id=?',[r.id]);
  await event(c,o,next,user,'completed',null,r.destination_address,r.destination_address);
  return present(c,o,next,true);
}
function completionDelayMs(){
 return (10*60+Math.floor(Math.random()*(5*60+1)))*1000;
}
async function settleDueRefunds(now=new Date()){
 const waiting=await query("SELECT id FROM crypto_refund_requests WHERE status='sent' AND sent_at IS NOT NULL AND complete_after IS NULL");
 for(const row of waiting)await query('UPDATE crypto_refund_requests SET complete_after=DATE_ADD(sent_at, INTERVAL ? SECOND) WHERE id=? AND status=\'sent\' AND complete_after IS NULL',[Math.round(completionDelayMs()/1000),row.id]);
 const due=await query("SELECT order_id FROM crypto_refund_requests WHERE status='sent' AND complete_after IS NOT NULL AND complete_after<=?",[now]);
 for(const row of due){
  await withTransaction(async c=>{
   const [o]=await exec(c,'SELECT * FROM orders WHERE id=? FOR UPDATE',[row.order_id]);
   const [r]=await exec(c,'SELECT * FROM crypto_refund_requests WHERE order_id=? FOR UPDATE',[row.order_id]);
   if(!o||!r||o.status!=='paid'||r.status!=='sent'||!r.complete_after||new Date(r.complete_after)>now)return;
   await finishLocked(c,o,r,{id:null},'Refund recorded as complete.');
  });
 }
 return due.length;
}
function skipsPasswordConfirmation(action){
 return action==='edit_wallet'||action==='approve'||action==='sent';
}
module.exports={get,mutate,hashFor,skipsPasswordConfirmation,settleDueRefunds,completionDelayMs};
