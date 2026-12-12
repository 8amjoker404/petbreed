// Only change notifications, never message content or conversation identifiers.
const clients=new Map();
function publish(userIds){
 for(const id of new Set(userIds.map(String))){
  for(const res of clients.get(id)||[]){
   if(!res.destroyed&&!res.writableEnded)res.write('event: changed\ndata: {}\n\n');
  }
 }
}
function subscribe(req,res){
 const key=String(req.user.id);let set=clients.get(key);
 if(!set){set=new Set();clients.set(key,set)}
 if(set.size>=5){res.status(429).json({error:{message:'Too many chat connections.'}});return}
 res.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-store, no-transform','X-Accel-Buffering':'no','Connection':'keep-alive'});
 res.flushHeaders();set.add(res);
 res.write('event: ready\ndata: {}\n\n');
 const heartbeat=setInterval(()=>{if(!res.destroyed)res.write(': heartbeat\n\n')},10000);
 // Re-authenticate on each reconnect; no indefinitely authorized streams.
 const expiry=setTimeout(()=>res.end(),25000);
 res.on('close',()=>{clearInterval(heartbeat);clearTimeout(expiry);set.delete(res);if(!set.size)clients.delete(key)});
}
module.exports={publish,subscribe};
