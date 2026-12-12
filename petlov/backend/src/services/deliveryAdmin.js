const {query,exec,withTransaction}=require('../config/db');
const {AppError}=require('../utils/errors');
const {audit}=require('./auditService');
const {validateEstimate}=require('./deliveryRules');
const platformServiceFee=require('./platformServiceFee');
const {notify}=require('./notificationService');
const bad=(message)=>new AppError(400,'invalid_delivery',message);
const str=(v,max=120)=>String(v??'').trim().slice(0,max);
function integer(v,min,max){if(!/^\d+$/.test(String(v))||!Number.isSafeInteger(Number(v))||Number(v)<min||Number(v)>max)throw bad('Enter valid numeric rates and limits.');return Number(v);}
async function settings(){
 return platformServiceFee.current();
}
async function saveSettings(actor,body,ip){
 return platformServiceFee.save(actor,body,ip);
}
async function routes(){return query('SELECT r.*,s.common_name AS species FROM animal_delivery_routes r JOIN animal_species s ON s.id=r.species_id ORDER BY r.id DESC');}
async function saveRoute(actor,b,ip){
 const origin=str(b.originCountry,2).toUpperCase(),destination=str(b.destinationCountry,2).toUpperCase(),oc=str(b.originCity),dc=str(b.destinationCity),or=str(b.originRegion),dr=str(b.destinationRegion),ref=str(b.arrangementReference,255);
 if(!/^[A-Z]{2}$/.test(origin)||! /^[A-Z]{2}$/.test(destination)||!oc||!dc||!dr||!ref||typeof b.active!=='boolean')throw bad('Enter the route, destination region and confirmed transport arrangement reference.');
 const distance=integer(b.distanceKm,0,40000),weight=integer(b.maxWeightGrams,1,10000000),base=integer(b.baseMinor,1,100000000),km=integer(b.perKmMinor,0,100000),kg=integer(b.perKgMinor,0,100000);
 return withTransaction(async c=>{
  const [species]=await exec(c,"SELECT id FROM animal_species WHERE slug=? AND is_active=1 AND commerce_status='permitted'",[str(b.speciesSlug)]);
  if(!species)throw bad('Choose a permitted species.');
  if(!(await exec(c,'SELECT code FROM countries WHERE code=?',[origin])).length||!(await exec(c,'SELECT code FROM countries WHERE code=?',[destination])).length)throw bad('Choose valid countries.');
  await exec(c,`INSERT INTO animal_delivery_routes(origin_country,origin_region,origin_city,destination_country,destination_region,destination_city,species_id,currency_code,distance_km,max_weight_grams,base_minor,per_km_minor,per_kg_minor,active,arrangement_reference) VALUES(?,?,?,?,?,?,?,'USD',?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE distance_km=VALUES(distance_km),max_weight_grams=VALUES(max_weight_grams),base_minor=VALUES(base_minor),per_km_minor=VALUES(per_km_minor),per_kg_minor=VALUES(per_kg_minor),active=VALUES(active),arrangement_reference=VALUES(arrangement_reference)`,[origin,or,oc,destination,dr,dc,species.id,distance,weight,base,km,kg,b.active?1:0,ref]);
  await audit(c,{actorUserId:actor.id,action:'delivery.route.configure',entityType:'animal_delivery_route',metadata:{origin,oc,destination,dc,species:species.id,distance,weight,base,km,kg,active:b.active,ref},ip});return {saved:true};
 });
}
async function toggleRoute(actor,id,active,ip){if(typeof active!=='boolean')throw bad('Choose an availability status.');return withTransaction(async c=>{const [r]=await exec(c,'SELECT * FROM animal_delivery_routes WHERE id=? FOR UPDATE',[id]);if(!r)throw new AppError(404,'not_found','Route not found.');if(active&&!r.arrangement_reference)throw bad('A confirmed transport arrangement is required.');await exec(c,'UPDATE animal_delivery_routes SET active=? WHERE id=?',[active?1:0,id]);await audit(c,{actorUserId:actor.id,action:'delivery.route.status',entityType:'animal_delivery_route',entityId:id,metadata:{active},ip});return {saved:true};});}
async function updateTracking(user,id,b){
 return withTransaction(async c=>{
  const [o]=await exec(c,`SELECT o.* FROM orders o JOIN order_items oi ON oi.order_id=o.id AND oi.item_type='animal' JOIN seller_orders so ON so.id=oi.seller_order_id JOIN organization_members om ON om.organization_id=so.organization_id AND om.status='active' WHERE o.public_id=? AND om.user_id=? FOR UPDATE`,[id,user.id]);
  if(!o)throw new AppError(404,'not_found','Order not found.');
  const [hold]=await exec(c,"SELECT COUNT(*) n FROM seller_orders WHERE order_id=? AND status='refund_pending'",[o.id]);
  if(Number(hold.n))throw new AppError(409,'refund_pending','Delivery is paused while the refund is under review.');
  if(o.animal_delivery_mode!=='delivery'||o.status!=='paid'||!o.shipping_address)throw new AppError(409,'delivery_not_ready','This order is not ready for animal delivery.');
  const [t]=await exec(c,'SELECT * FROM animal_delivery_tracking WHERE order_id=? FOR UPDATE',[o.id]);
  const status=t?.status||'preparing';
  if(b.action==='schedule'){
   if(status==='delivered'||!validateEstimate(b.estimatedStart,b.estimatedEnd)||!str(b.carrier))throw bad('Enter a valid delivery window and transport provider.');
   await exec(c,`INSERT INTO animal_delivery_tracking(order_id,status,estimated_start,estimated_end,carrier,tracking_reference) VALUES(?,'preparing',?,?,?,?) ON DUPLICATE KEY UPDATE estimated_start=VALUES(estimated_start),estimated_end=VALUES(estimated_end),carrier=VALUES(carrier),tracking_reference=VALUES(tracking_reference)`,[o.id,b.estimatedStart,b.estimatedEnd,str(b.carrier),str(b.trackingReference)||null]);
  }else if(b.action==='dispatch'&&status==='preparing'&&t?.estimated_end&&t.carrier){await exec(c,"UPDATE animal_delivery_tracking SET status='in_transit' WHERE order_id=?",[o.id]);}
  else if(b.action==='deliver'&&status==='in_transit'){await exec(c,"UPDATE animal_delivery_tracking SET status='delivered',delivered_at=CURRENT_TIMESTAMP(3) WHERE order_id=?",[o.id]);}
  else throw new AppError(409,'invalid_transition','Complete the preceding animal delivery stage first.');
  await audit(c,{actorUserId:user.id,action:'animal_delivery.'+b.action,entityType:'order',entityId:id});
  await notify(c,{userId:o.user_id,kind:'order_updated',title:'Animal delivery updated',body:b.action==='schedule'?'Your animal delivery window has been scheduled.':b.action==='dispatch'?'Your animal is on the way.':'The seller reports that your animal has arrived. Confirm receipt only when the animal is in your care.',dedupeKey:'animal-delivery:'+id+':'+b.action+':'+Date.now()});
  return {saved:true};
 });
}
module.exports={settings,saveSettings,routes,saveRoute,toggleRoute,updateTracking};
