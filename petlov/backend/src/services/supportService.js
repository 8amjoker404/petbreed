const {query,exec,withTransaction}=require('../config/db');
const {AppError}=require('../utils/errors');
const {uuid}=require('../utils/cryptoBox');
const {notify}=require('./notificationService');
const categories=['order','delivery','payment','animal','account','other'];
const statuses=['open','pending','resolved','closed'];
function required(value,max,label){const text=String(value??'').trim();if(!text||text.length>max)throw new AppError(400,'invalid_input',label+' must contain 1–'+max+' characters.');return text}
const projection=`t.public_id AS id,t.subject,t.category,t.status,t.priority,t.created_at,t.updated_at,o.public_id AS orderId,(SELECT body FROM support_messages m WHERE m.ticket_id=t.id ORDER BY m.id DESC LIMIT 1) AS latest`;
async function list(user,admin=false){
 return query(`SELECT ${projection}${admin?',p.display_name AS customer':''} FROM support_tickets t LEFT JOIN orders o ON o.id=t.order_id ${admin?'LEFT JOIN user_profiles p ON p.user_id=t.user_id':'WHERE t.user_id=?'} ORDER BY t.updated_at DESC,t.id DESC`,admin?[]:[user.id]);
}
async function adminQueue(filters={}){
 const page=Math.max(1,Math.min(100000,parseInt(filters.page,10)||1)),pageSize=20,where=[],args=[];
 const status=String(filters.status||'all'),category=String(filters.category||'all'),search=String(filters.search||'').trim().slice(0,120);
 if(status==='active')where.push("t.status IN ('open','pending')");
 else if(status==='past')where.push("t.status IN ('resolved','closed')");
 else if(status!=='all'){where.push('t.status=?');args.push(status)}
 if(category!=='all'){where.push('t.category=?');args.push(category)}
 if(search){where.push('(t.public_id LIKE ? OR t.subject LIKE ? OR p.display_name LIKE ? OR o.public_id LIKE ?)');args.push(...Array(4).fill('%'+search+'%'))}
 const from=' FROM support_tickets t LEFT JOIN orders o ON o.id=t.order_id LEFT JOIN user_profiles p ON p.user_id=t.user_id';
 const condition=where.length?' WHERE '+where.join(' AND '):'';
 const [total]=await query('SELECT COUNT(*) n'+from+condition,args);
 const rows=await query('SELECT '+projection+',p.display_name AS customer'+from+condition+' ORDER BY t.updated_at DESC,t.id DESC LIMIT '+pageSize+' OFFSET '+((page-1)*pageSize),args);
 const counts=await query('SELECT status,COUNT(*) n FROM support_tickets GROUP BY status');
 return {rows,total:Number(total.n),pageSize,page,counts:Object.fromEntries(counts.map(r=>[r.status,Number(r.n)]))};
}
async function create(user,input){
 const subject=required(input.subject,180,'Subject'),body=required(input.body,4000,'Description'),category=input.category||'other';
 if(!categories.includes(category))throw new AppError(400,'invalid_category','Choose a support category.');
 return withTransaction(async c=>{
 let order=null;if(input.orderId){const [row]=await exec(c,'SELECT id FROM orders WHERE public_id=? AND user_id=?',[input.orderId,user.id]);if(!row)throw new AppError(404,'not_found','Order not found.');order=row.id;}
 const id=uuid();const result=await exec(c,'INSERT INTO support_tickets(public_id,user_id,subject,category,order_id) VALUES(?,?,?,?,?)',[id,user.id,subject,category,order]);
 await exec(c,'INSERT INTO support_messages(ticket_id,author_id,body) VALUES(?,?,?)',[result.insertId,user.id,body]);await notify(c,{userId:user.id,kind:'support',title:'Support request received',body:'We have received your request. Sign in to follow your case and reply to our team.',data:{ticketId:id},dedupeKey:'support-created:'+id});return {id,status:'open'};
 });
}
async function detail(user,id,admin=false){
 const [ticket]=await query(`SELECT ${projection},t.id AS internalId,t.user_id AS ownerId FROM support_tickets t LEFT JOIN orders o ON o.id=t.order_id WHERE t.public_id=?${admin?'':' AND t.user_id=?'}`,admin?[id]:[id,user.id]);
 if(!ticket)throw new AppError(404,'not_found','Support request not found.');
 const messages=await query('SELECT id,body,created_at,author_id=? AS customer FROM support_messages WHERE ticket_id=? ORDER BY id',[ticket.ownerId,ticket.internalId]);delete ticket.internalId;delete ticket.ownerId;
 return {...ticket,messages:messages.map(m=>({...m,customer:Boolean(Number(m.customer))}))};
}
async function reply(user,id,input,admin=false){
 const body=required(input.body,4000,'Reply');
 const result=await withTransaction(async c=>{
 const [t]=await exec(c,'SELECT id,user_id,status FROM support_tickets WHERE public_id=?'+(admin?'':' AND user_id=?')+' FOR UPDATE',admin?[id]:[id,user.id]);
 if(!t)throw new AppError(404,'not_found','Support request not found.');
 if(t.status==='closed')throw new AppError(409,'closed','This request is closed. Open a new request if you still need help.');
 const status=admin?(input.status||'pending'):'open';if(!statuses.includes(status))throw new AppError(400,'invalid_status','Choose a valid status.');
 await exec(c,'INSERT INTO support_messages(ticket_id,author_id,body) VALUES(?,?,?)',[t.id,user.id,body]);
 await exec(c,'UPDATE support_tickets SET status=?,updated_at=CURRENT_TIMESTAMP(3) WHERE id=?',[status,t.id]);return {id,status,owner:t.user_id};
 });
 if(admin)try{await notify(null,{userId:result.owner,kind:'support',title:result.status==='resolved'?'Support request resolved':result.status==='closed'?'Support request closed':'Support request updated',body:'Loving Hearts Pet support has updated your request. Sign in to read the response and current status.',data:{ticketId:id}})}catch{}
 return {id,status:result.status};
}
async function close(user,id){return withTransaction(async c=>{const [t]=await exec(c,'SELECT id,status FROM support_tickets WHERE public_id=? AND user_id=? FOR UPDATE',[id,user.id]);if(!t)throw new AppError(404,'not_found','Support request not found.');await exec(c,"UPDATE support_tickets SET status='closed',updated_at=CURRENT_TIMESTAMP(3) WHERE id=?",[t.id]);return {id,status:'closed'}})}
module.exports={list,adminQueue,create,detail,reply,close};
