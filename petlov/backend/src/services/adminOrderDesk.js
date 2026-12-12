const {query}=require('../config/db');
const {AppError}=require('../utils/errors');
const {getForBuyer}=require('./orderDesk');
const hold="EXISTS (SELECT 1 FROM seller_orders so WHERE so.order_id=o.id AND so.status='refund_pending') AND o.status NOT IN ('refunded','partially_refunded','cancelled')";
const closed="o.status IN ('cancelled','refunded','partially_refunded','fulfilled')";
const active="NOT ("+hold+") AND NOT ("+closed+")";
async function list(input={}){
 const page=Math.max(1,Math.min(100000,parseInt(input.page,10)||1)),size=20;
 const search=String(input.search||'').trim().slice(0,120);
 const filter=['all','active','refund','closed'].includes(input.filter)?input.filter:'all';
 const conditions={all:'1=1',active,refund:hold,closed};
 const args=search?['%'+search.replace(/^PL-/i,'')+'%','%'+search+'%','%'+search+'%']:[];
 const searchWhere=search?" AND (o.public_id LIKE ? OR p.display_name LIKE ? OR EXISTS(SELECT 1 FROM order_items i WHERE i.order_id=o.id AND i.title LIKE ?))":"";
 const from=" FROM orders o LEFT JOIN user_profiles p ON p.user_id=o.user_id ";
 const [counts]=await query("SELECT COUNT(*) AS total, COALESCE(SUM("+active+"),0) AS active, COALESCE(SUM("+hold+"),0) AS refund, COALESCE(SUM("+closed+"),0) AS closed"+from);
 const where=" WHERE "+conditions[filter]+searchWhere;
 const [matches]=await query("SELECT COUNT(*) AS n"+from+where,args);
 const rows=await query(`SELECT o.public_id AS id,o.status,o.total_minor,o.currency_code,o.created_at,p.display_name AS buyer_name,
 (SELECT i.title FROM order_items i WHERE i.order_id=o.id ORDER BY i.item_type='animal' DESC,i.id LIMIT 1) AS listing_title,
 (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id) AS item_count,
 (SELECT so.status FROM seller_orders so WHERE so.order_id=o.id ORDER BY (so.status='refund_pending') DESC,so.id LIMIT 1) AS fulfilment_status,
 (${hold}) AS refund_pending`+from+where+" ORDER BY o.id DESC LIMIT "+size+" OFFSET "+((page-1)*size),args);
 return {rows,counts:Object.fromEntries(Object.entries(counts).map(([k,v])=>[k,Number(v)])),total:Number(matches.n),page,pageSize:size};
}
async function detail(id){
 const [row]=await query("SELECT o.id,o.user_id,p.display_name AS buyer_name FROM orders o LEFT JOIN user_profiles p ON p.user_id=o.user_id WHERE o.public_id=?",[id]);
 if(!row)throw new AppError(404,'not_found','Order not found.');
 const data=await getForBuyer({id:row.user_id},id);
 const sellers=await query("SELECT so.id,so.status,org.name FROM seller_orders so LEFT JOIN organizations org ON org.id=so.organization_id WHERE so.order_id=? ORDER BY so.id",[row.id]);
 const refunds=await query("SELECT r.public_id AS id,r.status,r.amount_minor,r.currency_code,r.reason,r.created_at FROM payment_refunds r JOIN payment_intents pi ON pi.id=r.intent_id WHERE pi.order_id=? ORDER BY r.id DESC",[row.id]);
 const payments=await query("SELECT public_id AS id,status,method_code,provider_code,amount_minor,currency_code,created_at FROM payment_intents WHERE order_id=? ORDER BY id DESC",[row.id]);
 return {...data,buyerName:row.buyer_name,sellers,refunds,payments};
}
module.exports={list,detail};
