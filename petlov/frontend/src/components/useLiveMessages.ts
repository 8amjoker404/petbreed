import {useEffect,useState} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {getAccessToken} from '../api/client';
export function useLiveMessages(accountId?:string){
 const client=useQueryClient();const [connected,setConnected]=useState(false);
 useEffect(()=>{
  if(!accountId)return;
  const controller=new AbortController();let retry:ReturnType<typeof setTimeout>|undefined;
  const refresh=()=>{void client.invalidateQueries({queryKey:['conversations']});void client.invalidateQueries({queryKey:['messages',accountId]})};
  async function connect(){
   try{
    const token=getAccessToken();if(!token)throw new Error('Not signed in');
    const res=await fetch((import.meta.env.VITE_API_URL||'/api/v1')+'/conversations/events',{headers:{authorization:'Bearer '+token,'x-petlov-client':'web',accept:'text/event-stream'},credentials:'include',signal:controller.signal});
    if(!res.ok||!res.body||!res.headers.get('content-type')?.includes('text/event-stream'))throw new Error('Stream unavailable');
    const reader=res.body.getReader();const decoder=new TextDecoder();let buffer='';
    while(!controller.signal.aborted){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let end:number;while((end=buffer.indexOf('\n\n'))>=0){const frame=buffer.slice(0,end);buffer=buffer.slice(end+2);if(frame.includes('event: ready')){setConnected(true);refresh()}else if(frame.includes('event: changed'))refresh()}}
   }catch{/* normal polling remains available during disconnect */}
   finally{if(!controller.signal.aborted){setConnected(false);retry=setTimeout(connect,2000)}}
  }
  void connect();return()=>{controller.abort();if(retry)clearTimeout(retry);setConnected(false)};
 },[accountId,client]);
 return connected;
}
