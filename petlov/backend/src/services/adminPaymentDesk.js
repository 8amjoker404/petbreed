const {query}=require('../config/db');
const {AppError}=require('../utils/errors');
const base=" FROM payment_intents i JOIN orders o ON o.id=i.order_id LEFT JOIN user_profiles p ON p.user_id=o.user_id ";
const fields=`i.public_id AS id,i.status,i.amount_minor,i.currency_code,i.provider_code,i.method_code,i.provider_fee_minor,i.provider_reference,i.created_at,i.updated_at,i.expires_at,i.settlement_currency,i.settlement_amount_minor,o.public_id AS order_id,o.status AS order_status,p.display_name AS customer,
 (SELECT title FROM order_items WHERE order_id=o.id ORDER BY id LIMIT 1) AS item_title,
 (SELECT asset_code FROM payment_quotes WHERE intent_id=i.id ORDER BY id DESC LIMIT 1) AS asset,
 (SELECT network_code FROM payment_quotes WHERE intent_id=i.id ORDER BY id DESC LIMIT 1) AS network,
 EXISTS(SELECT 1 FROM seller_orders so WHERE so.order_id=o.id AND so.status='refund_pending') AS refund_hold,
 (SELECT COUNT(*) FROM seller_orders so WHERE so.order_id=o.id AND so.total_minor>COALESCE(so.fee_minor,0) AND NOT EXISTS(SELECT 1 FROM settlement_items si WHERE si.seller_order_id=so.id)) AS unsettled_count`;
async function list(input={}){
 const page=Math.max(1,Math.min(100000,parseInt(input.page,10)||1)),pageSize=20,where=[],params=[];
 const status=String(input.status||'all'),term=String(input.search||'').trim().slice(0,120),currency=String(input.currency||'all');
 if(status==='pending')where.push("i.status IN ('requires_payment','pending','underpaid','overpaid')");
 else if(status==='refunded')where.push("i.status IN ('refunded','partially_refunded')");
 else if(status!=='all'){where.push('i.status=?');params.push(status)}
 if(currency!=='all'){where.push('i.currency_code=?');params.push(currency)}
 if(term){where.push("(i.public_id LIKE ? OR o.public_id LIKE ? OR p.display_name LIKE ? OR i.provider_reference LIKE ? OR EXISTS(SELECT 1 FROM order_items oi WHERE oi.order_id=o.id AND oi.title LIKE ?) OR EXISTS(SELECT 1 FROM payment_transactions t WHERE t.intent_id=i.id AND t.tx_reference LIKE ?))");params.push(...Array(6).fill('%'+term+'%'))}
 const filter=where.length?' WHERE '+where.join(' AND '):'';
 const [total]=await query('SELECT COUNT(*) n'+base+filter,params);
 const rows=await query('SELECT '+fields+base+filter+' ORDER BY i.id DESC LIMIT '+pageSize+' OFFSET '+((page-1)*pageSize),params);
 const totals=await query("SELECT currency_code,status,provider_code,COUNT(*) AS count,CAST(SUM(amount_minor) AS CHAR) AS amount_minor FROM payment_intents GROUP BY currency_code,status,provider_code ORDER BY currency_code,status");
 return {rows,total:Number(total.n),page,pageSize,totals};
}
async function detail(id){
 const [payment]=await query('SELECT '+fields+base+' WHERE i.public_id=?',[id]);
 if(!payment)throw new AppError(404,'not_found','Payment not found.');
 const transactions=await query("SELECT t.tx_reference,t.crypto_amount,t.confirmations,t.status,t.created_at FROM payment_transactions t JOIN payment_intents i ON i.id=t.intent_id WHERE i.public_id=? ORDER BY t.id DESC",[id]);
 const refunds=await query("SELECT r.public_id AS id,r.amount_minor,r.currency_code,r.status,r.reason,r.provider_reference,r.created_at FROM payment_refunds r JOIN payment_intents i ON i.id=r.intent_id WHERE i.public_id=? ORDER BY r.id DESC",[id]);
 const [quote]=await query("SELECT q.asset_code,q.network_code,q.crypto_amount,q.pay_address,q.status,q.expires_at FROM payment_quotes q JOIN payment_intents i ON i.id=q.intent_id WHERE i.public_id=? ORDER BY q.id DESC LIMIT 1",[id]);
 return {payment,transactions,refunds,quote:quote||null};
}
module.exports={list,detail};
