const {query}=require('../config/db');
const {AppError}=require('../utils/errors');
const ops=require('./operationsService');
const number=value=>Number(value||0);
async function dashboard(user,requestedDays='7'){
 const days=Number(requestedDays);
 if(![7,30].includes(days))throw new AppError(400,'invalid_range','Choose 7 or 30 days.');
 const can=permission=>user.permissions.includes('*')||user.permissions.includes(permission);
 const finance=can('finance.read');
 const now=new Date(),end=new Date(now);end.setUTCHours(0,0,0,0);end.setUTCDate(end.getUTCDate()+1);
 const start=new Date(end);start.setUTCDate(start.getUTCDate()-days);
 const dayRows=table=>query("SELECT DATE_FORMAT(created_at,'%Y-%m-%d') AS day,COUNT(*) AS total FROM "+table+" WHERE created_at>=? AND created_at<? GROUP BY day",[start,end]);
 const count=async(sql)=>number((await query(sql))[0].total);
 const [base,orderDays,userDays,paymentDays,paid,latestOrders,latestSupport,support,disputes,verification,moderation,reviews]=await Promise.all([
 ops.overview(),
 dayRows('orders'),dayRows('users'),finance?dayRows('payment_intents'):[],
 finance?query("SELECT o.currency_code AS currency,c.minor_scale AS scale,CAST(SUM(o.total_minor) AS CHAR) AS amount FROM orders o JOIN currencies c ON c.code=o.currency_code WHERE o.status IN ('paid','partially_fulfilled','fulfilled') GROUP BY o.currency_code,c.minor_scale ORDER BY o.currency_code"):[],
 query("SELECT public_id AS id,status,created_at FROM orders ORDER BY id DESC LIMIT 5"),
 query("SELECT public_id AS id,status,created_at FROM support_tickets ORDER BY id DESC LIMIT 5"),
 count("SELECT COUNT(*) AS total FROM support_tickets WHERE status='open'"),
 count("SELECT COUNT(*) AS total FROM order_disputes WHERE status='open'"),
 can('admin.users')?count("SELECT COUNT(*) AS total FROM verification_requests WHERE status='pending'"):null,
 can('catalog.listing.moderate')?count("SELECT COUNT(*) AS total FROM animal_listings WHERE status IN ('pending_review','information_required','suspended')"):null,
 finance?count("SELECT COUNT(*) AS total FROM payment_submissions WHERE status IN ('under_review','information_required','escalated')"):null
 ]);
 const map=rows=>new Map(rows.map(r=>[r.day,number(r.total)]));
 const o=map(orderDays),u=map(userDays),p=map(paymentDays);
 const trend=Array.from({length:days},(_,i)=>{const d=new Date(start);d.setUTCDate(d.getUTCDate()+i);const day=d.toISOString().slice(0,10);return {day,orders:o.get(day)||0,accounts:u.get(day)||0,...(finance?{payments:p.get(day)||0}:{})}});
 const groups={users:base.users,listings:base.listings,orders:base.orders,...(finance?{payments:base.payments}:{})};
 return {asOf:now.toISOString(),days,groups,animals:base.animals,trend,paid:finance?paid:null,queues:{support,disputes,verification,moderation,reviews},recent:[...latestOrders.map(r=>({...r,kind:'order'})),...latestSupport.map(r=>({...r,kind:'support'}))].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)).slice(0,8)};
}
module.exports={dashboard};
