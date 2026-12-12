const {query,exec,withTransaction}=require('../config/db');
const {AppError}=require('../utils/errors');
const storage=require('./storageService');
const orgs=require('./organizationService');
const {audit}=require('./auditService');
const {env}=require('../config/env');
const identity=require('./identityEvidence');
const kinds=['identity','business','address','license','facility','veterinary'];
const projection="SELECT v.id,v.kind,v.status,v.notes,v.review_note,v.created_at,v.reviewed_at,v.expires_at,v.identity_document_type,v.issuing_country,o.public_id AS organization_id,o.name,o.kind AS organization_kind,o.country_code,o.city,o.verification_status,(SELECT COUNT(*) FROM verification_documents d WHERE d.request_id=v.id) AS documents FROM verification_requests v JOIN organizations o ON o.id=v.organization_id";
async function list(){return query(projection+' ORDER BY v.id DESC LIMIT 500')}
async function mine(user,orgId){await orgs.requireMember(user.id,orgId);return query(projection+' WHERE o.public_id=? ORDER BY v.id DESC',[orgId])}
async function detail(id){const [row]=await query(projection+' WHERE v.id=?',[id]);if(!row)throw new AppError(404,'not_found','Request not found.');
 const [documents,history,capabilities,people]=await Promise.all([
 query('SELECT id,original_name,mime_type,scan_status,size_bytes,document_side,created_at FROM verification_documents WHERE request_id=?',[id]),
 query(projection+' WHERE o.public_id=? ORDER BY v.id DESC LIMIT 100',[row.organization_id]),
 query('SELECT c.capability_code,c.status FROM organization_capabilities c JOIN organizations o ON o.id=c.organization_id WHERE o.public_id=?',[row.organization_id]),
 query('SELECT u.email AS owner_email,r.email AS reviewer_email FROM verification_requests v JOIN organizations o ON o.id=v.organization_id JOIN users u ON u.id=o.owner_user_id LEFT JOIN users r ON r.id=v.reviewer_id WHERE v.id=?',[id])]);
 return {...row,...people[0],documents,history,capabilities};
}
async function submit(user,orgId,input,files){
 const org=await orgs.requireMember(user.id,orgId);
 if(!['owner','manager'].includes(org.member_role))throw new AppError(403,'forbidden','Only an owner or manager can submit verification.');
 if(!kinds.includes(input.kind))throw new AppError(400,'invalid_kind','Choose a verification type.');
 if(!files?.length)throw new AppError(400,'evidence_required','Attach at least one supporting document.');
 const sides=input.kind==='identity'?identity.validateIdentity(input,files):[];
 if(input.kind==='identity'&&!(await query('SELECT code FROM countries WHERE code=?',[input.issuingCountry])).length)throw new AppError(400,'invalid_issuing_country','Choose a supported issuing country.');

 for(const file of files){const mime=storage.detectMime(file.buffer);if(!mime||mime==='image/webp'&&file.buffer.toString('ascii',8,12)!=='WEBP')throw new AppError(400,'unsupported_file','Choose a PDF, JPEG, PNG or WebP file.');}
 return withTransaction(async c=>{
 await exec(c,'SELECT id FROM organizations WHERE id=? FOR UPDATE',[org.id]);
 const existing=await exec(c,"SELECT id FROM verification_requests WHERE organization_id=? AND kind=? AND status='pending'",[org.id,input.kind]);
 if(existing.length)throw new AppError(409,'pending_request','A request of this type is already awaiting review.');
 const result=await exec(c,'INSERT INTO verification_requests(organization_id,requested_by,kind,notes,identity_document_type,issuing_country) VALUES(?,?,?,?,?,?)',[org.id,user.id,input.kind,String(input.notes||'').slice(0,2000),input.kind==='identity'?input.documentType:null,input.kind==='identity'?input.issuingCountry:null]);
 for(const [index,file] of files.entries()){const saved=await storage.saveBuffer(file.buffer,'verification');await exec(c,'INSERT INTO verification_documents(request_id,storage_key,original_name,mime_type,scan_status,storage_driver,size_bytes,document_side) VALUES(?,?,?,?,?,?,?,?)',[result.insertId,saved.key,String(file.originalname).replace(/[\x00-\x1f\x7f/\\]/g,'_').slice(0,255),saved.mime,storage.scanStatus(),saved.driver,file.size,sides[index]||null]);}
 await exec(c,"UPDATE organizations SET verification_status='pending' WHERE id=? AND verification_status IN ('unverified','rejected','expired')",[org.id]);
 await require('./notificationService').notify(c,{userId:user.id,kind:'seller_verification',title:'Verification request received',body:'Your '+input.kind+' credentials have been submitted for review. Sign in to track the decision.',dedupeKey:'verification-submit:'+result.insertId});
 return {id:result.insertId,status:'pending'};
 });
}
function viewable(doc){return doc.scan_status==='clean'||(!env.isProduction&&doc.scan_status==='scanner_unavailable')}
async function document(id,docId){const [doc]=await query('SELECT * FROM verification_documents WHERE request_id=? AND id=?',[id,docId]);if(!doc)throw new AppError(404,'not_found','Document not found.');if(!viewable(doc))throw new AppError(409,'scan_required','This document is awaiting a security scan or is blocked.');return {...doc,bytes:await storage.readStored(doc.storage_key,doc.storage_driver)}}
async function review(user,id,input){
 const decision=input.decision,note=String(input.note||'').trim();
 if(!['approved','rejected'].includes(decision)||note.length>2000)throw new AppError(400,'invalid_review','Choose a decision. Review notes are optional and may contain up to 2,000 characters.');
 return withTransaction(async c=>{
 const [initial]=await exec(c,'SELECT organization_id FROM verification_requests WHERE id=?',[id]);if(!initial)throw new AppError(404,'not_found','Request not found.');
 const [org]=await exec(c,'SELECT * FROM organizations WHERE id=? FOR UPDATE',[initial.organization_id]);
 const [v]=await exec(c,'SELECT * FROM verification_requests WHERE id=? FOR UPDATE',[id]);
 if(v.status!=='pending')throw new AppError(409,'already_reviewed','This request has already been reviewed.');
 if(decision==='approved'){
 const docs=await exec(c,'SELECT scan_status,document_side FROM verification_documents WHERE request_id=?',[id]);
 if(v.kind==='identity'&&(!v.issuing_country||!identity.completeIdentity(v.identity_document_type,docs)))throw new AppError(409,'identity_sides_required','Identity evidence is incomplete or was submitted without labelled sides. Reject with an explanation and request a new submission.');
 if(!docs.length||!docs.every(viewable))throw new AppError(409,'evidence_required','Approval requires accessible supporting evidence.');
 }
 await exec(c,'UPDATE verification_requests SET status=?,review_note=?,reviewer_id=?,reviewed_at=CURRENT_TIMESTAMP(3) WHERE id=?',[decision,note||null,user.id,id]);
 const latest=await exec(c,'SELECT kind,status,expires_at FROM verification_requests WHERE organization_id=? ORDER BY id DESC',[org.id]);const byKind=new Map();for(const r of latest)if(!byKind.has(r.kind))byKind.set(r.kind,r);
 const mandatory=['identity','business','address'].map(k=>byKind.get(k));
 const approved=mandatory.every(r=>r?.status==='approved'&&(!r.expires_at||new Date(r.expires_at)>new Date()));
 const status=approved?'approved':mandatory.some(r=>r?.status==='rejected')?'rejected':'pending';
 await exec(c,"UPDATE organizations SET verification_status=?,status=CASE WHEN ?='approved' AND status='pending' THEN 'active' ELSE status END WHERE id=?",[status,status,org.id]);
 if(approved&&['active','pending'].includes(org.status))await exec(c,"UPDATE organization_capabilities SET status='approved' WHERE organization_id=? AND status='requested'",[org.id]);
 await audit(c,{actorUserId:user.id,action:'verification.'+decision,entityType:'verification_request',entityId:String(id)});
 await require('./notificationService').notify(c,{userId:v.requested_by,kind:'seller_verification',title:decision==='approved'?'Credential approved':'Credential review unsuccessful',body:'Your '+v.kind+' verification request has been '+decision+'. Sign in to see the decision and any next steps.',dedupeKey:'verification-decision:'+id});
 return {id,status:decision};
 });
}
module.exports={list,mine,detail,submit,document,review};
