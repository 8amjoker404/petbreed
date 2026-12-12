const {query}=require('../config/db');
const {AppError}=require('../utils/errors');
const {env}=require('../config/env');
const {renderEmail}=require('./emailDesign');
async function list(filters={}){
 const status=String(filters.status||'all');
 const search=String(filters.search||'').trim().slice(0,120);
 const where=["o.channel='email'"],args=[];
 if(['pending','sending','sent','failed','skipped'].includes(status)){where.push('o.status=?');args.push(status)}
 if(search){where.push('(n.title LIKE ? OR u.email LIKE ? OR n.kind LIKE ?)');args.push(...Array(3).fill('%'+search+'%'))}
 const rows=await query(`SELECT o.id,o.status,o.attempts,o.next_attempt_at,o.created_at,o.sent_at,o.last_error,o.provider_message_id,n.title,n.kind,u.email FROM notification_outbox o JOIN notifications n ON n.id=o.notification_id JOIN users u ON u.id=n.user_id WHERE ${where.join(' AND ')} ORDER BY o.id DESC LIMIT 100`,args);
 const counts=await query("SELECT status,COUNT(*) AS total FROM notification_outbox WHERE channel='email' GROUP BY status");
 return {rows,counts:Object.fromEntries(counts.map(r=>[r.status,Number(r.total)])),smtpConfigured:!!env.smtp.host};
}
async function retry(id){
 const result=await query("UPDATE notification_outbox SET status='pending',attempts=0,claimed_at=NULL,next_attempt_at=UTC_TIMESTAMP(3) WHERE id=? AND channel='email' AND status='failed' AND COALESCE(last_error,'')<>'delivery_outcome_unknown'",[id]);
 if(!result.affectedRows)throw new AppError(409,'not_retryable','This email cannot be retried automatically. Check its delivery outcome first.');
 return {ok:true};
}
function preview(){return renderEmail({subject:'Upcoming veterinary appointment',text:'A care reminder for your companion is approaching. Sign in to review your care schedule.',kind:'care_reminder'});}
module.exports={list,retry,preview};
