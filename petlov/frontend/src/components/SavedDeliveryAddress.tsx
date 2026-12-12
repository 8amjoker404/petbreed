import {useState} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {api} from '../api/client';
import {DeliveryAddressFields,addressFromForm,type DeliveryAddressValue} from './DeliveryAddress';
import {Dialog,Button} from './ui';
import {Select} from './Select';
export type SavedAddress=DeliveryAddressValue & {id:string;label:string;isDefault:number};
export function useSavedDeliveryAddress(accountId:string|undefined){
 const book=useQuery({queryKey:['address-book',accountId],enabled:!!accountId,queryFn:()=>api<SavedAddress[]>('/me/addresses')});
 return {book,address:book.data?.find(a=>Number(a.isDefault)===1)||book.data?.[0]||null};
}
export function SavedDeliveryAddress({accountId,country,recipient,disabled=false}:{accountId:string;country:string;recipient:string;disabled?:boolean}){
 const {book,address}=useSavedDeliveryAddress(accountId);const client=useQueryClient();
 const [editing,setEditing]=useState<'new'|SavedAddress|null>(null);
 const [remove,setRemove]=useState(false);
 const change=useMutation({mutationFn:({path,method,body}:{path:string;method:string;body?:unknown})=>api(path,{method,...(body?{body:JSON.stringify(body)}:{})}),onSuccess:async()=>{await client.invalidateQueries({queryKey:['address-book',accountId]});setEditing(null);setRemove(false)}});
 const busy=disabled||change.isPending;
 return <div className="saved-address-picker"><div className="order-section-head"><h2>Delivery address</h2><button type="button" className="order-text-button" data-add-address disabled={busy} onClick={()=>{change.reset();setEditing('new')}}>Add address +</button></div>
 {book.isLoading?<p className="order-meta">Loading addresses…</p>:book.isError?<p role="alert">Saved addresses could not be loaded. <button type="button" onClick={()=>book.refetch()}>Try again</button></p>:address?<><Select aria-label="Saved delivery address" value={String(address.id)} disabled={busy} options={(book.data||[]).map(a=>({value:String(a.id),label:a.label+' · '+a.city+', '+a.countryCode}))} onChange={e=>{change.reset();change.mutate({path:'/me/addresses/'+e.target.value+'/select',method:'PUT'})}}/><address className="basket-address"><strong>{address.recipient}</strong><span>{address.line1}{address.line2?', '+address.line2:''}</span><span>{address.city}, {address.region} {address.postalCode}</span><span>{address.countryCode}</span></address><div className="saved-address-actions"><button type="button" disabled={busy} onClick={()=>{change.reset();setEditing(address)}}>Edit</button><button type="button" disabled={busy} onClick={()=>{change.reset();setRemove(true)}}>Remove</button></div></>:<p className="order-meta">Add an address to calculate delivery and tax.</p>}
 {change.isError&&!editing&&!remove&&<p role="alert">{change.error.message}</p>}
 <Dialog open={editing!==null} title={editing==='new'?'Add delivery address':'Edit delivery address'} className="delivery-address-modal" onClose={()=>{if(!change.isPending)setEditing(null)}}>
 {editing&&<form className="form order-address-form" key={editing==='new'?'new':editing.id} onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);change.mutate({path:'/me/addresses'+(editing==='new'?'':'/'+editing.id),method:editing==='new'?'POST':'PUT',body:{...addressFromForm(data),label:String(data.get('label')||'Home')}})}}><label className="field"><span>Address label</span><input name="label" required maxLength={40} defaultValue={editing==='new'?'Home':editing.label} placeholder="Home, Work…"/></label><DeliveryAddressFields country={country} initial={editing==='new'?{recipient}:editing}/>{change.isError&&<p role="alert">{change.error.message}</p>}<Button type="submit" pending={change.isPending}>Save and use address</Button></form>}
 </Dialog><Dialog open={remove} title="Remove saved address?" onClose={()=>{if(!change.isPending)setRemove(false)}}><p>Existing orders will keep their delivery details.</p>{change.isError&&<p role="alert">{change.error.message}</p>}<Button type="button" pending={change.isPending} onClick={()=>address&&change.mutate({path:'/me/addresses/'+address.id,method:'DELETE'})}>Remove address</Button></Dialog></div>;
}
