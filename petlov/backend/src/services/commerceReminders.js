const {query,exec,withTransaction}=require('../config/db');
const {notify}=require('./notificationService');
async function dispatchCommerceReminders(){
 const payment=await query(`SELECT o.id FROM orders o WHERE NOT EXISTS(SELECT 1 FROM notification_preferences np WHERE np.user_id=o.user_id AND np.kind='payment_reminder' AND np.email=0) AND o.status='pending_payment' AND o.created_at<DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 15 MINUTE) AND EXISTS(SELECT 1 FROM payment_intents p WHERE p.order_id=o.id AND p.status IN ('requires_payment','pending','underpaid') AND p.expires_at>UTC_TIMESTAMP(3)) AND NOT EXISTS(SELECT 1 FROM notification_outbox x WHERE x.dedupe_key=CONCAT('payment-reminder:',o.id)) ORDER BY o.id LIMIT 30`);
 const refund=await query(`SELECT o.id FROM orders o LEFT JOIN crypto_refund_requests r ON r.order_id=o.id WHERE NOT EXISTS(SELECT 1 FROM notification_preferences np WHERE np.user_id=o.user_id AND np.kind='refund_wallet_reminder' AND np.email=0) AND o.status='paid' AND ((r.status='awaiting_wallet' AND r.updated_at<DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 24 HOUR)) OR (r.id IS NULL AND EXISTS(SELECT 1 FROM seller_orders s WHERE s.order_id=o.id AND s.status='refund_pending') AND EXISTS(SELECT 1 FROM order_status_history h WHERE h.order_id=o.id AND h.to_status='refund_pending' AND h.created_at<DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 24 HOUR)))) AND NOT EXISTS(SELECT 1 FROM notification_outbox x WHERE x.dedupe_key=CONCAT('refund-wallet-reminder:',o.id,':',COALESCE(r.revision,0))) ORDER BY o.id LIMIT 30`);
 for(const [rows,kind] of [[payment,'payment_reminder'],[refund,'refund_wallet_reminder']]){
  for(const candidate of rows)await withTransaction(async c=>{
   const [o]=await exec(c,'SELECT * FROM orders WHERE id=? FOR UPDATE',[candidate.id]);
   if(!o)return;
   let key,title,body,donationPayment;
   if(kind==='payment_reminder'){
    if(o.status!=='pending_payment')return;
    const [p]=await exec(c,"SELECT i.id, i.public_id, d.fundraiser_id FROM payment_intents i LEFT JOIN pet_donations d ON d.order_id=i.order_id WHERE i.order_id=? AND i.status IN ('requires_payment','pending','underpaid') AND expires_at>UTC_TIMESTAMP(3) LIMIT 1",[o.id]);if(!p)return;
    key='payment-reminder:'+o.id;title='Your payment is still pending';body='Your order is awaiting payment. Sign in to check the current payment instructions and expiry time. If you have already paid, do not send another payment.';
    if(p.fundraiser_id){
      donationPayment=p.public_id;
      title='Donation payment pending';
      body='Your donation is awaiting payment. Check the quote and expiry time before paying. If you have already paid, do not send another payment.';
    }
   }else{
    if(o.status!=='paid')return;
    const [r]=await exec(c,'SELECT status,revision FROM crypto_refund_requests WHERE order_id=?',[o.id]);
    if(r&&r.status!=='awaiting_wallet')return;
    if(!r){const [h]=await exec(c,"SELECT id FROM seller_orders WHERE order_id=? AND status='refund_pending' LIMIT 1",[o.id]);if(!h)return;}
    key='refund-wallet-reminder:'+o.id+':'+(r?.revision||0);title='Your refund needs your receiving wallet';body='Please sign in to Loving Hearts Pet and provide your receiving wallet in the order refund section. Never send private keys or recovery phrases.';
   }
   const [prior]=await exec(c,'SELECT id FROM notification_outbox WHERE dedupe_key=?',[key]);if(prior)return;
   await notify(c,{userId:o.user_id,kind,title,body,data:donationPayment?{donationPayment}:{orderId:o.public_id},dedupeKey:key,inApp:false});
  });
 }
}
module.exports={dispatchCommerceReminders};
