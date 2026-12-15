const {env}=require('../config/env');
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const url=path=>new URL(path,env.appUrl).href;
const segment=s=>encodeURIComponent(String(s));
function actionFor(kind,data={},title=''){
 if(data.conversationId)return ['Open conversation','/account/messages/'+segment(data.conversationId)];
 if(data.ticketId)return ['View support request','/account/support'];
 if(kind==='order_received')return ['Manage sales','/account/seller?tab=sales'];
 if(kind==='seller_verification')return ['View verification','/account/seller?tab=verification'];
 if(data.donationPayment)return ['View donation','/payments/'+segment(data.donationPayment)];
 if(data.orderId)return ['View order','/account/orders/'+segment(data.orderId)];
 if(kind.startsWith('listing_'))return /waiting for review/i.test(title)?['Review listings','/admin#listings']:['Manage listings','/account/seller?tab=listings'];
 if(kind==='ownership_transfer')return ['View my animals','/account/animals'];
 if(kind==='payment_expired')return ['View orders','/account/orders'];
 if(kind==='care_reminder')return ['Manage care reminders',data.animalId?'/account/animals/'+segment(data.animalId)+'/reminders':'/account/animals'];
 if(kind==='message')return ['Open messages','/account/messages'];
 if(kind==='support')return ['View support','/account/support'];
 if(kind==='reservation')return ['View reservations','/account/reservations'];
 if(kind==='security_alert')return ['Review your account','/account'];
 if(kind==='payment_received'||kind==='order_updated')return ['View orders','/account/orders'];
 if(kind==='welcome')return ['Explore Loving Hearts Pet','/'];
 return ['Open Loving Hearts Pet','/account'];
}
function renderEmail({subject,text,kind='',data={},code,resetPath}){
 const body=String(text||'');
 let action=kind==='email_verification'?null:kind==='password_reset'?(resetPath?['Reset password',resetPath]:null):actionFor(kind,data,subject);
 // All links are constructed from our configured origin, never from user content.
 const href=action?url(action[1]):null;
 const displayBody=kind==='password_reset'&&resetPath?body.replace(url(resetPath),'').replace(/\n{3,}/g,'\n\n').trim():body;
 const paragraphs=displayBody.split(/\n\s*\n/).filter(Boolean).map(p=>'<p style="margin:0 0 20px;font-size:16px;line-height:1.65;color:#334e5a">'+escape(p).replace(/\n/g,'<br>')+'</p>').join('');
 const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>'+escape(subject)+'</title></head><body style="margin:0;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:#193746"><div style="display:none;max-height:0;overflow:hidden;opacity:0">'+escape(subject)+'</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse"><tr><td style="padding:32px 6% 20px;border-bottom:1px solid #e4ecea"><a href="'+escape(url('/'))+'" style="font-size:32px;letter-spacing:-1.8px;font-weight:700;text-decoration:none;color:#214858">Loving Hearts <span style="color:#6c9cab">Pet</span></a></td></tr><tr><td style="padding:36px 6% 32px"><h1 style="margin:0 0 24px;font-size:30px;line-height:1.2;letter-spacing:-.7px;color:#193746">'+escape(subject)+'</h1>'+paragraphs+(code?'<p style="margin:24px 0;font-size:36px;font-weight:700;letter-spacing:8px;color:#214858">'+escape(code)+'</p>':'')+(href?'<table role="presentation" cellspacing="0" cellpadding="0"><tr><td bgcolor="#214858" style="border-radius:8px"><a href="'+escape(href)+'" style="display:inline-block;padding:15px 24px;font-weight:700;font-size:15px;color:#ffffff;text-decoration:none">'+escape(action[0])+'</a></td></tr></table><p style="font-size:12px;line-height:1.6;color:#607b86;overflow-wrap:anywhere;word-break:break-word;margin:18px 0 0">If the button does not work, open this link:<br><a href="'+escape(href)+'" style="color:#214858">'+escape(href)+'</a></p>':'')+'<p style="margin:32px 0 0;font-size:15px;line-height:1.6">The Loving Hearts Pet team</p></td></tr><tr><td style="padding:22px 6% 32px;border-top:1px solid #e4ecea;font-size:12px;line-height:1.8;color:#607b86"><strong style="color:#214858">Loving Hearts Pet</strong> · For the love of every animal<br><a style="color:#214858" href="'+escape(url('/privacy'))+'">Privacy notice</a> &nbsp;·&nbsp; <a style="color:#214858" href="'+escape(url('/account/support'))+'">Help &amp; support</a><br>This is an account or service notification.</td></tr></table></body></html>';
 return {html,text:body+(code?'\n\nConfirmation code: '+code:'')+(href?'\n\n'+action[0]+': '+href:'')+'\n\nThe Loving Hearts Pet team\n'+url('/account/support')};
}
module.exports={renderEmail,actionFor};
