import {useState,useEffect,useRef} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {Link,Navigate,useLocation,useNavigate,useParams} from 'react-router-dom';
import {api} from '../api/client';
import {useSession} from '../providers/AppProviders';
import {PetlovLogo} from '../components/PetlovLogo';
import {Button,Price,SectionLoader,Dialog} from '../components/ui';
import {Select} from '../components/Select';
import {SavedDeliveryAddress,useSavedDeliveryAddress} from '../components/SavedDeliveryAddress';
import {SellerMessage} from '../components/SellerMessage';
import type {DeliveryAddressValue} from '../components/DeliveryAddress';

type Pack={serviceFee:string;serviceFeeBps:number;regionalFee:string;regionalFeeBps:number;transportOffered:boolean;transport:{mode:string;available:boolean;amount?:string;reason?:string;distanceKm?:number;weightGrams?:number};tax:string;taxConfigured?:boolean;taxQuote?:{ratePercent:number}|null;subtotal:string;listingId:string;name:string;price:string;currency:string;expiresAt:string;shipping:string|null;amountDue:string|null;items:{title:string;decision:string;productName:string|null;includedInKit?:boolean;price:string|null;currency:string|null}[]};
type Asset={code:string;name:string;networks:string[]};
type Method={providerCode?:string;code:string;name:string;kind:string;availability:string;message:string|null;assets:Asset[]};
export function AnimalCheckoutPage(){
 const {id=''}=useParams();const {account,ready}=useSession();const location=useLocation();const navigate=useNavigate();const client=useQueryClient();
 const [method,setMethod]=useState('');const [assetCode,setAssetCode]=useState('');const [network,setNetwork]=useState('');const [now,setNow]=useState(Date.now());const [cancelOpen,setCancelOpen]=useState(false);
 const submitting=useRef(false);
 const {book,address}=useSavedDeliveryAddress(account?.id);
 const destination=address?.countryCode||account?.countryCode||'US';
 const [deliveryMode,setDeliveryMode]=useState("collection");
 const city=address?.city||'',region=address?.region||'';
 const locationQuote={city,region};
 const pack=useQuery({queryKey:['checkout-package',account?.id,id,destination,deliveryMode,locationQuote.city,locationQuote.region,address?.id,address?.postalCode],enabled:!!account&&book.isSuccess,queryFn:()=>api<Pack>('/care/packages/'+id+'?country='+encodeURIComponent(destination)+'&mode='+deliveryMode+'&city='+encodeURIComponent(locationQuote.city)+'&region='+encodeURIComponent(locationQuote.region)+(address?'&addressId='+encodeURIComponent(address.id):'')),retry:2,refetchInterval:30000,refetchOnWindowFocus:true,placeholderData:previous=>previous});
 const methods=useQuery({queryKey:['pay-methods',destination,pack.data?.currency],enabled:!!account&&!!pack.data,queryFn:()=>api<Method[]>(`/payments/methods?country=${destination}&currency=${pack.data?.currency}&category=animal`)});
 const animal=useQuery({queryKey:['checkout-animal-photo',pack.data?.listingId],enabled:!!account&&!!pack.data?.listingId,queryFn:()=>api<{media:{kind:string;url:string}[];animal:{species:{name:string};breed?:{name:string}|null}}>(`/listings/${pack.data?.listingId}`)});
 const available=methods.data?.filter(m=>m.availability==='available'&&m.kind==='crypto')||[];
 const methodOptions=(methods.data||[]).map(m=>{
  const enabled=available.some(a=>a.code===m.code);
  const description=enabled?undefined:
    m.availability==='region_blocked'?'Unavailable in your region':
    m.availability==='maintenance'?'Under maintenance':
    m.availability==='provider_outage'?'Service temporarily unavailable':undefined;
  return {value:m.code,label:m.name,disabled:!enabled,description};
 });
 const methodGroups=[
  {label:'Available for this order',options:methodOptions.filter(o=>!o.disabled)},
  {label:'Other methods — unavailable',options:methodOptions.filter(o=>o.disabled)},
 ].filter(g=>g.options.length);
 const selected=available.find(m=>m.code===method)||available[0];
 const asset=selected?.assets?.find(a=>a.code===assetCode)||selected?.assets?.[0];
 const selectedNetwork=asset?.networks.includes(network)?network:asset?.networks[0];
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[]);
 const pay=useMutation({mutationFn:(body:{choice:{code:string;network:string}|null;address:DeliveryAddressValue})=>api<{payment:{id:string}}>('/checkout',{method:'POST',body:JSON.stringify({listingId:pack.data?.listingId,carePackageId:id,methodCode:selected?.code,expectedTotal:pack.data?.amountDue,animalDeliveryMode:deliveryMode,addressId:address?.id,...(body.choice?{assetCode:body.choice.code,networkCode:body.choice.network}:{})})}),onSuccess:o=>{client.invalidateQueries({queryKey:['dashboard']});client.invalidateQueries({queryKey:['reservations']});client.invalidateQueries({queryKey:['my-reservations']});navigate('/payments/'+o.payment.id,{replace:true})},onError:()=>{pack.refetch()},onSettled:()=>{submitting.current=false}});
 const cancel=useMutation({mutationFn:()=>api('/listings/'+pack.data?.listingId+'/release',{method:'POST'}),onSuccess:()=>{client.invalidateQueries({queryKey:['listing',pack.data?.listingId]});client.invalidateQueries({queryKey:['reservations']});client.invalidateQueries({queryKey:['my-reservations']});client.invalidateQueries({queryKey:['dashboard']});navigate('/animals/'+pack.data?.listingId,{replace:true})}});
 if(!ready)return <SectionLoader label="Opening checkout"/>;
 if(!account)return <Navigate to={'/login?returnTo='+encodeURIComponent(location.pathname)} replace/>;
 const data=pack.data;
 const remaining=data?Math.max(0,Math.floor((new Date(data.expiresAt).getTime()-now)/1000)):0;
 const items=data?.items.filter(i=>i.decision==='purchase'&&!i.includedInKit)||[];
 const canPay=!!address&&!pack.isPlaceholderData&&(deliveryMode==="collection"||(city===locationQuote.city&&region===locationQuote.region))&&!pack.isFetching&&!pack.isError&&!!selected&&remaining>0&&!!data?.amountDue&&!methods.isError&&!cancel.isPending&&!pay.isPending&&(selected.kind!=='crypto'||!!(asset&&selectedNetwork));
 const animalPhoto=animal.data?.media?.find(m=>m.kind==='photo')?.url;
 const animalType=animal.data?.animal?.breed?.name||animal.data?.animal?.species?.name;
 const preview=selected?.providerCode==='sandbox'||selected?.code?.includes('sandbox')||false;
 return <div className="standalone-checkout checkout-editorial checkout-refined">
  <header><PetlovLogo/><span className="checkout-header-label"><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="6" y="10" width="12" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg> Secure checkout</span></header>
  <main>
   {(book.isLoading||pack.isLoading)?<div className="checkout-columns checkout-loading" aria-busy="true"><div className="shop-skeleton detail"/><div className="shop-skeleton detail"/></div>:!data?<section className="checkout-pane checkout-unavailable"><h1>Reservation unavailable</h1><p>{pack.error instanceof Error?pack.error.message:'Return to the listing to start again.'}</p><Link className="btn" to="/animals">Browse animals</Link></section>:<>
    <div className="checkout-columns">
     <section className="checkout-pane checkout-payment-panel">
      <nav className="checkout-trail" aria-label="Checkout progress"><span>Arrival</span><span aria-hidden="true">/</span><strong aria-current="step">Payment</strong><span aria-hidden="true">/</span><span>Confirmation</span></nav>
      <h1>Payment</h1>
      <p className="checkout-intro">Complete your reservation for {data.name}.</p>
      {methods.isLoading?<SectionLoader label="Loading payment options"/>:methods.isError?<p role="alert">Payment methods unavailable. <button type="button" onClick={()=>methods.refetch()}>Retry</button></p>:null}
      <SavedDeliveryAddress accountId={account.id} country={destination} recipient={account.displayName||''} disabled={pay.isPending}/>
      <form onSubmit={e=>{e.preventDefault();if(!canPay||submitting.current||!address)return;submitting.current=true;const choice=selected?.kind==='crypto'&&asset&&selectedNetwork?{code:asset.code,network:selectedNetwork}:null;pay.mutate({choice,address})}}>

       <div className="checkout-payment-heading"><h2>Animal delivery</h2></div>
       <Select aria-label="Animal fulfilment" value={deliveryMode} options={[{value:"collection",label:"Collect from seller"},{value:"delivery",label:"Delivery to your address"}]} onChange={e=>setDeliveryMode(e.target.value)}/>
       {deliveryMode==="delivery"&&!data.transport?.available&&<p className="address-destination-note">{data.transport?.reason||"Checking animal delivery availability…"}</p>}
       <div className="checkout-payment-heading"><h2>Payment method</h2></div>
       <Select className="checkout-method-picker" menuTheme="payment-method" aria-label="Payment method" name="method" placeholder="Select payment method" value={selected?.code||''} groups={methodGroups} searchable={false} disabled={pay.isPending||cancel.isPending||methods.isLoading||methods.isError||!methodOptions.length} onChange={e=>{if(!available.some(m=>m.code===e.target.value))return;setMethod(e.target.value);setAssetCode('');setNetwork('')}}/>
       {selected?.kind==='crypto'&&<div className="checkout-asset-fields"><label className="field"><span>Currency</span><Select aria-label="Cryptocurrency" searchable name="asset" disabled={pay.isPending} value={asset?.code||''} options={selected.assets.map(a=>({value:a.code,label:a.name+' · '+a.code}))} onChange={e=>{setAssetCode(e.target.value);setNetwork('')}}/></label>{asset&&<div className="checkout-network">{asset.networks.length>1?<label className="field"><span>Network</span><Select aria-label="Payment network" disabled={pay.isPending} value={selectedNetwork||''} options={asset.networks.map(n=>({value:n,label:n}))} onChange={e=>setNetwork(e.target.value)}/></label>:<div className="checkout-network-line"><span>Network</span><strong>{selectedNetwork||'Unavailable'}</strong></div>}</div>}</div>}
       {methods.isSuccess&&!available.length&&<p role="alert">No payment methods are currently available.</p>}
       {!remaining&&<p className="checkout-alert" role="alert">Your reservation has expired. Return to the listing to reserve again.</p>}
       {data.amountDue==null&&<p className="checkout-alert" role="alert">Delivery pricing is unavailable for this order.</p>}

       {pay.isError&&<p className="checkout-alert" role="alert">{pay.error.message}</p>}
       <Button className="checkout-submit" type="submit" pending={pay.isPending} disabled={!canPay}>Continue to secure checkout <span aria-hidden="true">→</span></Button>
       <p className="checkout-payment-note">Review the amount and payment instructions on the next page.{preview?' Live settlement is not available. Do not send funds.':''}</p>
      </form>
      <div className="checkout-bottom-links"><button className="checkout-cancel" disabled={cancel.isPending||pay.isPending} onClick={()=>setCancelOpen(true)}>Cancel reservation</button><SellerMessage contextType="listing" contextId={data.listingId} note="Optional. You can pay without sending a message." /><Link to="/help">Get help</Link></div>
     </section>
     <aside className="checkout-pane checkout-order-panel">
      <div className="checkout-summary-top"><h2>Order summary</h2><div className={'checkout-reservation '+(remaining<=120?'ending':'')}><span>{remaining?'Reserved for':'Expired'}</span><time className="checkout-timer" aria-label="Reservation time remaining">{Math.floor(remaining/60)}:{String(remaining%60).padStart(2,'0')}</time></div></div>
      <div className="checkout-order-items"><div className="checkout-line checkout-animal-line">{animalPhoto&&<img className="checkout-animal-photo" src={animalPhoto} alt={data.name}/>}<div><strong>{data.name}</strong>{animalType&&<small>{animalType}</small>}<Link to={'/animals/'+data.listingId}>View listing</Link></div><Price amount={data.price} currency={data.currency}/></div>
      {items.length>0&&<div className="checkout-items-label">Care supplies</div>}{items.map((i,index)=><div className="checkout-line" key={i.title+index}><div><span>{i.productName||i.title}</span><small>{i.title}</small></div><Price amount={i.price} currency={i.currency||data.currency}/></div>)}</div>
      <div className="checkout-line checkout-shipping-line"><span>Supply delivery</span>{data.shipping==null?<small>Unavailable</small>:data.shipping==='0'?<strong>—</strong>:<Price amount={data.shipping} currency={data.currency}/>}</div>
      {deliveryMode==="delivery"&&<div className="checkout-line"><div><span>Animal delivery</span>{data.transport?.available&&<small>{data.transport.distanceKm} km · {(data.transport.weightGrams||0)/1000} kg</small>}</div>{data.transport?.available?<Price amount={data.transport.amount} currency={data.currency}/>:<small>Awaiting quote</small>}</div>}<div className="checkout-line"><span>Tax</span><Price amount={String(BigInt(data.tax||'0')+BigInt(data.regionalFee||'0'))} currency={data.currency}/></div><div className="checkout-line"><span>Service fee</span><Price amount={data.serviceFee} currency={data.currency}/></div><div className="checkout-line checkout-total"><div><strong>Amount due</strong><small>{pack.isFetching?'Updating total…':'Includes delivery, tax and service fee'}</small></div>{data.amountDue!=null?<Price amount={data.amountDue} currency={data.currency}/>:<span>Pending</span>}</div>
      <p className="checkout-estimate-note">Delivery charges and any configured taxes are reflected in the total.</p>
      <details className="checkout-arrangements"><summary><span>Arrival arrangements</span><small>{data.items.length} items</small></summary>{data.items.map((i,index)=><div className="checkout-arrangement-row" key={i.title+index}><span>{i.title}</span><strong>{i.decision==='purchase'?'Included':i.decision==='already_owned'?'Already owned':'Arrange separately'}</strong></div>)}</details>
     </aside>
    </div>
    <Dialog open={cancelOpen} title="Release this reservation?" onClose={()=>{if(!cancel.isPending)setCancelOpen(false)}}><p>Your reservation will end. You can return to the animal listing and prepare a new purchase if it is still available.</p>{cancel.isError&&<p role="alert">{cancel.error.message}</p>}<Button type="button" pending={cancel.isPending} disabled={pay.isPending} onClick={()=>cancel.mutate()}>Release reservation</Button></Dialog>
   </>}
  </main>
 </div>
}
