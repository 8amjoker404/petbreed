const test=require('node:test');
const assert=require('node:assert/strict');
const {renderEmail,actionFor}=require('../src/services/emailDesign');
test('verification email contains code and no account action',()=>{
 const m=renderEmail({subject:'Confirm your email',kind:'email_verification',text:'Expires in 15 minutes.',code:'123456'});
 assert.match(m.html,/123456/);assert.match(m.text,/123456/);assert.doesNotMatch(m.html,/Open Loving Hearts Pet/);assert.match(m.html,/width="100%"/);
});
test('escape user-provided content in HTML',()=>{const m=renderEmail({subject:'<script>',text:'<img src=x onerror=alert(1)>',kind:'message',data:{conversationId:'abc'}});assert.doesNotMatch(m.html,/<script>|<img src=x/);assert.match(m.html,/&lt;script&gt;/);assert.match(m.html,/account\/messages\/abc/)});
test('reset action and plaintext fallback use configured app origin',()=>{const m=renderEmail({subject:'Reset password',kind:'password_reset',text:'Expires in 30 minutes.',resetPath:'/reset-password?token=sample'});assert.match(m.html,/reset-password\?token=sample/);assert.match(m.text,/reset-password\?token=sample/)});
test('event destinations',()=>{for(const [kind,data,path] of [['order_updated',{orderId:'abc'},'/account/orders/abc'],['seller_verification',{},'/account/seller?tab=verification'],['support',{ticketId:'abc'},'/account/support'],['ownership_transfer',{},'/account/animals'],['order_received',{},'/account/seller?tab=sales']])assert.equal(actionFor(kind,data)[1],path)});
