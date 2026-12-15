import { DonationAdmin } from './Donations';
import {AdminMailer} from './AdminMailer';
import {AdminServiceStatus} from './AdminServiceStatus';
import {AdminMarketPricing} from './AdminMarketPricing';
import {PlatformInventory} from './PlatformInventory';
import {RefundWorkflow} from './RefundWorkflow';
import {AdminOrderWorkspace} from './AdminOrderWorkspace';
import {ListingReviewWorkspace} from './ListingReviewWorkspace';
import {useConfirmation} from '../components/ConfirmModal';
import {SellerVerification,SellerVerificationForm} from './SellerVerification';
import {AdminOverview} from './AdminOverview';
import {ChatAttachmentPreview} from '../components/ChatAttachmentPreview';
import {useLiveMessages} from '../components/useLiveMessages';
import {AnimalPhotoPicker} from '../components/AnimalPhotoPicker';
import {SavedDeliveryAddress,useSavedDeliveryAddress} from '../components/SavedDeliveryAddress';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useState, useEffect, useRef } from 'react';
import { api, ApiError, setAccessToken, getAccessToken } from '../api/client';
import { MediaUploader } from '../components/MediaUploader';
import { PetlovLogo } from '../components/PetlovLogo';
import { Button, Price, SectionLoader, Skeleton, Status, SaveControl, Dialog, ArrowIcon } from '../components/ui';
import { Select } from '../components/Select';
import { useSession } from '../providers/AppProviders';
import { serviceLinks } from '../data/imagery';
import { AccountIcon } from '../layouts/CustomerAccountLayout';
import { ageLabel } from '../components/cards';
import { AnimalCareProfile } from './AnimalCarePage';
import { SellerMessage } from '../components/SellerMessage';
import { addressFromForm, DeliveryAddressFields } from '../components/DeliveryAddress';
import { DeliveryAdmin } from './DeliveryAdmin';
import { OperationsDesk } from './OperationsDesk';
import { PaymentReviews, ReceivingWallets } from './PaymentAdmin';
import type { Account } from '../providers/AppProviders';

type OrderSummary = { id: string; number: string; title: string; summary: string; statusLabel: string; total: string; currency: string; placedAt: string; photo?: string | null; photoItemId?: string | null };
type OrderDetail = {
 animalDeliveryMode?:string;animalDeliveryAmount?:string;serviceFee?:string;serviceFeeBps?:number;regionalCheckoutFee?:string;regionalCheckoutFeeBps?:number;animalTracking?:{status:string;estimatedStart:string|null;estimatedEnd:string|null;carrier:string|null;trackingReference:string|null}|null;
  id: string; number: string; placedAt: string; statusLabel: string; summary: string; paymentStatus: string; fulfilmentStatus: string; refundStatus?: string | null; currency: string;
  subtotal: string; shipping: string; tax: string; total: string; paymentId: string | null; addressEditable: boolean;
  address: { recipient: string; line1: string; line2: string | null; city: string; region: string | null; postalCode: string; countryCode: string; phone: string | null } | null;
  items: { title: string; type: string; quantity: number; price: string; slug: string | null; listingId: string | null; available: boolean; photo?:string|null; photoItemId?:string|null }[];
  shipment: { status: string; carrier: string | null; trackingNumber: string | null } | null;
  delivery?: {status:string;estimatedStart:string|null;estimatedEnd:string|null}|null;
  shipments?: {status:string;carrier:string|null;trackingNumber:string|null;estimatedStart:string|null;estimatedEnd:string|null;deliveredAt:string|null}[];
  steps: { label: string; state: string }[];
  handover: { status: string; buyerConfirmed: boolean; sellerConfirmed: boolean; listingId: string | null; stageReached?:boolean; canConfirm?:boolean; blockedReason?:string|null } | null;
};

const closedActivity = new Set(['Cancelled', 'Refunded', 'Partly refunded', 'Complete', 'Delivered', 'Supplies delivered']);

function OrderHistory({ current = false }: { current?: boolean }) {
  const orders = useQuery({ queryKey: ['my-orders'], queryFn: () => api<OrderSummary[]>('/me/orders') });
  if (orders.isLoading) return <SectionLoader label="Opening orders" />;
  const rows = orders.data ?? [];
  if (!rows.length) return current ? <div className="customer-activity-row"><AccountIcon name="orders"/><div><strong>No orders yet</strong><p>Purchases will appear here.</p></div></div> : null;
  const shown = current ? [...rows].sort((a, b) => Number(closedActivity.has(a.statusLabel)) - Number(closedActivity.has(b.statusLabel))) : rows;
  if (!current) {
    return (
      <div className="saved-list">
        {shown.map((order) => {
          const placed = new Date(order.placedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
          return (
            <article className={'saved-card'+(order.photoItemId ? '' : ' saved-supply')} key={order.id}>
              <Link className="saved-card-link" to={`/account/orders/${order.id}`}>
                <div className="saved-photo">{order.photoItemId ? <ReservationPhoto id={order.id} alt={order.title} path={'/orders/'+order.id+'/items/'+order.photoItemId+'/photo'} /> : order.photo ? <img src={order.photo} alt={order.title} /> : <div className="saved-photo-empty"><small>Photograph not available</small></div>}</div>
                <div className="saved-body">
                  <p className="saved-kicker">{order.statusLabel}</p>
                  <h2>{order.title}</h2>
                  <p>{order.number} · {order.summary}</p>
                  <p>{placed}</p>
                  <p className="saved-price"><Price amount={order.total} currency={order.currency} /></p>
                  <span className="saved-buy">View order</span>
                </div>
              </Link>
            </article>
          );
        })}
      </div>
    );
  }
  return (
    <div className="order-list">
      {shown.map((order) => (
        <article className={'order-card'+(closedActivity.has(order.statusLabel) ? ' is-closed' : '')} key={order.id}>
          <Link className="order-card-link" to={`/account/orders/${order.id}`}>
            <strong>{order.title}</strong>
            <span className="order-status">{order.statusLabel}</span>
            <span className="order-meta">{order.number} · {order.summary} · {new Date(order.placedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
          </Link>
          <Price amount={order.total} currency={order.currency} />
        </article>
      ))}
    </div>
  );
}

function OrderItemPhoto({item,orderId}:{item:OrderDetail['items'][number];orderId:string}){
 const [src,setSrc]=useState<string|null>(item.photo||null);
 useEffect(()=>{
   setSrc(item.photo||null);
   if(!item.photoItemId)return;
   const controller=new AbortController();let objectUrl:string|undefined;
   fetch((import.meta.env.VITE_API_URL||'/api/v1')+'/orders/'+encodeURIComponent(orderId)+'/items/'+encodeURIComponent(item.photoItemId)+'/photo',{headers:{authorization:'Bearer '+getAccessToken()},credentials:'include',signal:controller.signal}).then(r=>{if(!r.ok)throw Error('Photo unavailable');return r.blob()}).then(blob=>{if(controller.signal.aborted)return;objectUrl=URL.createObjectURL(blob);setSrc(objectUrl)}).catch(()=>{});
   return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)};
 },[item.photo,item.photoItemId,orderId]);
 return <div className="order-item-icon order-item-photo">{src?<img src={src} alt={item.title} onError={()=>setSrc(null)}/>:<AccountIcon name={item.type==='animal'?'animals':'bag'}/>}</div>;
}
function refundPaymentLabel(status?: string | null) {
  if (status==='sent') return 'Paid · refund sent';
  if (status==='approved') return 'Paid · refund approved';
  if (status==='awaiting_wallet') return 'Paid · wallet needed';
  if (status==='wallet_confirmation_required') return 'Paid · confirm wallet';
  return 'Paid · refund under review';
}
export function OrderDetailPage({ id }: { id: string }) {
  const { account } = useSession();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [action, setAction] = useState<'handover'|'cancel'|'report'|null>(null);
  const [careConfirmed,setCareConfirmed]=useState(false);
  useEffect(()=>{setEditing(false);setAction(null);setNotice('');setError('');setCareConfirmed(false)},[id,account?.id]);
  const order = useQuery({ queryKey: ['order', id], enabled:!!account, queryFn: () => api<OrderDetail>(`/orders/${id}`),refetchInterval:10000 });
  const [addressCountry,setAddressCountry]=useState<string|null>(null);
  const addressDestination=addressCountry||order.data?.address?.countryCode||account?.countryCode||'US';
  const destinationCheck=useQuery({queryKey:['order-destination',account?.id,id,addressDestination],enabled:!!account&&editing&&!!order.data,queryFn:()=>api<{allowed:boolean;message:string|null;code?:string;shipping?:string;tax?:string;difference?:string}>('/orders/'+id+'/address/destination?country='+encodeURIComponent(addressDestination)),retry:2,staleTime:0,refetchInterval:30000,refetchOnWindowFocus:true});
  useEffect(()=>{if(!editing)setAddressCountry(null)},[editing,id]);
  const saveAddress = useMutation({
    mutationFn: (address: ReturnType<typeof addressFromForm>) => api<OrderDetail>(`/orders/${id}/address`, { method: 'PUT', body: JSON.stringify({ address }) }),
    onSuccess: (next) => { client.setQueryData(['order', id], next); client.invalidateQueries({ queryKey: ['my-orders'] }); setNotice('Delivery address saved.'); setError(''); setEditing(false); },
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : 'The address was not saved.'),
  });
  const buyAgain = useMutation({
    mutationFn: () => api<{ added: { title: string }[]; skipped: { title: string; reason: string }[]; animal: { listingId: string; title: string } | null }>(`/orders/${id}/buy-again`, { method: 'POST' }),
    onSuccess: (result) => {
      client.invalidateQueries({ queryKey: ['cart', account?.id] });
      if (result.added.length) navigate('/account/cart');
      else if (result.animal) navigate(`/animals/${result.animal.listingId}`);
      else setError(result.skipped[0]?.reason || 'Nothing from this order can be bought again.');
    },
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : 'Those items could not be added.'),
  });
  const handover = useMutation({
    mutationFn: () => api(`/orders/${id}/handover`, { method: 'POST', body: JSON.stringify({ careConfirmed: true }) }),
    onSuccess: () => { client.invalidateQueries({ queryKey: ['order', id] }); setAction(null); setError(''); setNotice('Handover recorded. Ownership is updated when the seller confirms as well.'); },
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : 'Handover could not be confirmed.'),
  });
  const cancel = useMutation({
    mutationFn: () => api(`/orders/${id}/cancel`, { method: 'POST' }),
    onSuccess: () => { client.invalidateQueries({ queryKey: ['order', id] }); client.invalidateQueries({ queryKey: ['my-orders'] }); setAction(null); setError(''); setNotice('The order was cancelled.'); },
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : 'The order was not cancelled.'),
  });
  const dispute = useMutation({
    mutationFn: (reason: string) => api(`/orders/${id}/disputes`, { method: 'POST', body: JSON.stringify({ kind: 'complaint', reason }) }),
    onSuccess: () => {setAction(null);setError('');setNotice('Your report has been submitted.');},
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : 'The report was not sent.'),
  });
  if (order.isLoading) return <SectionLoader label="Opening order" />;
  if (order.isError || !order.data) return <p role="alert">That order could not be opened. <Link to="/account/orders">Back to orders</Link></p>;
  const data = order.data;
  const supplies = data.items.some((item) => item.type === 'product');
  const paid=['paid','partially_fulfilled','fulfilled'].includes(data.paymentStatus);
  const refundPending=data.fulfilmentStatus==='refund_pending'&&!['refunded','partially_refunded'].includes(data.paymentStatus);
  const refundVisible=refundPending||data.paymentStatus==='refunded';
  const stopped=refundPending||['cancelled','refunded','partially_refunded'].includes(data.paymentStatus);
  const handoverVisible=!!data.handover&&(data.handover.status==='completed'||(data.handover.stageReached===true&&!stopped));
  const deliverySteps=data.steps.map(step=>step.label==='Handover'&&!handoverVisible?{...step,state:'waiting'}:step);
  const dateLabel=(value:string)=>new Date(value+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
  const estimate=data.delivery?.estimatedStart&&data.delivery.estimatedEnd?(data.delivery.estimatedStart===data.delivery.estimatedEnd?dateLabel(data.delivery.estimatedEnd):dateLabel(data.delivery.estimatedStart)+' – '+dateLabel(data.delivery.estimatedEnd)):null;
  const busy=handover.isPending||cancel.isPending||dispute.isPending;
  const openAction=(value:'handover'|'cancel'|'report')=>{setError('');setNotice('');setCareConfirmed(false);setAction(value)};
  return (
    <article className="order-detail order-workspace">
      <Link className="order-back" to="/account/orders">← All orders</Link>
      <header className="order-detail-head">
        <div><div className="order-reference">{data.number} <span>·</span> {new Date(data.placedAt).toLocaleDateString(undefined,{day:'numeric',month:'long',year:'numeric'})}</div><h1>{data.items[0]?.title||'Order details'}</h1><p>{data.items.length} {data.items.length===1?'item':'items'} in this order</p></div>
        <span className={'order-state '+(stopped?'stopped':paid?'paid':'pending')}><i/>{data.statusLabel}</span>
      </header>
      {notice&&<p className="order-feedback" role="status">{notice}</p>}
      {error&&!action&&!editing&&<p className="order-feedback is-error" role="alert">{error}</p>}
      <section className="order-progress-panel">
        <div className="order-section-head"><div><h2>{refundVisible?'Refund progress':'Order progress'}</h2><p>{data.summary}</p></div>{data.addressEditable&&supplies&&!data.address&&!stopped&&<button className="order-text-button" onClick={()=>{setEditing(true);setError('')}}>Add delivery address →</button>}</div>
        {refundVisible?<RefundWorkflow id={data.id}/>:<ol className="order-steps">{deliverySteps.map((step,index)=><li className={'order-step '+step.state} key={step.label} aria-current={step.state==='current'?'step':undefined}><i>{step.state==='done'?'✓':index+1}</i><span>{step.label}</span></li>)}</ol>}
      </section>
      <div className="order-workspace-grid">
        <div className="order-main-column">
          <section className="order-surface"><div className="order-section-head"><h2>Order items</h2><span className="order-meta">{data.items.length} items</span></div>
            <div className="order-lines">{data.items.map((item,index)=><div className="order-line" key={index+'-'+item.title}><OrderItemPhoto item={item} orderId={data.id}/><div className="order-item-info">{item.type==='product'&&item.slug?<Link to={'/shop/'+item.slug}>{item.title}</Link>:item.listingId?<Link to={'/animals/'+item.listingId}>{item.title}</Link>:<strong>{item.title}</strong>}<small>{item.type==='animal'?(data.animalDeliveryMode==='delivery'?'Animal delivery':'Collection at handover'):'Quantity '+item.quantity}</small></div><Price amount={String(BigInt(item.price)*BigInt(item.quantity))} currency={data.currency}/></div>)}</div>
          </section>
          {refundPending?<section className="order-surface"><h2>Fulfilment on hold</h2><p className="order-meta">{data.refundStatus==='sent'?'Your refund has been sent. Delivery and handover stay paused until it is complete.':data.refundStatus==='approved'?'Your refund is approved. Delivery and handover stay paused until it is sent.':'The order is under refund review. Delivery and animal handover updates are paused. Contact support for assistance with the refund.'}</p></section>:null}{supplies&&!stopped&&<section className="order-surface delivery-overview"><div className="order-section-head"><h2>Supply delivery</h2><span className="order-meta">{data.delivery?.status==='delivered'?'Delivered':data.delivery?.status==='shipped'?'On the way':!data.address?'Address required':!paid?'Awaiting payment':'Preparing'}</span></div><div className="delivery-estimate"><span>Estimated arrival</span><strong>{!data.address?'Add your delivery address':estimate||'Awaiting delivery schedule'}</strong><small>{!data.address?'We need your delivery destination to arrange a shipment.':estimate?'Estimated by the seller; delivery dates may change.':'Your seller will provide an estimate once delivery is arranged.'}</small></div>{(data.shipments||[]).map((shipment,i)=><div className="delivery-shipment" key={i}><strong>{shipment.carrier||'Shipment '+(i+1)}</strong><span>{shipment.status==='delivered'?'Delivered':shipment.status==='shipped'?'Dispatched':'Preparing'}</span>{shipment.trackingNumber&&<small>Tracking number: {shipment.trackingNumber}</small>}{shipment.estimatedEnd&&<small>Expected by {dateLabel(shipment.estimatedEnd)}</small>}</div>)}</section>}
          {!stopped&&data.animalDeliveryMode==="delivery"&&<section className="order-surface"><div className="order-section-head"><h2>Animal delivery</h2><span className="order-meta">{data.animalTracking?.status==="delivered"?"Delivered":data.animalTracking?.status==="in_transit"?"On the way":"Awaiting schedule"}</span></div><div className="delivery-estimate"><span>Estimated arrival</span><strong>{data.animalTracking?.estimatedEnd?dateLabel(data.animalTracking.estimatedStart||data.animalTracking.estimatedEnd)+" – "+dateLabel(data.animalTracking.estimatedEnd):"Awaiting delivery schedule"}</strong>{data.animalTracking?.carrier&&<small>{data.animalTracking.carrier}</small>}{data.animalTracking?.trackingReference&&<small>Reference: {data.animalTracking.trackingReference}</small>}</div></section>}{supplies||data.address?<section className="order-surface order-address">
            <div className="order-section-head"><h2>{supplies?'Delivery address':'Contact address'}</h2>{data.addressEditable&&!stopped&&!editing&&<button className="order-text-button" onClick={()=>{setEditing(true);setError('')}}>{data.address?'Edit address':'Add address'} <ArrowIcon /></button>}</div>
            {data.address?<address><strong>{data.address.recipient}</strong><span>{data.address.line1}</span>{data.address.line2&&<span>{data.address.line2}</span>}<span>{[data.address.city,data.address.region,data.address.postalCode].filter(Boolean).join(', ')}</span><span>{data.address.countryCode}</span>{data.address.phone&&<span>{data.address.phone}</span>}</address>:<p className="order-empty-copy">No delivery address added yet.</p>}
            <p className="order-meta">{supplies?(data.animalDeliveryMode==='delivery'?'Delivery destination for your animal and supplies.':'Delivery applies to supplies only. Animals are collected separately.'):'Contact information for this order.'}</p>
            {data.shipment?.trackingNumber&&<div className="order-tracking"><small>Shipment tracking</small><strong>{data.shipment.carrier||'Carrier'} · {data.shipment.trackingNumber}</strong></div>}
          </section>:null}
          {data.handover&&handoverVisible&&<section className="order-surface"><div className="order-section-head"><h2>Animal handover</h2><span className="order-meta">{data.handover.status==='completed'?'Completed':data.handover.buyerConfirmed?'Awaiting seller':data.handover.canConfirm?'Awaiting collection':paid?'Not ready for handover':'Pending payment'}</span></div><p className="order-meta">Confirm only after you have received the animal and arranged its essential care.</p><div className="order-handover-checks"><span>{data.handover.buyerConfirmed?'✓':'○'} Your confirmation</span><span>{data.handover.sellerConfirmed?'✓':'○'} Seller confirmation</span></div>{!data.handover.canConfirm&&!data.handover.buyerConfirmed&&data.handover.status!=='completed'&&<p className="order-handover-lock">{data.handover.blockedReason||'Handover is not ready yet.'}</p>}{data.handover.canConfirm&&!stopped&&<Button type="button" tone="ghost" onClick={()=>openAction('handover')}>Confirm handover</Button>}{data.handover.buyerConfirmed&&!data.handover.sellerConfirmed&&<p className="order-meta">Your confirmation is recorded. Ownership updates after the seller confirms.</p>}</section>}
        </div>
        <aside className="order-side-column"><section className="order-surface order-summary-panel"><h2>Order summary</h2><div className="order-totals"><div><span>Items</span><Price amount={data.subtotal} currency={data.currency}/></div><div><span>Supply delivery</span><Price amount={String(BigInt(data.shipping)-BigInt(data.animalDeliveryAmount||0))} currency={data.currency}/></div>{data.animalDeliveryMode==='delivery'&&<div><span>Animal delivery</span><Price amount={data.animalDeliveryAmount} currency={data.currency}/></div>}{data.serviceFee&&data.serviceFee!=='0'&&<div><span>Service fee</span><Price amount={data.serviceFee} currency={data.currency}/></div>}{data.tax!=='0'&&<div><span>Tax</span><Price amount={data.tax} currency={data.currency}/></div>}{data.regionalCheckoutFee&&data.regionalCheckoutFee!=='0'&&<div><span>Regional checkout fee</span><Price amount={data.regionalCheckoutFee} currency={data.currency}/></div>}<div className="order-grand-total"><strong>Total</strong><Price amount={data.total} currency={data.currency}/></div></div><div className="order-payment-state"><span>Payment</span><strong>{data.paymentStatus==='refunded'?'Refunded':data.paymentStatus==='partially_refunded'?'Partly refunded':refundPending?refundPaymentLabel(data.refundStatus):paid?'Paid':data.paymentStatus==='pending_payment'?'Awaiting payment':data.paymentStatus==='payment_review'?'Under review':data.statusLabel}</strong></div>{data.paymentId&&<Link className="btn order-primary-action" to={'/payments/'+data.paymentId}>Continue to payment →</Link>}{!refundPending&&<Button type="button" tone="ghost" pending={buyAgain.isPending} onClick={()=>{setError('');buyAgain.mutate()}}>Buy again</Button>}</section>
          <section className="order-surface order-help-panel"><h2>Need assistance?</h2><p className="order-meta">Get help with this order, delivery or collection.</p><SellerMessage contextType="order" contextId={data.id} note="Optional. Ask the seller about this order before or after you pay." /><button className="order-help-action" onClick={()=>openAction('report')}>Report a problem <ArrowIcon /></button><Link className="order-help-action" to={"/account/support?order="+data.id}>Contact support <ArrowIcon /></Link>{data.paymentStatus==='pending_payment'&&<button className="order-help-action danger" onClick={()=>openAction('cancel')}>Cancel unpaid order <ArrowIcon /></button>}</section>
        </aside>
      </div>
      <Dialog className="delivery-address-modal" open={editing&&data.addressEditable&&!stopped} title={data.address?'Edit delivery address':'Add delivery address'} onClose={()=>{if(!saveAddress.isPending){setEditing(false);setError('')}}}>
        {editing&&<><p className="address-modal-intro">Enter the address where your care supplies should arrive.</p><form className="form order-address-form" key={id} onSubmit={event=>{event.preventDefault();if(!destinationCheck.data?.allowed||destinationCheck.isFetching||destinationCheck.isError||saveAddress.isPending)return;setError('');saveAddress.mutate(addressFromForm(new FormData(event.currentTarget)))}}><DeliveryAddressFields initial={data.address||{recipient:account?.displayName||''}} country={addressDestination} deliveryOnly={supplies} onCountryChange={value=>{setAddressCountry(value);setError('')}} legend={data.address?'Edit address':'Delivery details'}/>{destinationCheck.isFetching&&!destinationCheck.data?<p className="order-meta" role="status">Checking delivery availability…</p>:destinationCheck.isError?<p className="order-feedback is-error" role="alert">Delivery availability is being checked again automatically.</p>:destinationCheck.data?.code==='delivery_change_review'?<div className="address-delivery-adjustment" role="status">{destinationCheck.data.shipping!=null&&destinationCheck.data.tax!=null?<><div><span>Delivery</span><Price amount={destinationCheck.data.shipping} currency={data.currency}/></div><div><span>Tax</span><Price amount={destinationCheck.data.tax} currency={data.currency}/></div></>:<p className="address-destination-note">Calculating delivery and tax…</p>}<Link to="/account/support">Review order adjustment →</Link></div>:destinationCheck.data&&!destinationCheck.data.allowed?<p className="address-destination-note" role="status">{destinationCheck.data.message}</p>:null}{error&&<p className="order-feedback is-error" role="alert">{error}</p>}<div className="order-form-actions"><Button type="submit" disabled={!destinationCheck.data?.allowed||destinationCheck.isFetching||destinationCheck.isError} pending={saveAddress.isPending}>Save delivery address</Button></div></form></>}
      </Dialog>
      <Dialog open={action!==null} title={action==='handover'?'Confirm animal handover':action==='cancel'?'Cancel this order?':'Report a problem'} onClose={()=>{if(!busy){setAction(null);setError('')}}}>
        {action==='handover'?<div className="order-dialog-body"><p>Only confirm when the animal is in your care.</p><label className="order-consent"><input type="checkbox" checked={careConfirmed} onChange={e=>setCareConfirmed(e.target.checked)}/>I have received the animal and arranged its essential care.</label><Button type="button" pending={handover.isPending} disabled={!careConfirmed} onClick={()=>handover.mutate()}>Confirm handover</Button></div>:action==='cancel'?<div className="order-dialog-body"><p>This will cancel the unpaid order and release its reservation. Do not cancel if you have already transferred funds.</p><Button type="button" pending={cancel.isPending} onClick={()=>cancel.mutate()}>Cancel order</Button></div>:action==='report'?<form className="form order-dialog-body" onSubmit={event=>{event.preventDefault();const reason=String(new FormData(event.currentTarget).get('reason')||'').trim();if(reason.length>=8)dispute.mutate(reason);else setError('Please describe the issue in at least 8 characters.')}}><label className="field"><span>What happened?</span><textarea name="reason" required minLength={8} maxLength={2000} rows={4} placeholder="Describe the issue with your order"/></label><Button type="submit" pending={dispute.isPending}>Send report</Button></form>:null}
        {action&&error&&<p role="alert" className="order-feedback is-error">{error}</p>}
      </Dialog>
    </article>
  );
}

function Reservations() {
  const reservations = useQuery({
    queryKey: ['reservations'],
    queryFn: () => api<{ listingId: string; title: string; animalName: string; breedName: string | null; price: string; currency: string }[]>('/me/reservations'),
  });
  if (!reservations.data?.length) return null;
  return (
    <section className="section">
      <h2 className="section-title">Reserved animals</h2>
      {reservations.data.map((item) => (
        <Link className="row" key={item.listingId} to={`/animals/${item.listingId}`}>
          <strong>{item.animalName}</strong>
          <em>{item.breedName || item.title}</em>
          <Price amount={item.price} currency={item.currency} />
        </Link>
      ))}
    </section>
  );
}

function CountryField() {
  const countries = useQuery({ queryKey: ['countries'], queryFn: () => api<{ code: string; name: string }[]>('/countries') });
  return (
    <label className="field">
      <span>Country</span>
      <Select name="country" required flags searchable loading={countries.isLoading} defaultValue="US" options={(countries.data || []).map((country) => ({ value: country.code, label: country.name }))} />
    </label>
  );
}

function AuthFrame({ children }: { mode: 'login' | 'register'; children: React.ReactNode }) {
  return (
    <section className="auth-page auth-editorial">
      <header className="auth-top"><PetlovLogo tone="light" /><Link to="/animals">Explore animals <ArrowIcon /></Link></header>
      <div className="auth-layout">
        <div className="auth-scene"><span>THE LOVING HEARTS PET MARKETPLACE</span><h1>Life is better<br/>with animals.</h1><p>Find your next companion, shop their essentials and discover everyday care.</p></div>
        <div className="auth-card">{children}<nav className="auth-legal"><Link to="/help">Help centre</Link><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link></nav></div>
      </div>
    </section>
  );
}

export function LoginPage() {
  const { setAccount } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [error, setError] = useState('');
  const requestedReturn = searchParams.get('returnTo') || '/account';
  const returnTo = requestedReturn.startsWith('/') && !requestedReturn.startsWith('//') ? requestedReturn : '/account';
  const login = useMutation({
    mutationFn: (body: { email: string; password: string }) => api<{ accessToken: string; user: Account }>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (result) => {
      setAccessToken(result.accessToken);
      setAccount(result.user, result.accessToken);
      navigate(returnTo, { replace: true });
    },
    onError: (reason, variables) => {
      if (reason instanceof ApiError && reason.code === 'email_unverified') {
        const details = reason.details && typeof reason.details === 'object' ? reason.details as { email?: string; codeSent?: boolean } : {};
        const email = (details.email || variables.email || '').trim().toLowerCase();
        const sent = details.codeSent === false ? '0' : '1';
        navigate(`/verify?email=${encodeURIComponent(email)}&returnTo=${encodeURIComponent(returnTo)}&sent=${sent}`, { replace: true });
        return;
      }
      setError(reason instanceof ApiError ? reason.message : 'Sign-in did not succeed.');
    },
  });
  if(/^\/admin(?:\/|$)/.test(returnTo))return <a href="/admin/login">Continue to administrator sign in</a>;
  return (
    <AuthFrame mode="login">
      <form className="form auth-form" onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); login.mutate({ email: String(data.get('email')).trim(), password: String(data.get('password')) }); }}>
        <div className="auth-form-heading"><span>YOUR LOVING HEARTS PET ACCOUNT</span><h2>Sign in</h2><p>Access your saved listings and orders.</p></div>
        <label className="field"><span>Email address</span><input name="email" type="email" autoComplete="username" defaultValue={searchParams.get('email') || ''} placeholder="you@example.com" required /></label>
        <label className="field"><span>Password</span><input name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required /></label>
        {error ? <p className="error auth-error" role="alert">{error}</p> : null}
        <Button type="submit" pending={login.isPending}>Sign in</Button>
        <div className="auth-form-links"><Link to={`/forgot`}>Forgot password?</Link><span>New to Loving Hearts Pet? <Link to={`/register?returnTo=${encodeURIComponent(returnTo)}`}>Create an account</Link></span></div>
      </form>
    </AuthFrame>
  );
}

function ResendVerificationButton({
  email,
  onError,
}: {
  email: string;
  onError: (message: string) => void;
}) {
  const [cooldown, setCooldown] = useState(0);
  const [notice, setNotice] = useState('');
  const resend = useMutation({
    mutationFn: () => api<{ accepted: boolean }>('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    }),
    onSuccess: () => {
      setNotice('A new code is on its way. Check your inbox and spam folder.');
      setCooldown(60);
    },
    onError: (reason) => {
      setNotice('');
      onError(reason instanceof ApiError ? reason.message : 'We could not resend the code. Please try again.');
    },
  });

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const ready = Boolean(email.trim());
  return (
    <div className="auth-resend">
      {notice ? <p className="auth-resend-notice" role="status">{notice}</p> : null}
      <Button
        type="button"
        tone="ghost"
        pending={resend.isPending}
        disabled={!ready || cooldown > 0}
        onClick={() => {
          onError('');
          setNotice('');
          resend.mutate();
        }}
      >
        {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
      </Button>
    </div>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [stage, setStage] = useState<'details' | 'confirm'>('details');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const requestedReturn = searchParams.get('returnTo') || '/account';
  const returnTo = requestedReturn.startsWith('/') && !requestedReturn.startsWith('//') ? requestedReturn : '/account';
  const register = useMutation({
    mutationFn: (body: Record<string, string>) => api('/auth/register', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => setStage('confirm'),
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : 'The account was not created.'),
  });
  const verify = useMutation({
    mutationFn: (body: { email: string; code: string }) => api('/auth/verify-email', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => navigate(`/login?returnTo=${encodeURIComponent(returnTo)}&email=${encodeURIComponent(email)}`, { replace: true }),
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : 'That confirmation code was not accepted.'),
  });
  return (
    <AuthFrame mode="register">
      {stage === 'details' ? (
        <form className="form auth-form" onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const nextEmail = String(data.get('email')).trim().toLowerCase();
          setEmail(nextEmail);
          setError('');
          register.mutate({ email: nextEmail, password: String(data.get('password')), displayName: String(data.get('name')).trim(), countryCode: String(data.get('country')) });
        }}>
          <div className="auth-form-heading"><span>JOIN LOVING HEARTS PET</span><h2>Create your account</h2><p>Save your favourites and manage your purchases.</p></div>
          <label className="field"><span>Your name</span><input name="name" autoComplete="name" placeholder="Full name" minLength={2} required /></label>
          <label className="field"><span>Email address</span><input name="email" type="email" autoComplete="email" placeholder="you@example.com" required /></label>
          <label className="field"><span>Create a password</span><input name="password" type="password" autoComplete="new-password" minLength={8} placeholder="At least 8 characters" required /><small className="auth-field-hint">Use at least 8 characters, including a letter and a number.</small></label>
          <CountryField />
          {error ? <p className="error auth-error" role="alert">{error}</p> : null}
          <Button type="submit" pending={register.isPending}>Create my account</Button>
          <p className="auth-switch">Already have an account? <Link to={`/login?returnTo=${encodeURIComponent(returnTo)}`}>Sign in</Link></p>
        </form>
      ) : (
        <form className="form auth-form" autoComplete="off" onSubmit={(event) => { event.preventDefault(); setError(''); verify.mutate({ email, code: String(new FormData(event.currentTarget).get('verification-code')).replace(/\D/g, '') }); }}>
          <div className="auth-form-heading"><span>ONE LAST STEP</span><h2>Confirm your email</h2><p>We sent a six-digit code to <strong>{email}</strong>.</p></div>
          <label className="field"><span>Confirmation code</span><input name="verification-code" inputMode="numeric" autoComplete="one-time-code" autoCorrect="off" spellCheck={false} maxLength={6} pattern="[0-9]{6}" placeholder="Enter your 6-digit code" required onInput={(event) => { event.currentTarget.value = event.currentTarget.value.replace(/\D/g, '').slice(0, 6); }} /></label>
          {error ? <p className="error auth-error" role="alert">{error}</p> : null}
          <Button type="submit" pending={verify.isPending}>Confirm email</Button>
          <ResendVerificationButton email={email} onError={setError} />
          <button className="auth-back-link" type="button" onClick={() => { setStage('details'); setError(''); }}>Back to account details</button>
        </form>
      )}
    </AuthFrame>
  );
}

export function VerifyPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState(() => (searchParams.get('email') || '').trim().toLowerCase());
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const sentFlag = searchParams.get('sent');
  const requestedReturn = searchParams.get('returnTo') || '/account';
  const returnTo = requestedReturn.startsWith('/') && !requestedReturn.startsWith('//') ? requestedReturn : '/account';
  const verify = useMutation({
    mutationFn: (body: { email: string; code: string }) => api('/auth/verify-email', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      setMessage('Your email is confirmed.');
      navigate(`/login?returnTo=${encodeURIComponent(returnTo)}&email=${encodeURIComponent(email)}`, { replace: true });
    },
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : 'That code was not accepted.'),
  });
  const intro = sentFlag === '0'
    ? <>We could not send a code just now for <strong>{email || 'your email'}</strong>. Use Resend below, then enter the six-digit code.</>
    : email
      ? <>We sent a six-digit code to <strong>{email}</strong>. Enter it below to finish signing in.</>
      : <>Enter the six-digit code we sent you. Didn’t get it? Resend below.</>;
  return (
    <AuthFrame mode="login">
      {message ? (
        <div className="auth-form-heading">
          <h2>Email confirmed</h2>
          <p>{message} <Link to={`/login?returnTo=${encodeURIComponent(returnTo)}&email=${encodeURIComponent(email)}`}>Sign in</Link></p>
        </div>
      ) : (
        <form className="form auth-form" autoComplete="off" onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const nextEmail = String(data.get('email')).trim().toLowerCase();
          setEmail(nextEmail);
          setError('');
          verify.mutate({ email: nextEmail, code: String(data.get('code')).replace(/\D/g, '') });
        }}>
          <div className="auth-form-heading"><span>ONE LAST STEP</span><h2>Confirm your email</h2><p>{intro}</p></div>
          {sentFlag === '1' && email ? <p className="auth-resend-notice" role="status">A new confirmation code is on its way. Check your inbox and spam folder.</p> : null}
          <label className="field"><span>Email address</span><input name="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value.trim().toLowerCase())} placeholder="you@example.com" required /></label>
          <label className="field"><span>Confirmation code</span><input name="code" inputMode="numeric" autoComplete="one-time-code" autoCorrect="off" spellCheck={false} maxLength={6} pattern="[0-9]{6}" placeholder="Enter your 6-digit code" required onInput={(event) => { event.currentTarget.value = event.currentTarget.value.replace(/\D/g, '').slice(0, 6); }} /></label>
          {error ? <p className="error auth-error" role="alert">{error}</p> : null}
          <Button type="submit" pending={verify.isPending}>Confirm email</Button>
          <ResendVerificationButton email={email} onError={setError} />
          <p className="auth-switch"><Link to={`/login?returnTo=${encodeURIComponent(returnTo)}&email=${encodeURIComponent(email)}`}>Back to sign in</Link></p>
        </form>
      )}
    </AuthFrame>
  );
}

export function ForgotPage() {
  const [sent, setSent] = useState(false);
  const send = useMutation({
    mutationFn: (email: string) => api('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),
    onSuccess: () => setSent(true),
  });
  if (sent) return <AuthFrame mode="login"><div className="auth-form-heading"><h2>Check your inbox</h2><p>If an account uses that email, a reset link is on its way.</p></div><Link to="/login">Back to sign in</Link></AuthFrame>;
  return (
    <AuthFrame mode="login"><form className="form auth-form" onSubmit={(event) => { event.preventDefault(); send.mutate(String(new FormData(event.currentTarget).get('email'))); }}>
      <h2 className="page-title">Reset your password</h2>
      <label className="field"><span>Email</span><input name="email" type="email" required /></label>
      {send.isError ? <p role="alert" className="error">Unable to send the reset link. Please try again.</p> : null}<Button type="submit" pending={send.isPending}>Send reset link</Button>
    </form></AuthFrame>
  );
}

export function ResetPage() {
  const [params] = useSearchParams();
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const reset = useMutation({
    mutationFn: (password: string) => api('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token: params.get('token'), password }) }),
    onSuccess: () => setDone(true),
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : 'The password was not changed.'),
  });
  if (done) return <AuthFrame mode="login"><div className="auth-form-heading"><h2>Password updated</h2><p>Your new password is ready to use.</p></div><Link to="/login">Sign in</Link></AuthFrame>;
  return (
    <AuthFrame mode="login"><form className="form auth-form" onSubmit={(event) => { event.preventDefault(); reset.mutate(String(new FormData(event.currentTarget).get('password'))); }}>
      <h2 className="page-title">Choose a new password</h2>
      <label className="field"><span>New password</span><input name="password" type="password" minLength={8} required /></label>
      {error ? <p className="error">{error}</p> : null}
      <Button type="submit" pending={reset.isPending}>Save password</Button>
    </form></AuthFrame>
  );
}

type ReservationRow = { id: string; listing_id: string; title: string; status: string; created_at: string; expires_at: string; animal_name: string; sex: string | null; date_of_birth: string | null; species_name: string; breed_name: string | null; city: string | null; country_code: string; purpose: string; price_minor: string | null; adoption_fee_minor: string | null; currency_code: string; listing_status: string; has_photo: number | null; order_id: string | null; order_status: string | null };

function holdWhen(start: string, end: string) {
  const opened = new Date(start);
  const closed = new Date(end);
  const day = opened.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const time = (value: Date) => value.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `Held ${day}, ${time(opened)} – ${time(closed)}`;
}

function reservationNext(row: ReservationRow) {
  const openOrder = Boolean(row.order_id) && !['cancelled', 'refunded'].includes(row.order_status || '');
  const forSale = row.listing_status === 'published';
  if (row.status === 'active') return { label: `Held until ${new Date(row.expires_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`, to: `/animals/${row.listing_id}?checkout=1`, action: 'Continue to purchase' };
  if (openOrder) return { label: 'Purchased', to: `/account/orders/${row.order_id}`, action: 'View order' };
  if (row.order_status === 'cancelled' || row.order_status === 'refunded') return { label: row.order_status === 'refunded' ? 'Refunded' : 'Order cancelled', to: forSale ? `/animals/${row.listing_id}` : null, action: forSale ? 'Reserve again' : null };
  if (row.status === 'cancelled') return { label: 'Released', to: forSale ? `/animals/${row.listing_id}` : null, action: forSale ? 'Reserve again' : null };
  return { label: 'Hold ended', to: forSale ? `/animals/${row.listing_id}` : null, action: forSale ? 'Reserve again' : null };
}

export function ReservationPhoto({ id, alt, path }: { id: string; alt: string; path?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    fetch((import.meta.env.VITE_API_URL || '/api/v1') + (path || '/me/reservations/' + encodeURIComponent(id) + '/photo'), { headers: { authorization: 'Bearer ' + getAccessToken() }, credentials: 'include', signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error('missing'); return response.blob(); })
      .then((blob) => { if (controller.signal.aborted) return; objectUrl = URL.createObjectURL(blob); setSrc(objectUrl); })
      .catch(() => { if (!controller.signal.aborted) setMissing(true); });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [id, path]);
  if (src) return <img src={src} alt={alt} />;
  return <div className="saved-photo-empty"><small>{missing ? 'Photograph not available' : ''}</small></div>;
}

type CareAnimal = {
  id: string; name: string; species: string; species_slug?:string; has_photo?:number; has_purchase_photo?:number; updated_at?:string; breed?: string | null; sex?: string | null; date_of_birth?: string | null;
  color?: string | null; weight_grams?: number | string | null; weight_milligrams?: number | string | null; microchip?: string | null; dietary_notes?: string | null;
  special_care?: string | null; emergency_contact?: string | null; reproductive_status?: string | null;
};

export function AnimalPortrait({animal}:{animal:CareAnimal}){
 return <div className="pet-portrait">{animal.has_photo||animal.has_purchase_photo?<ReservationPhoto key={animal.id+animal.updated_at} id={animal.id} alt={animal.name} path={'/me/animals/'+animal.id+'/photo'}/>:<div className="pet-portrait-empty"><AccountIcon name="animals"/><span>No photograph</span></div>}</div>;
}
function PetCollection({animals}:{animals:CareAnimal[]}){
 const [search,setSearch]=useState('');const [species,setSpecies]=useState('');
 const filtered=animals.filter(a=>(!species||a.species===species)&&[a.name,a.species,a.breed].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
 return <div className="pet-collection"><div className="pet-toolbar"><div><h2>Your companions <small>{animals.length}</small></h2><p>Manage profiles and everyday care in one place.</p></div><Link className="customer-action" to="/account/animals/new">+ Add animal</Link></div>
 {animals.length>0?<><div className="pet-filters"><label className="pet-search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input aria-label="Search your animals" placeholder="Search by name or breed" value={search} onChange={e=>setSearch(e.target.value)}/></label><Select aria-label="Filter by species" value={species} options={[{value:'',label:'All species'},...Array.from(new Set(animals.map(a=>a.species))).map(s=>({value:s,label:s}))]} onChange={e=>setSpecies(e.target.value)}/></div><div className="pet-grid">{filtered.map(a=><Link className="pet-card" key={a.id} to={'/account/animals/'+a.id}><AnimalPortrait animal={a}/><div className="pet-card-content"><span className="pet-eyebrow">{a.species}</span><h3>{a.name}</h3><p>{a.breed||'Breed not recorded'}</p><div className="pet-tags"><span>{ageLabel(a.date_of_birth)}</span><span>{a.sex==='female'?'Female':a.sex==='male'?'Male':'Sex not recorded'}</span></div><div className="pet-card-footer"><span>View care profile</span><span aria-hidden="true">→</span></div></div></Link>)}</div>{!filtered.length&&<div className="customer-empty"><h3>No matching animals</h3><p>Try another name or species.</p><button className="btn ghost" onClick={()=>{setSearch('');setSpecies('')}}>Clear filters</button></div>}</>:<div className="pet-empty"><AccountIcon name="animals"/><h3>Make a home for your companions.</h3><p>Add your first animal to keep its identity and daily care information together.</p><Link className="customer-action" to="/account/animals/new">Add your first animal →</Link></div>}</div>;
}
export function AccountPage() {
 const {account}=useSession(); const location=useLocation();
 const path=location.pathname.split('/').filter(Boolean); const section=path[1]||'overview'; const orderId=section==='orders'?path[2]:''; const animalId=section==='animals'?(path[2]||''):'';
 const dashboard=useQuery({queryKey:['dashboard'],enabled:Boolean(account)&&!orderId,queryFn:()=>api<{animals:CareAnimal[];orders:{id:string;status:string;total_minor:string;currency_code:string}[];reservations:{id:string;listing_id:string;title:string;status:string;created_at:string;expires_at:string;animal_name:string;sex:string|null;date_of_birth:string|null;species_name:string;breed_name:string|null;city:string|null;country_code:string;purpose:string;price_minor:string|null;adoption_fee_minor:string|null;currency_code:string;listing_status:string;has_photo:number|null;order_id:string|null;order_status:string|null}[];unread:number}>('/me/dashboard')});
 const saved=useQuery({queryKey:['saved',account?.id],enabled:Boolean(account)&&!orderId,queryFn:()=>api<unknown[]>('/me/saved')});
 const client=useQueryClient();
 const [removeId,setRemoveId]=useState<string|null>(null);
 const removeReservation=useMutation({mutationFn:(id:string)=>api('/me/reservations/'+encodeURIComponent(id),{method:'DELETE'}),onSuccess:async()=>{await client.invalidateQueries({queryKey:['dashboard']});await client.invalidateQueries({queryKey:['reservations']});await client.invalidateQueries({queryKey:['my-reservations']});setRemoveId(null);}});
 if(orderId) return <OrderDetailPage id={orderId}/>;
 if(dashboard.isLoading)return <SectionLoader label="Opening your account"/>;
 if(dashboard.isError)return <div role="alert">Could not load your account. <button onClick={()=>dashboard.refetch()}>Try again</button></div>;
 const d=dashboard.data;
 const empty=(title:string,description:string,label:string,to:string)=><div className="customer-empty"><h3>{title}</h3><p>{description}</p><Link className="customer-action" to={to}>{label} <ArrowIcon /></Link></div>;
 const animals=<PetCollection animals={d?.animals||[]}/>;
 const orders=d?.orders.length?<OrderHistory/>:empty('No orders yet','Your purchases and payment updates will appear here.','Browse marketplace','/animals');
 const reservationList=[...(d?.reservations??[])].sort((a,b)=>Number(b.status==='active')-Number(a.status==='active')||Number(b.id)-Number(a.id));
 const removing=reservationList.find(row=>row.id===removeId)||null;
 const reservations=!reservationList.length?empty('No reservations yet','A hold on an animal will appear here with its photograph and the next step.','Find an animal','/animals'):<><div className="saved-list">{reservationList.map(row=>{
  const next=reservationNext(row);
  const sex=row.sex==='female'?'Female':row.sex==='male'?'Male':null;
  const place=[row.city,row.country_code].filter(Boolean).join(', ');
  const price=row.purpose==='sale'?row.price_minor:row.adoption_fee_minor;
  const name=row.animal_name||row.title;
  const body=<><div className="saved-photo">{row.has_photo?<ReservationPhoto id={row.listing_id} alt={name}/>:<div className="saved-photo-empty"><small>Photograph not available</small></div>}</div><div className="saved-body"><p className="saved-kicker">{next.label}</p><h2>{name}</h2><p>{[row.breed_name,row.species_name].filter(Boolean).join(' · ')}</p><p>{[row.sex&&sex,ageLabel(row.date_of_birth)].filter(Boolean).join(' · ')}</p>{place?<p>{place}</p>:null}<p>{holdWhen(row.created_at,row.expires_at)}</p><p className="saved-price">{price?<Price amount={price} currency={row.currency_code}/>:row.purpose==='rehome'?'Rehome':'Adoption'}</p>{next.action?<span className="saved-buy">{next.action}</span>:null}</div></>;
  return <article className="saved-card" key={row.id}>{next.to?<Link className="saved-card-link" to={next.to}>{body}</Link>:<div className="saved-card-link">{body}</div>}<button type="button" className="reservation-remove" aria-label={'Remove '+name} onClick={()=>{removeReservation.reset();setRemoveId(row.id)}}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 7h16"/><path d="M9 7V5h6v2"/><path d="M8 7l1 13h6l1-13"/></svg></button></article>;
 })}</div><Dialog open={Boolean(removing)} title={removing?.status==='active'?'Release this reservation?':'Remove this reservation?'} onClose={()=>{if(!removeReservation.isPending)setRemoveId(null)}}><p>{removing?.status==='active'?'The hold ends, and this animal can be reserved again.':'It leaves this list. An order you already placed stays in Orders.'}</p>{removeReservation.isError&&<p role="alert">{removeReservation.error.message}</p>}<Button type="button" pending={removeReservation.isPending} onClick={()=>removing&&removeReservation.mutate(removing.id)}>Remove</Button></Dialog></>;
 if(animalId){const animal=d?.animals.find(item=>item.id===animalId);const tab=path[3]||'';if(!animal)return <div className="customer-heading"><h1>Care record not found</h1><p>This record is not on your account.</p><Link className="care-record-back" to="/account/animals">My animals</Link></div>;return <AnimalCareProfile key={animal.id+tab} animal={animal} tab={tab}/>;}
 if(section!=='overview')return <><div className="customer-heading"><span className="customer-kicker">MY ACCOUNT</span><h1>{section==='animals'?'My animals':section==='orders'?'My orders':'Reservations'}</h1></div>{section==='animals'?animals:section==='orders'?orders:reservations}</>;
 const openReservations=(d?.reservations??[]).filter(r=>r.status==='active');
 return <div className="customer-overview"><div className="customer-heading customer-overview-heading"><div><span className="customer-kicker">ACCOUNT OVERVIEW</span><h1>Welcome, {account?.displayName.split(' ')[0]}.</h1><p>Your animals and everyday care, together.</p></div><Link className="customer-action" to="/account/animals/new">+ Register an animal</Link></div><div className="customer-metrics">{[['animals','My animals',d?.animals.length,'/account/animals'],['orders','Orders',d?.orders.length,'/account/orders'],['reservations','Reservations',d?.reservations.length,'/account/reservations'],['saved','Saved items',saved.data?.length,'/saved']].map(([icon,label,count,to])=><Link key={String(to)} to={String(to)}><span className="customer-metric-icon"><AccountIcon name={String(icon)}/></span><strong>{count??'—'}</strong><span>{label}</span><span className="customer-metric-arrow" aria-hidden="true"><ArrowIcon /></span></Link>)}</div>{Boolean(d?.unread)&&<Link className="customer-update" to="/account/messages"><span className="customer-dot"/>{d?.unread} unread updates <span>View messages →</span></Link>}<div className="customer-overview-grid"><div className="customer-overview-main"><section className="customer-panel customer-companion-panel"><div className="customer-panel-head"><h2>My animals</h2><Link to="/account/animals">View all →</Link></div>{d?.animals.length?d.animals.map(a=><Link className="customer-record" key={a.id} to={'/account/animals/'+a.id}><strong>{a.name}</strong><span>{[a.breed,a.species].filter(Boolean).join(' · ')}</span></Link>):<div className="customer-welcome-empty"><span className="customer-empty-icon"><AccountIcon name="animals"/></span><div><h3>Make room for a companion</h3><p>Discover animals or register one you already care for.</p><Link to="/animals">Explore animals →</Link></div></div>}</section><section className="customer-panel customer-activity"><div className="customer-panel-head"><h2 id="purchase-activity">Purchase activity</h2><Link to="/account/orders">All orders →</Link></div><div className="customer-activity-scroll" tabIndex={0} aria-labelledby="purchase-activity"><OrderHistory current/>{openReservations.map(r=><Link className="customer-record" key={r.listing_id} to={'/animals/'+r.listing_id}><strong>{r.title}</strong><span>Reserved</span></Link>)}</div></section></div><aside className="customer-overview-aside"><section className="customer-panel customer-shortcuts"><h2>Quick access</h2>{[['saved','Saved items','/saved'],['messages','Messages','/account/messages'],['bag','Basket','/account/cart'],['support','Help & support','/account/support']].map(([icon,label,to])=><Link key={to} to={to}><AccountIcon name={icon}/><span>{label}</span><span aria-hidden="true">→</span></Link>)}</section><section className="customer-discover"><span className="customer-kicker">DISCOVER LOVING HEARTS PET</span><h2>Find your next companion.</h2><p>Explore animals and essentials for every stage of life.</p><Link to="/animals">Visit marketplace →</Link></section></aside></div></div>;
}

type SavedItem = {
  type: string;
  listing_id: string | null;
  listing_title: string | null;
  product_slug: string | null;
  product_name: string | null;
  photo: string | null;
  hasPhoto: boolean;
  available: boolean;
  orderId: string | null;
  animal: { name: string | null; species: string | null; breed: string | null; sex: string | null; color: string | null; dateOfBirth: string | null; city: string | null; countryCode: string | null; purpose: string | null; price: string | null; adoptionFee: string | null; currency: string | null; summary: string | null } | null;
  product: { name: string | null; brand: string | null; category: string | null; price: string | null; currency: string | null; description: string | null } | null;
};

function savedFacts(parts: Array<string | null | undefined>) {
  return parts.filter((part): part is string => Boolean(part && part.trim()));
}

function purchasePath(item: SavedItem) {
  if (item.type === 'animal' && item.listing_id) {
    if (item.available) return `/animals/${item.listing_id}?checkout=1`;
    if (item.orderId) return `/account/orders/${item.orderId}`;
  }
  if (item.product_slug && item.available) return `/shop/${item.product_slug}`;
  return null;
}

function SavedAnimalPhoto({ id, alt }: { id: string; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    fetch((import.meta.env.VITE_API_URL || '/api/v1') + '/me/saved/' + encodeURIComponent(id) + '/photo', { headers: { authorization: 'Bearer ' + getAccessToken() }, credentials: 'include', signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error('missing'); return response.blob(); })
      .then((blob) => { if (controller.signal.aborted) return; objectUrl = URL.createObjectURL(blob); setSrc(objectUrl); })
      .catch(() => { if (!controller.signal.aborted) setMissing(true); });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [id]);
  if (src) return <img src={src} alt={alt} />;
  return <div className="saved-photo-empty"><small>{missing ? 'Photograph not available' : ''}</small></div>;
}

export function SavedPage() {
  const { account } = useSession();
  const saved = useQuery({
    queryKey: ['saved',account?.id],
    enabled: Boolean(account),
    queryFn: () => api<SavedItem[]>('/me/saved'),
  });
  if (!account) return <p><Link to="/login">Sign in</Link> to see saved animals and supplies.</p>;
  if (saved.isLoading) return <SectionLoader label="Opening saved items" />;
  if (saved.isError) return <p role="alert">Saved items could not be loaded. <button type="button" onClick={() => saved.refetch()}>Try again</button></p>;
  return (
    <>
      <div className="customer-heading"><span className="customer-kicker">SHOPPING</span><h1>Saved items</h1></div>
      {saved.data?.length === 0 ? <p className="empty">Nothing is saved yet.</p> : null}
      <div className="saved-list">
        {(saved.data || []).map((item) => {
          if (item.type === 'animal' && item.listing_id && item.animal) {
            const animal = item.animal;
            const sex = animal.sex === 'female' ? 'Female' : animal.sex === 'male' ? 'Male' : null;
            const place = savedFacts([animal.city, animal.countryCode]).join(', ');
            const price = animal.purpose === 'sale' ? animal.price : animal.adoptionFee;
            const detail = (
              <>
                  <div className="saved-photo">{item.hasPhoto ? <SavedAnimalPhoto id={item.listing_id} alt={animal.name || item.listing_title || 'Saved animal'} /> : <div className="saved-photo-empty"><small>Photograph not available</small></div>}</div>
                  <div className="saved-body">
                    <h2>{animal.name || item.listing_title}</h2>
                    <p>{savedFacts([animal.breed, animal.species]).join(' · ')}</p>
                    <p>{savedFacts([animal.color, sex, ageLabel(animal.dateOfBirth)]).join(' · ')}</p>
                    {place ? <p>{place}</p> : null}
                    {animal.summary ? <p className="saved-summary">{animal.summary}</p> : null}
                    <p className="saved-price">{animal.purpose === 'sale' ? (price ? <Price amount={price} currency={animal.currency || 'USD'} /> : 'No asking price') : price ? <Price amount={price} currency={animal.currency || 'USD'} /> : animal.purpose === 'rehome' ? 'Rehome' : 'Adoption'}</p>
                    {purchasePath(item) ? <span className="saved-buy">{item.available ? 'Purchase' : 'Continue purchase'}</span> : <p>No longer listed</p>}
                  </div>
              </>
            );
            const path = purchasePath(item);
            return (
              <article className="saved-card" key={`a-${item.listing_id}`}>
                {path ? <Link className="saved-card-link" to={path}>{detail}</Link> : <div className="saved-card-link">{detail}</div>}
                <span className="saved-heart"><SaveControl type="animal" id={item.listing_id} /></span>
              </article>
            );
          }
          if (!item.product_slug || !item.product) return null;
          const product = item.product;
          const supply = (
            <>
                <div className="saved-photo">{item.photo ? <img src={item.photo} alt={product.name || item.product_name || 'Saved supply'} /> : <div className="saved-photo-empty"><small>Photograph not available</small></div>}</div>
                <div className="saved-body">
                  {product.category ? <p className="saved-kicker">{product.category}</p> : null}
                  <h2>{product.name || item.product_name}</h2>
                  {product.brand ? <p>{product.brand}</p> : null}
                  {product.description ? <p className="saved-summary">{product.description}</p> : null}
                  <p className="saved-price">{product.price ? <Price amount={product.price} currency={product.currency || 'USD'} /> : null}</p>
                  {item.available ? <span className="saved-buy">Purchase</span> : <p>No longer listed</p>}
                </div>
            </>
          );
          return (
            <article className="saved-card saved-supply" key={`p-${item.product_slug}`}>
              {item.available ? <Link className="saved-card-link" to={`/shop/${item.product_slug}`}>{supply}</Link> : <div className="saved-card-link">{supply}</div>}
              <span className="saved-heart"><SaveControl type="product" id={item.product_slug} /></span>
            </article>
          );
        })}
      </div>
    </>
  );
}

type CareRegistration = {
  name: string; speciesSlug: string; breedName: string; sex: string; reproductiveStatus: string; dateOfBirth: string; color: string;
  microchip: string; weightKilograms: string; dietaryNotes: string; specialCare: string; emergencyContact: string; confirmed: boolean;
};

export function RegisterAnimalPage() {
  const navigate = useNavigate();const client=useQueryClient();const {id}=useParams();const {account}=useSession();
  const records=useQuery({queryKey:['my-animals',account?.id],enabled:!!id&&!!account,queryFn:()=>api<CareAnimal[]>('/me/animals')});
  const [initialised,setInitialised]=useState(false);const [photoFile,setPhotoFile]=useState<File|null>(null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [form, setForm] = useState<CareRegistration>({ name: '', speciesSlug: '', breedName: '', sex: 'unknown', reproductiveStatus: 'unknown', dateOfBirth: '', color: '', microchip: '', weightKilograms: '', dietaryNotes: '', specialCare: '', emergencyContact: '', confirmed: false });
  useEffect(()=>{if(!id||initialised||!records.data)return;const a=records.data.find(a=>a.id===id);if(!a)return;setForm({name:a.name,speciesSlug:a.species_slug||'',breedName:a.breed||'',sex:a.sex||'unknown',reproductiveStatus:a.reproductive_status||'unknown',dateOfBirth:String(a.date_of_birth||'').slice(0,10),color:a.color||'',microchip:a.microchip||'',weightKilograms:a.weight_grams?String(Number(a.weight_grams)/1000):'',dietaryNotes:a.dietary_notes||'',specialCare:a.special_care||'',emergencyContact:a.emergency_contact||'',confirmed:true});setInitialised(true)},[id,records.data,initialised]);
  const species = useQuery({ queryKey: ['species-all'], queryFn: () => api<{ slug: string; common_name: string }[]>('/taxonomy/species') });
  const detail = useQuery({ queryKey: ['species-detail', form.speciesSlug], enabled: Boolean(form.speciesSlug), queryFn: () => api<{ common_name: string; breeds: { slug: string; name: string }[] }>(`/taxonomy/species/${form.speciesSlug}`) });
  const save = useMutation({
    mutationFn: (body: CareRegistration) => api<{id:string}>('/me/animals'+(id?'/'+id:''), { method: id?'PUT':'POST', body: JSON.stringify(body) }),
    onSuccess: async (record) => {let failed=false;if(photoFile){const body=new FormData();body.append('file',photoFile);try{await api('/me/animals/'+record.id+'/photo',{method:'POST',body})}catch{failed=true}}await client.invalidateQueries({queryKey:['dashboard']});await client.invalidateQueries({queryKey:['my-animals']});navigate('/account/animals/'+record.id,{state:failed?{photoUploadFailed:true}:undefined});},
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : 'The care record was not saved.'),
  });
  const set = (key: keyof CareRegistration, value: string | boolean) => { setForm((current) => ({ ...current, [key]: value })); setError(''); };
  const speciesName = species.data?.find((item) => item.slug === form.speciesSlug)?.common_name || '';
  const breedName = form.breedName.trim();
  const next = () => {
    if (!form.name.trim() || form.name.trim().length < 2) return setError('Enter the name you use for this animal.');
    if (!form.speciesSlug) return setError('Choose a species.');
    setError('');
    setStep(1);
  };
  const review = [
    ['Name', form.name.trim()],
    ['Species', speciesName],
    ['Breed', breedName],
    ['Sex', form.sex === 'female' ? 'Female' : form.sex === 'male' ? 'Male' : 'Unknown'],
    ['Reproductive status', form.reproductiveStatus === 'neutered' ? 'Neutered or spayed' : form.reproductiveStatus === 'entire' ? 'Entire' : 'Not recorded'],
    ['Date of birth', form.dateOfBirth],
    ['Colour and markings', form.color.trim()],
    ['Microchip', form.microchip.trim()],
    ['Weight', form.weightKilograms.trim() ? `${form.weightKilograms.trim()} kg` : ''],
    ['Diet', form.dietaryNotes.trim()],
    ['Care notes', form.specialCare.trim()],
    ['Emergency contact', form.emergencyContact.trim()],
  ].filter(([, value]) => value);
  if(id&&records.isLoading)return <SectionLoader label="Opening profile"/>;
  if(id&&!initialised)return <p role="alert">This animal record is unavailable. <Link to="/account/animals">Return to my animals</Link></p>;
  return (
    <form className="care-register pet-register" onSubmit={(event) => { event.preventDefault(); if (step < 2) return; if (!form.confirmed) return setError('Confirm that you keep this animal and these details are what you know.'); save.mutate(form); }}>
      <div className="customer-heading"><span className="customer-kicker">CARE RECORD</span><h1>{id?'Edit animal profile':'Register your animal'}</h1><p>This is the animal’s care record on Loving Hearts Pet. It is not a government registration, a veterinary certificate, or proof of ownership.</p></div>
      <ol className="care-register-steps" aria-label="Registration steps">{['Identity', 'Care', 'Review'].map((label, index) => <li key={label} className={index === step ? 'is-current' : index < step ? 'is-done' : ''}><span>{index + 1}</span>{label}</li>)}</ol>
      {step === 0 && <>
        <label className="field"><span>Name</span><input value={form.name} onChange={(event) => set('name', event.target.value)} maxLength={120} required autoComplete="off" /><small>The name you use for this animal.</small></label>
        <label className="field"><span>Species</span><Select searchable required loading={species.isLoading} placeholder="Choose a species" value={form.speciesSlug} options={(species.data || []).map((item) => ({ value: item.slug, label: item.common_name }))} onChange={(event) => set('speciesSlug', event.target.value)} /></label>
        <label className="field"><span>Breed</span><input list="care-breeds" value={form.breedName} maxLength={120} disabled={!form.speciesSlug} placeholder={form.speciesSlug ? 'Type the breed or variety' : 'Choose a species first'} autoComplete="off" onChange={(event) => set('breedName', event.target.value)} /><datalist id="care-breeds">{(detail.data?.breeds || []).map((item) => <option key={item.slug} value={item.name} />)}</datalist><small>{form.speciesSlug && detail.data && !detail.data.breeds.length ? 'This species has no breed list. Type the variety you know, or leave it blank.' : 'Type the breed you know. Suggestions appear when this species has them.'}</small></label>
        <label className="field"><span>Sex</span><Select value={form.sex} options={[{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'unknown', label: 'Unknown' }]} onChange={(event) => set('sex', event.target.value)} /></label>
        <label className="field"><span>Reproductive status</span><Select value={form.reproductiveStatus} options={[{ value: 'neutered', label: 'Neutered or spayed' }, { value: 'entire', label: 'Entire' }, { value: 'unknown', label: 'Not recorded' }]} onChange={(event) => set('reproductiveStatus', event.target.value)} /><small>Record this only if you know it. Loving Hearts Pet does not verify it with a veterinarian.</small></label>
        <label className="field"><span>Date of birth</span><input type="date" value={form.dateOfBirth} max={new Date().toISOString().slice(0, 10)} onChange={(event) => set('dateOfBirth', event.target.value)} /><small>Leave this blank if you do not know the date.</small></label>
        <label className="field"><span>Colour and markings</span><input value={form.color} maxLength={80} onChange={(event) => set('color', event.target.value)} /></label>
      </>}
      {step === 1 && <>
        <div className="field"><span>Profile photograph (optional)</span><AnimalPhotoPicker file={photoFile} onChange={setPhotoFile} disabled={save.isPending}/></div>
        <label className="field"><span>Microchip number</span><input value={form.microchip} maxLength={20} autoComplete="off" onChange={(event) => set('microchip', event.target.value)} /><small>Only a number already implanted. Leave this blank if there is no microchip.</small></label>
        <label className="field"><span>Weight (kg)</span><input inputMode="decimal" value={form.weightKilograms} onChange={(event) => set('weightKilograms', event.target.value)} /><small>A weight you have taken. Leave this blank if you have not weighed the animal.</small></label>
        <label className="field"><span>Diet</span><textarea value={form.dietaryNotes} maxLength={1000} rows={3} onChange={(event) => set('dietaryNotes', event.target.value)} /><small>What the animal eats, including food it must avoid.</small></label>
        <label className="field"><span>Care notes</span><textarea value={form.specialCare} maxLength={1000} rows={4} onChange={(event) => set('specialCare', event.target.value)} /><small>Conditions, medication, or handling you want remembered. This is your note, not a veterinary record.</small></label>
        <label className="field"><span>Emergency contact</span><input value={form.emergencyContact} maxLength={255} onChange={(event) => set('emergencyContact', event.target.value)} /><small>Someone else who can speak for the animal if you cannot be reached.</small></label>
      </>}
      {step === 2 && <>
        <div className="care-review">{review.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
        <label className="care-register-confirm"><input type="checkbox" checked={form.confirmed} onChange={(event) => set('confirmed', event.target.checked)} />I keep this animal, and these details are what I know.</label>
      </>}
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className="care-register-actions">{step > 0 && <button type="button" className="btn ghost" onClick={() => { setError(''); setStep(step - 1); }}>Back</button>}{step < 2 ? <button type="button" className="btn" onClick={step === 0 ? next : () => { setError(''); setStep(2); }}>Continue</button> : <Button type="submit" pending={save.isPending} disabled={!form.confirmed}>{id?'Save changes':'Save care record'}</Button>}</div>
    </form>
  );
}

export function CartPage() {
 const {account}=useSession();const navigate=useNavigate();const client=useQueryClient();

 type Cart={currency:string;subtotal:string;tax:string;taxConfigured?:boolean;taxQuote?:{ratePercent:number}|null;serviceFee:string;serviceFeeBps:number;regionalFee:string;regionalFeeBps:number;shipping:string|null;weightGrams?:string|null;distanceKm?:number|null;amountDue:string|null;items:{id:number;sku:string;name:string;variant:string;slug:string;quantity:number;price:string;currency:string;photo?:string;includedInKit?:boolean}[]};
 type Method={code:string;name:string;kind:string;availability:string;assets:{code:string;name:string;networks:string[]}[]};
 const {book,address}=useSavedDeliveryAddress(account?.id);
 const [assetCode,setAssetCode]=useState('');const [network,setNetwork]=useState('');const [error,setError]=useState('');
 useEffect(()=>{setError('')},[account?.id,address?.id]);
 const destination=address?.countryCode||account?.countryCode||'US';
 const cart=useQuery({queryKey:['cart',account?.id,destination,address?.id,address?.city,address?.region,address?.postalCode],enabled:!!account&&book.isSuccess,queryFn:()=>api<Cart>('/cart?country='+encodeURIComponent(destination)+(address?'&addressId='+encodeURIComponent(address.id):'')),placeholderData:previous=>previous,refetchInterval:30000,retry:2});
 const methods=useQuery({queryKey:['basket-methods',destination,cart.data?.currency],enabled:!!account&&!!cart.data?.currency,queryFn:()=>api<Method[]>('/payments/methods?country='+destination+'&currency='+cart.data?.currency+'&category=product')});
 const method=methods.data?.find(m=>m.kind==='crypto'&&m.availability==='available'&&m.assets.length);
 const asset=method?.assets.find(a=>a.code===assetCode)||method?.assets[0];const selectedNetwork=asset?.networks.includes(network)?network:asset?.networks[0];
 const edit=useMutation({mutationFn:({id,quantity}:{id:number;quantity:number})=>api('/cart/items/'+id,{method:'PATCH',body:JSON.stringify({quantity})}),onSuccess:async()=>{await client.invalidateQueries({queryKey:['cart',account?.id]})},onError:e=>setError(e.message)});
 const checkout=useMutation({mutationFn:()=>api<{payment:{id:string}}>('/checkout',{method:'POST',body:JSON.stringify({methodCode:method?.code,assetCode:asset?.code,networkCode:selectedNetwork,addressId:address?.id,expectedTotal:cart.data?.amountDue})}),onSuccess:o=>{client.invalidateQueries({queryKey:['cart',account?.id]});navigate('/payments/'+o.payment.id)},onError:e=>{setError(e.message);cart.refetch()}});
 if(!account)return <p><Link to="/login">Sign in</Link> to view your basket.</p>;
 if(book.isLoading||cart.isLoading)return <SectionLoader label="Opening basket"/>;
 if(!cart.data)return <p role="alert">Your basket could not be loaded. <button onClick={()=>cart.refetch()}>Try again</button></p>;
 const data=cart.data;const busy=edit.isPending||checkout.isPending;const count=data.items.reduce((n,i)=>n+Number(i.quantity),0);
 const canPay=!!address&&!!method&&!!asset&&!!selectedNetwork&&data.amountDue!=null&&!cart.isFetching&&!cart.isPlaceholderData&&!cart.isError&&!methods.isError&&!busy;

 return <article className="order-workspace basket-workspace">
 <header className="basket-head"><div><h1>Your basket</h1><p>{count} {count===1?'item':'items'}</p></div><Link className="order-back" to="/shop">Continue shopping →</Link></header>
 <Reservations/>
 {data.items.length===0?<section className="order-surface basket-empty"><AccountIcon name="bag"/><h2>Your basket is empty</h2><p>Find everyday care supplies for your animals.</p><Link className="btn" to="/shop">Explore supplies</Link></section>:<div className="order-workspace-grid basket-grid">
 <div className="order-main-column"><section className="order-surface"><div className="order-section-head"><h2>Shopping basket</h2><span className="order-meta">{count} items</span></div>
 {data.items.map(item=><div className="basket-item" key={item.id}><Link className="basket-photo" to={'/shop/'+item.slug}>{item.photo?<img src={item.photo} alt={item.name} loading="lazy"/>:<AccountIcon name="bag"/>}</Link><div className="basket-item-info"><Link to={'/shop/'+item.slug}>{item.name}</Link><small>{item.variant!=='Standard'?item.variant:'Care supplies'}</small><button className="basket-remove" type="button" disabled={busy} onClick={()=>{setError('');edit.mutate({id:item.id,quantity:0})}}>Remove</button></div><div className="basket-controls"><div className="basket-stepper"><button type="button" aria-label="Decrease quantity" disabled={busy||item.quantity<=1} onClick={()=>edit.mutate({id:item.id,quantity:Number(item.quantity)-1})}>−</button><span aria-live="polite">{item.quantity}</span><button type="button" aria-label="Increase quantity" disabled={busy||item.quantity>=20} onClick={()=>edit.mutate({id:item.id,quantity:Number(item.quantity)+1})}>+</button></div>{item.includedInKit?<small>Included in kit</small>:<Price amount={String(BigInt(item.price)*BigInt(item.quantity))} currency={item.currency}/>}</div></div>)}
 </section><section className="order-surface" id="basket-delivery-address"><SavedDeliveryAddress accountId={account.id} country={destination} recipient={account.displayName||''} disabled={busy}/></section>
 <section className="order-surface"><div className="order-section-head"><h2>Payment method</h2></div>{method?<><label className="field"><span>Cryptocurrency</span><Select value={asset?.code||''} disabled={busy} options={method.assets.map(a=>({value:a.code,label:a.name+' · '+a.code}))} onChange={e=>{setAssetCode(e.target.value);setNetwork('')}}/></label>{asset&&<label className="field"><span>Network</span><Select value={selectedNetwork||''} disabled={busy} options={asset.networks.map(n=>({value:n,label:n}))} onChange={e=>setNetwork(e.target.value)}/></label>}</>:<p className="order-meta">{methods.isLoading?'Checking available methods…':'No payment method is currently available for this order.'}</p>}</section></div>
 <aside className="order-side-column basket-summary"><section className="order-surface order-summary-panel"><h2>Order summary</h2><div className="order-totals"><div><span>Items</span><Price amount={data.subtotal} currency={data.currency}/></div><div><span>Delivery</span>{data.shipping==null?<small>Unavailable</small>:<Price amount={data.shipping} currency={data.currency}/>}</div><div><span>Tax</span><Price amount={String(BigInt(data.tax||'0')+BigInt(data.regionalFee||'0'))} currency={data.currency}/></div><div><span>Service fee</span><Price amount={data.serviceFee} currency={data.currency}/></div><div className="order-grand-total"><strong>{address?"Total":"Estimated total"}</strong>{data.amountDue==null?<small>Unavailable</small>:<Price amount={data.amountDue} currency={data.currency}/>}</div></div><p className="order-meta">{cart.isFetching?'Updating your total…':!address?'Delivery estimate for your selected country.':data.amountDue==null?'Delivery is not available for this destination.':'Delivery, tax and service fee included.'}</p>{error&&<p className="order-feedback is-error" role="alert">{error}</p>}{!address?<Button type="button" onClick={()=>document.querySelector<HTMLButtonElement>("#basket-delivery-address [data-add-address]")?.click()} disabled={busy}>Add delivery address →</Button>:<Button type="button" pending={checkout.isPending} disabled={!canPay} onClick={()=>{if(canPay){setError('');checkout.mutate()}}}>Continue to payment →</Button>}<Link className="basket-help" to="/account/support">Need help with your order?</Link></section></aside></div>}

 </article>;
}

// Preserve decimal strings exactly; remove only insignificant trailing zeros.
function paymentDecimal(value:string){return /^\d+\.\d+$/.test(value)?value.replace(/0+$/,'').replace(/\.$/,''):value;}
type PaymentView={donation?:string;id:string;orderId:string;status:string;amount:string;currency:string;sandbox:boolean;automaticVerification?:boolean;submission?:{id:string;status:string}|null;expiresAt:string|null;receipt?:{subtotal:string;shipping:string;tax:string;serviceFee:string;regionalFee:string;regionalFeeBps:number;total:string}|null;quote:{crypto_amount:string;asset_code:string;network_code:string;pay_address:string;qrCode?:string;rate:string;expires_at:string;status:string}|null};
const paymentTerminal=['confirmed','expired','failed','refunded','partially_refunded','overpaid'];
export function PaymentStatusPage() {
 const {id=''}=useParams();const {account,ready}=useSession();const location=useLocation();
 const [copied,setCopied]=useState('');const [copyError,setCopyError]=useState('');const [now,setNow]=useState(Date.now());
 const payment=useQuery({queryKey:['payment',account?.id,id],enabled:!!account,queryFn:()=>api<PaymentView>('/payments/'+id),refetchInterval:q=>paymentTerminal.includes(q.state.data?.status||'')?false:5000});
 useEffect(()=>{const t=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(t)},[]);
 useEffect(()=>{if(!copied)return;const t=window.setTimeout(()=>setCopied(''),2000);return()=>window.clearTimeout(t)},[copied]);
 useEffect(()=>{setCopied('');setCopyError('')},[id]);
 async function copy(value:string,key:string){try{await navigator.clipboard.writeText(value);setCopied(key);setCopyError('')}catch{setCopyError('Unable to copy. Select the text to copy it manually.');}}
 if(!ready)return <SectionLoader label="Opening payment"/>;
 if(!account)return <Navigate to={'/login?returnTo='+encodeURIComponent(location.pathname)} replace/>;
 const data=payment.data;const quote=data?.quote;const status=data?.status||'';
 const confirmed=status==='confirmed';const pending=['pending','requires_payment'].includes(status);
 const expiry=quote?.expires_at||data?.expiresAt;
 const expiryMs=expiry?new Date(expiry).getTime():NaN;
 const seconds=Number.isFinite(expiryMs)?Math.max(0,Math.ceil((expiryMs-now)/1000)):null;
 const elapsed=seconds===0;const actionable=pending&&!elapsed&&!!quote&&quote.status==='open';
 const title:Record<string,string>={confirmed:data?.sandbox?'Payment recorded':'Payment received',underpaid:'Payment is short',overpaid:'Payment needs review',expired:'Payment window ended',failed:'Payment failed',pending:'Awaiting payment',requires_payment:'Awaiting payment',detected:'Transaction detected',confirming:'Confirming transaction',review:'Payment under review',information_required:'Additional information required',refund_pending:'Refund pending',refunded:'Payment refunded',partially_refunded:'Payment partially refunded'};
 const assetNames:Record<string,string>={BTC:'Bitcoin',ETH:'Ether',USDT:'Tether',USDC:'USD Coin',SOL:'Solana',BNB:'BNB'};
 const networks:Record<string,string>={bitcoin:'Bitcoin',ethereum:'Ethereum',solana:'Solana',bnb:'BNB Smart Chain'};
 const amount=quote?paymentDecimal(quote.crypto_amount):'';
 const reference=data?.orderId||id;
 return <div className="standalone-checkout checkout-refined payment-refined">
  <header><PetlovLogo/><span className="checkout-header-label">Secure checkout</span></header>
  <main>
   {!data?(payment.isLoading?<div className="payment-loading"><div className="shop-skeleton detail"/><div className="shop-skeleton detail"/></div>:<section className="payment-unavailable"><h1>Payment unavailable</h1><p>{payment.error instanceof Error?payment.error.message:'That payment could not be found.'}</p><Button type="button" onClick={()=>payment.refetch()} pending={payment.isFetching}>Try again</Button><Link to="/account/orders">View your orders</Link></section>):<div className="payment-refined-grid">
    <section className="payment-main">
     <nav className="checkout-trail" aria-label="Payment progress"><span>Checkout</span><span>/</span><strong aria-current="step">{confirmed?'Confirmation':'Payment'}</strong></nav>
     {data.donation && <Link to="/donate">Donation for {data.donation}</Link>}
     <h1>{title[status]||'Payment status'}</h1>
     <div className={'payment-live-state '+(confirmed?'complete':pending&&!elapsed?'waiting':'review')}><span className="payment-state-dot"/><span>{confirmed?(data.sandbox?'Transaction recorded':'Confirmed by the payment provider'):pending&&!elapsed?'Waiting for payment confirmation':elapsed&&pending?'Quote has ended; checking final status':title[status]||'Review payment status'}</span></div>
     {data.sandbox&&<p className="payment-test-warning"><strong>Live settlement unavailable.</strong> Do not send funds to the reference below.</p>}
     {actionable&&quote?<><div className="payment-send-amount"><span>{data.sandbox?'Quoted amount':'Send exactly'}</span><div className="payment-value-row"><strong>{amount} {quote.asset_code}</strong><button className="payment-copy" type="button" onClick={()=>copy(amount,'amount')}>{copied==='amount'?'Copied':'Copy amount'}</button></div><small>{assetNames[quote.asset_code]||quote.asset_code} · {networks[quote.network_code]||quote.network_code} network</small></div>
      <div className="payment-transfer"><div className="payment-qr-wrap">{quote.qrCode?<img className="qr" src={quote.qrCode} alt={data.sandbox?'Payment reference QR code':'Payment QR code'}/>:null}</div><div className="payment-transfer-copy"><h2>{data.sandbox?'Payment reference':'Send payment'}</h2><p>{data.sandbox?'This QR identifies your transaction. It is not a receiving wallet address.':'Scan the code or copy the address. Send the exact amount on the network shown.'}</p></div></div>
      <div className="payment-address-panel"><span>{data.sandbox?'Transaction reference':'Receiving address'}</span><code tabIndex={0}>{quote.pay_address}</code><button type="button" className="payment-copy" onClick={()=>copy(quote.pay_address,'address')}>{copied==='address'?'Copied':data.sandbox?'Copy reference':'Copy address'}</button></div>
      <p className="payment-network-warning">{data.sandbox?'Transfers are not accepted at this reference.':'Use only the network shown. A transfer on another network cannot be applied to this order.'}</p>
      {!data.sandbox && data.automaticVerification===false ? <form className="form" onSubmit={(event)=>{event.preventDefault(); const body=new FormData(event.currentTarget); api('/payments/'+id+'/evidence',{method:'POST',body}).then(()=>payment.refetch())}}><h2>Confirm your payment</h2><p>Provide your transaction reference and payment receipt so we can confirm your payment.</p><label className="field"><span>Transaction reference</span><input name="txHash" required minLength={8} maxLength={128}/></label><label className="field"><span>Payment receipt</span><input name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required/></label><label className="field"><span>Supporting information</span><textarea name="note" maxLength={1000}/></label><Button type="submit">Submit payment confirmation</Button>{data.submission?<p>Payment under review. Your payment information has been received. We'll update your order once the transaction is confirmed.</p>:null}</form>:null}
     </>:data.donation?<div className="payment-result">
       <h2>{confirmed?'Thank you for supporting '+data.donation:'Donation for '+data.donation}</h2>
       <p>{confirmed?(data.sandbox?'Test donation recorded. No funds were transferred.':'Your donation has been confirmed.'):elapsed?'This quote has ended. Check the payment status before donating again.':'Contact support before sending any additional funds.'}</p>
       <Link className="btn" to="/donate">View donations →</Link>
     </div>:confirmed?<div className="payment-result"><h2>{data.sandbox?'Transaction complete':'Thank you for your purchase.'}</h2><p>{data.sandbox?'The transaction has been recorded. No funds have been transferred.':'Your payment has been confirmed. Follow your order for the next steps.'}</p><Link className="btn" to={'/account/orders/'+data.orderId}>View your order →</Link></div>:<div className="payment-result"><p>{status==='underpaid'?'The amount received is below the quoted amount. Check your transaction and contact support before sending any additional funds.':status==='overpaid'?'The received amount requires review. Contact support before making another payment.':elapsed||status==='expired'?'Do not use the expired payment details. Check your order before starting another payment.':pending?'Payment details are not available yet.':'Check your order or contact support for the next steps.'}</p><Link className="btn" to="/account/orders">View your orders →</Link></div>}
     {copyError&&<p className="checkout-alert" role="alert">{copyError}</p>}<span className="payment-copy-feedback" role="status">{copied?'Copied to clipboard':''}</span>
     {payment.isError&&<p className="checkout-alert" role="alert">Payment status could not be refreshed. Verify the status before proceeding.</p>}
     <div className="payment-update-line"><span>{paymentTerminal.includes(status)?'Payment status updated':'Status refreshes automatically'}</span><button type="button" disabled={payment.isFetching} onClick={()=>payment.refetch()}>{payment.isFetching?'Checking…':'Refresh status'}</button></div>
    </section>
    <aside className="payment-summary">
     <div className="payment-summary-heading"><h2>Transaction details</h2>{pending&&seconds!==null&&<span className={'payment-expiry '+(seconds<=120?'ending':'')}><small>{elapsed?'Quote ended':'Quote expires in'}</small><time>{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</time></span>}</div>
     <div className="payment-amount-panel"><span>{confirmed?(data.sandbox?'Recorded amount':'Amount paid'):'Amount due'}</span><strong><Price amount={data.amount} currency={data.currency}/></strong></div>
     <dl className="payment-facts">{data.donation?<div><dt>Donation for</dt><dd>{data.donation}</dd></div>:data.receipt?<><div><dt>Items</dt><dd><Price amount={data.receipt.subtotal} currency={data.currency}/></dd></div><div><dt>Delivery</dt><dd><Price amount={data.receipt.shipping} currency={data.currency}/></dd></div><div><dt>Service fee</dt><dd><Price amount={data.receipt.serviceFee} currency={data.currency}/></dd></div>{(data.receipt.tax!=='0'||data.receipt.regionalFeeBps)?<div><dt>Tax</dt><dd><Price amount={String(BigInt(data.receipt.tax||'0')+BigInt(data.receipt.regionalFee||'0'))} currency={data.currency}/></dd></div>:null}</>:null}<div><dt>Payment method</dt><dd>Cryptocurrency</dd></div>{quote&&<><div><dt>Asset</dt><dd>{assetNames[quote.asset_code]||quote.asset_code} ({quote.asset_code})</dd></div><div><dt>Network</dt><dd>{networks[quote.network_code]||quote.network_code}</dd></div></>}<div><dt>{data.donation?'Donation':'Order'} reference</dt><dd><code>{reference}</code><button className="payment-copy" type="button" onClick={()=>copy(reference,'order')}>{copied==='order'?'Copied':'Copy'}</button></dd></div></dl>
     <div className="payment-support"><h3>Need help with your payment?</h3>{!data.donation && <><p>You can message the seller before you pay. It is optional.</p>{data.orderId ? <SellerMessage contextType="order" contextId={data.orderId} note="Optional. You can finish payment without sending a message." /> : null}</>}<Link to="/account/support">Contact support <ArrowIcon /></Link>{data.donation?<Link to="/donate">My donations</Link>:<Link to="/account/orders">View your orders</Link>}</div>
    </aside>
   </div>}
  </main>
 </div>;
}

type ConversationRow = { reference?:string; id: string; subject: string; party: string; preview: string | null; lastAt: string | null; unread: number; contextType: string | null; contextId: string | null };
type ChatAttachment = {id:string;name:string;size:number|null;mime:string};
type ChatMessage = { attachments?:ChatAttachment[]; id: number; body: string; created_at: string; sender_name: string | null; mine: boolean };

function chatInitials(name:string){return name.trim().split(/\s+/).slice(0,2).map(word=>word[0]?.toUpperCase()).join('')||'P'}
function chatDay(value:string){const d=new Date(value),today=new Date(),yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);if(!Number.isFinite(d.getTime()))return 'Date unavailable';return d.toDateString()===today.toDateString()?'Today':d.toDateString()===yesterday.toDateString()?'Yesterday':d.toLocaleDateString(undefined,{month:'long',day:'numeric',year:'numeric'})}
function chatTime(value:string|null){if(!value)return '';const d=new Date(value);return Number.isFinite(d.getTime())?d.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}):''}
export function MessagesPage(){
 const {account}=useSession();const {id}=useParams();const client=useQueryClient();const live=useLiveMessages(account?.id);const navigate=useNavigate();
 const [drafts,setDrafts]=useState<Record<string,string>>({});const [search,setSearch]=useState('');const [unreadOnly,setUnreadOnly]=useState(false);const [error,setError]=useState('');const [detailsOpen,setDetailsOpen]=useState(false);const [copied,setCopied]=useState(false);
 const thread=useRef<HTMLDivElement>(null);const pinned=useRef(true);const previousId=useRef<string|undefined>(undefined);
 const draft=drafts[id||'']||'';
 const [files,setFiles]=useState<Record<string,File|null>>({});const file=id?files[id]||null:null;const picker=useRef<HTMLInputElement>(null);
 const [copiedMessage,setCopiedMessage]=useState<number|null>(null);const [preview,setPreview]=useState('');
 useEffect(()=>{if(!file||!file.type.startsWith('image/')){setPreview('');return}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file]);
 async function copyMessage(m:ChatMessage){try{await navigator.clipboard.writeText(m.body);setCopiedMessage(m.id)}catch{setError('Could not copy this message. Select the text to copy it.')}} 
 async function downloadAttachment(a:ChatAttachment){try{const r=await fetch((import.meta.env.VITE_API_URL||'/api/v1')+'/conversations/'+id+'/attachments/'+a.id,{headers:{authorization:'Bearer '+getAccessToken(),'x-petlov-client':'web'},credentials:'include'});if(!r.ok)throw new Error();const url=URL.createObjectURL(await r.blob());const link=document.createElement('a');link.href=url;link.download=a.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}catch{setError('Could not download this attachment. Try again.')}}
 useEffect(()=>{setDrafts({});setFiles({});setError('')},[account?.id]);
 const conversations=useQuery({queryKey:['conversations'],enabled:!!account,queryFn:()=>api<ConversationRow[]>('/conversations'),refetchInterval:8000});
 const messages=useQuery({queryKey:['messages',account?.id,id],enabled:!!account&&!!id,queryFn:()=>api<ChatMessage[]>(`/conversations/${id}/messages`),refetchInterval:8000});
 const send=useMutation({mutationFn:({conversation,body,file}:{conversation:string;body:string;file:File|null})=>{const form=new FormData();form.append('body',body);if(file)form.append('file',file);return api(`/conversations/${conversation}/messages`,{method:'POST',body:form})},onSuccess:async(_,variables)=>{setDrafts(old=>({...old,[variables.conversation]:''}));setFiles(old=>({...old,[variables.conversation]:null}));setError('');pinned.current=true;await client.invalidateQueries({queryKey:['messages',account?.id,variables.conversation]});await client.invalidateQueries({queryKey:['conversations']})},onError:reason=>setError(reason instanceof ApiError?reason.message:'The message was not sent. Try again.')});
 useEffect(()=>{setError('');setDetailsOpen(false);setCopied(false);pinned.current=true},[id]);
 useEffect(()=>{if(!id&&conversations.data?.length&&window.matchMedia('(min-width: 701px)').matches)navigate('/account/messages/'+conversations.data[0].id,{replace:true})},[id,conversations.data,navigate]);
 useEffect(()=>{if(!messages.data||!id)return;void client.invalidateQueries({queryKey:['conversations']});const el=thread.current;if(el&&(pinned.current||previousId.current!==id)){el.scrollTop=el.scrollHeight;previousId.current=id}},[messages.data,id,client,send.isPending]);
 if(!account)return <p><Link to="/login">Sign in</Link> to read messages.</p>;
 const all=conversations.data||[];const selected=all.find(c=>c.id===id);const visible=all.filter(c=>(!unreadOnly||c.unread>0||c.id===id)&&[c.subject,c.party,c.preview,c.reference,c.id].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
 const reference=(c:ConversationRow)=>c.reference||'PL-'+c.id.toUpperCase();
 const about=selected?.contextId?(selected.contextType==='listing'?'/animals/':selected.contextType==='product'?'/shop/':selected.contextType==='order'?'/account/orders/':'')+selected.contextId:null;
 const submit=()=>{if(id&&(draft.trim()||file)&&!send.isPending&&messages.isSuccess&&!messages.isError)send.mutate({conversation:id,body:draft.trim(),file})};
 return <section className={'seller-chat-page'+(id?' seller-open-thread':'')}><div className="seller-inbox-heading"><div><h1>Messages</h1><p>Conversations with sellers about your animals and orders.</p></div></div><div className={'seller-chat professional-chat'+(id?' has-thread':'')}>
 <aside className="seller-inbox"><div className="seller-inbox-tools"><div className="seller-inbox-title"><h2>Inbox</h2><small>{all.reduce((n,c)=>n+Number(c.unread||0),0)} unread</small></div><label className="seller-inbox-search"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg><input aria-label="Search conversations" placeholder="Search messages" value={search} onChange={e=>setSearch(e.target.value)}/></label><div className="seller-inbox-tabs"><button type="button" aria-pressed={!unreadOnly} onClick={()=>setUnreadOnly(false)}>All</button><button type="button" aria-pressed={unreadOnly} onClick={()=>setUnreadOnly(true)}>Unread</button></div></div>
 <div className="seller-chat-list">{conversations.isLoading?<Skeleton kind="line"/>:conversations.isError?<div className="seller-chat-empty"><p>Could not load conversations.</p><Button type="button" tone="ghost" onClick={()=>conversations.refetch()}>Try again</Button></div>:visible.length?visible.map(c=><Link key={c.id} to={'/account/messages/'+c.id} className={c.id===id?'is-active':''} aria-current={c.id===id?'page':undefined}><span className="seller-chat-avatar">{chatInitials(c.party)}</span><div className="seller-chat-list-info"><div><strong>{c.party}</strong><time>{c.lastAt?chatDay(c.lastAt)==='Today'?chatTime(c.lastAt):new Date(c.lastAt).toLocaleDateString(undefined,{month:'short',day:'numeric'}):''}</time></div><span className="seller-chat-subject">{c.subject}</span><small className="seller-chat-reference" title={reference(c)}>#{c.id.toUpperCase().slice(0,8)}</small><div><small>{c.preview||'No messages yet'}</small>{c.unread>0&&<span className="seller-unread-dot">{c.unread}</span>}</div></div></Link>):<p className="seller-chat-empty">{all.length?'No matching conversations.':'No conversations yet.'}</p>}</div></aside>
 <div className="seller-thread">{!id?<div className="seller-thread-empty"><span className="seller-compose-icon"><AccountIcon name="messages"/></span><h2>Select a conversation</h2><p>Your messages will appear here.</p></div>:<><header className="seller-thread-head"><Link className="seller-thread-back" to="/account/messages" aria-label="Back to inbox"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m14 6-6 6 6 6M8 12h12"/></svg></Link><span className="seller-chat-avatar">{chatInitials(selected?.party||'Seller')}</span><div><h2>{selected?.party||'Conversation'}</h2><p>{selected?.subject||'Messages'}</p><span className="seller-live-state"><i className={live?'connected':''}/>{live?'Live updates':'Checking for messages'}</span></div>{selected&&<button type="button" className="seller-thread-info-toggle" aria-label="Conversation details" aria-expanded={detailsOpen} onClick={()=>setDetailsOpen(v=>!v)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01" strokeLinecap="round"/></svg></button>}</header>
 {selected&&detailsOpen&&<div className="seller-thread-context"><div><span>{selected.contextType==='order'?'Order enquiry':selected.contextType==='listing'?'Animal enquiry':selected.contextType==='product'?'Product enquiry':'Conversation'}</span><strong title={reference(selected)}>#{selected.id.toUpperCase().slice(0,8)}</strong></div><div className="seller-context-actions">{about&&selected.contextType&&['listing','product','order'].includes(selected.contextType)&&<Link to={about}>View {selected.contextType==='listing'?'listing':selected.contextType} <ArrowIcon /></Link>}<button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(reference(selected));setCopied(true)}catch{setCopied(false)}}} title={reference(selected)}>{copied?'Copied':'Copy reference'}</button></div></div>}
 <div ref={thread} className="seller-bubbles" aria-label="Conversation messages" onScroll={()=>{const el=thread.current;if(el)pinned.current=el.scrollHeight-el.scrollTop-el.clientHeight<100}}>{messages.isLoading?<Skeleton kind="line"/>:messages.isError&&!messages.data?<div className="seller-chat-empty"><p>Could not open conversation.</p><Button type="button" tone="ghost" onClick={()=>messages.refetch()}>Retry</Button></div>:!(messages.data||[]).length?<p className="seller-chat-empty">Start the conversation.</p>:(messages.data||[]).map((m,i,list)=><div key={m.id} className={'seller-message-event'+(i>0&&list[i-1].mine===m.mine&&list[i-1].sender_name===m.sender_name&&chatDay(list[i-1].created_at)===chatDay(m.created_at)?' grouped':'')}>{(i===0||chatDay(m.created_at)!==chatDay(list[i-1].created_at))&&<div className="seller-message-date">{chatDay(m.created_at)}</div>}<article className={m.mine?'mine':''}>{!m.mine&&<span>{m.sender_name||selected?.party||'Seller'}</span>}{m.body&&<p>{m.body}</p>}{m.attachments?.map(a=><ChatAttachmentPreview key={id+':'+a.id} conversationId={id!} attachment={a} onDownload={()=>downloadAttachment(a)}/>)}<time>{chatTime(m.created_at)}{m.mine&&<span className="seller-sent-check" title="Saved on Loving Hearts Pet"> ✓</span>}</time>{m.body&&<button type="button" className="chat-copy" aria-label="Copy message" onClick={()=>copyMessage(m)}>{copiedMessage===m.id?'Copied':<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/></svg>}</button>}</article></div>)}{send.isPending&&send.variables?.conversation===id&&<div className="seller-message-event"><article className="mine seller-pending-message"><p>{send.variables.body||send.variables.file?.name}</p><time>Sending…</time></article></div>}</div>
 <form className="seller-reply-form" onSubmit={e=>{e.preventDefault();submit()}}>{error&&<p role="alert" className="care-editor-error">{error}</p>}{file&&<div className="chat-file-preview">{preview?<img src={preview} alt="Selected attachment"/>:<span className="chat-file-type">PDF</span>}<div><strong>{file.name}</strong><small>{Math.ceil(file.size/1024)} KB · Ready to send</small></div><button type="button" aria-label="Remove attachment" disabled={send.isPending} onClick={()=>id&&setFiles(old=>({...old,[id]:null}))}>×</button></div>}<div className="seller-reply-box"><input ref={picker} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" hidden onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(!f||!id)return;if(!['image/jpeg','image/png','image/webp','application/pdf'].includes(f.type)||!f.size||f.size>8*1024*1024){setError('Choose a PDF, JPEG, PNG or WebP up to 8 MB.');return}setFiles(old=>({...old,[id]:f}));setError('')}}/><button className="chat-attach-button" type="button" aria-label="Attach file" disabled={send.isPending||!messages.isSuccess} onClick={()=>picker.current?.click()}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="m8 13 7-7a3 3 0 0 1 4 4L9 20a5 5 0 0 1-7-7L13 2m-5 11a1.5 1.5 0 0 0 2 2l7-7"/></svg></button><textarea aria-label="Reply" value={draft} maxLength={4000} disabled={send.isPending||!messages.isSuccess||messages.isError} placeholder="Message…" rows={1} onChange={e=>{setDrafts(old=>({...old,[id]:e.target.value}));setError('')}} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&window.matchMedia('(min-width: 701px)').matches){e.preventDefault();submit()}}}/><Button type="submit" disabled={(!draft.trim()&&!file)||!messages.isSuccess||messages.isError} pending={send.isPending} aria-label="Send message"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m3 3 18 9-18 9 4-9-4-9Zm4 9h14"/></svg></Button></div><div className="seller-reply-hint"><span>Enter to send · Shift + Enter for a new line</span><small>{draft.length}/4000</small></div></form></>}</div></div></section>
}

export {SupportCentre as SupportPage} from "./SupportCentre";

export function SellPage() {
  const { account } = useSession();
  const client = useQueryClient();
  const [message, setMessage] = useState('');
  const [draftId, setDraftId] = useState('');
  const orgs = useQuery({ queryKey: ['orgs'], enabled: Boolean(account), queryFn: () => api<{ id: string; name: string; verification_status: string }[]>('/me/organizations') });
  const species = useQuery({ queryKey: ['species-all'], enabled: Boolean(account), queryFn: () => api<{ slug: string; common_name: string }[]>('/taxonomy/species') });
  const create = useMutation({
    mutationFn: async (data: FormData) => {
      await api<{ id: string }>('/organizations', { method: 'POST', body: JSON.stringify({ name: data.get('name'), kind: data.get('kind'), countryCode: data.get('country'), city: data.get('city'), capabilities: [data.get('capability')] }) });
    },
    onSuccess: async () => { setMessage('The business is saved. A listing stays private until an editor approves it.'); await client.invalidateQueries({ queryKey: ['orgs'] }); },
    onError: (reason) => setMessage(reason instanceof ApiError ? reason.message : 'The business was not submitted.'),
  });
  const listing = useMutation({
    mutationFn: (data: FormData) => api<{ id: string }>('/listings', {
      method: 'POST',
      body: JSON.stringify({
        organizationId: data.get('organizationId'),
        speciesSlug: data.get('species'),
        purpose: data.get('purpose'),
        name: data.get('animal'),
        title: data.get('title'),
        summary: data.get('summary'),
        sex: data.get('sex'),
        city: data.get('city'),
        price: data.get('price'),
        currency: data.get('currency') || 'USD',
        dateOfBirth: data.get('dob'),
        intendedUse: data.get('intendedUse'),
        quantity: data.get('quantity'),
        healthSummary: data.get('health'),
        conditionNotes: data.get('condition'),
      }),
    }),
    onSuccess: (created) => setDraftId(created.id),
    onError: (reason) => setMessage(reason instanceof ApiError ? reason.message : 'The listing was not created.'),
  });
  return (
    <>
      <h1 className="page-title">Sell or rehome with Loving Hearts Pet</h1>
      <p className="lede">Save the business, then describe one animal. An editor reviews the listing before it is public.</p>
      {!account ? <p><Link to="/register">Create an account</Link> to begin.</p> : (
        <form className="form" onSubmit={(event) => { event.preventDefault(); create.mutate(new FormData(event.currentTarget)); }}>
          <label className="field"><span>Business name</span><input name="name" required /></label>
          <label className="field"><span>Type</span>
            <Select name="kind" options={[{ value: 'breeder', label: 'Breeder' }, { value: 'seller', label: 'Seller' }, { value: 'shelter', label: 'Shelter' }, { value: 'merchant', label: 'Supply merchant' }, { value: 'veterinary', label: 'Veterinary practice' }, { value: 'grooming', label: 'Groomer' }, { value: 'training', label: 'Trainer' }, { value: 'boarding', label: 'Boarding' }, { value: 'transport', label: 'Transport' }]} />
          </label>
          <label className="field"><span>Offering</span>
            <Select name="capability" options={[{ value: 'animal_sales', label: 'Animal sales' }, { value: 'shelter', label: 'Adoption' }, { value: 'product_sales', label: 'Supplies' }, { value: 'veterinary', label: 'Veterinary care' }, { value: 'grooming', label: 'Grooming' }, { value: 'training', label: 'Training' }, { value: 'boarding', label: 'Boarding' }, { value: 'transport', label: 'Transport' }]} />
          </label>
          <label className="field"><span>City</span><input name="city" required /></label>
          <CountryField />
          {message ? <p>{message}</p> : null}
          <Button type="submit" pending={create.isPending}>Save business</Button>
        </form>
      )}
      <div className="rows">{(orgs.data || []).map((org) => <div className="row" key={org.id}><strong>{org.name}</strong><Status value={org.verification_status} /><span /></div>)}</div>
      <SellerVerificationForm orgs={orgs.data||[]}/>
      {orgs.data?.length ? (
        <form className="form" onSubmit={(event) => { event.preventDefault(); listing.mutate(new FormData(event.currentTarget)); }}>
          <h2 className="section-title">Prepare a listing</h2>
          <label className="field"><span>Business</span><Select name="organizationId" required options={orgs.data.map((org) => ({ value: org.id, label: org.name }))} /></label>
          <label className="field"><span>Species</span><Select name="species" required searchable loading={species.isLoading} options={(species.data || []).map((item) => ({ value: item.slug, label: item.common_name }))} /></label>
          <label className="field"><span>Purpose</span><Select name="purpose" options={[{ value: 'sale', label: 'Sale' }, { value: 'adoption', label: 'Adoption' }, { value: 'rehome', label: 'Rehoming' }]} /></label>
          <label className="field"><span>Offered for</span><Select name="intendedUse" options={[{ value: 'companion', label: 'Companion' }, { value: 'breeding', label: 'Breeding' }, { value: 'dairy', label: 'Dairy' }, { value: 'meat', label: 'Meat' }, { value: 'poultry', label: 'Poultry' }, { value: 'working', label: 'Working' }, { value: 'other', label: 'Other' }]} /></label>
          <label className="field"><span>Quantity</span><input name="quantity" inputMode="numeric" defaultValue="1" /></label>
          <label className="field"><span>Animal name</span><input name="animal" required /></label>
          <label className="field"><span>Listing title</span><input name="title" required /></label>
          <label className="field"><span>Summary</span><textarea name="summary" /></label>
          <label className="field"><span>Sex</span><Select name="sex" options={[{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'unknown', label: 'Unknown' }]} /></label>
          <label className="field"><span>City</span><input name="city" required /></label>
          <label className="field"><span>Asking price, if this is a sale</span><input name="price" inputMode="decimal" /></label>
          <label className="field"><span>Currency</span><input name="currency" defaultValue="USD" maxLength={3} /></label>
          <label className="field"><span>Date of birth</span><input name="dob" type="date" /></label>
          <label className="field"><span>Health, as you know it</span><textarea name="health" /></label>
          <label className="field"><span>Condition</span><textarea name="condition" /></label>
          <Button type="submit" pending={listing.isPending}>Save draft</Button>
        </form>
      ) : null}
      {draftId ? <MediaUploader listingId={draftId} /> : null}
      {account ? <SellerDesk /> : null}
    </>
  );
}

export function SellerDesk({mode='all',listingId}:{mode?:'all'|'listings'|'sales';listingId?:string}) {
 const confirmAction=useConfirmation();const {account}=useSession();const [saleFilter,setSaleFilter]=useState('all');
  const client = useQueryClient();
  const listings = useQuery({
    queryKey: ['my-listings'],
    queryFn: () => api<{ id: string; title: string; status: string; moderationNote: string | null; viewCount?: number; enquiryCount?: number; animal: { name: string } }[]>('/me/listings'),
  });
  const sales = useQuery({
    queryKey: ['my-sales',account?.id],
    refetchInterval:15000,refetchOnMount:'always',
    queryFn: () => api<{ id: string; title: string | null; paymentStatus: string; fulfilmentStatus: string; total: string; currency: string; supplyCount:number; animalDeliveryMode?:string; animalTrackingStatus?:string; hasAddress:number; estimatedStart:string|null; estimatedEnd:string|null; listingId?:string|null; sellerOrderId:number;createdAt:string;transferStatus?:string; sellerConfirmed?:number; buyerConfirmed?:number; outstandingSupplies?:number; collectionPlace?:string;collectionStatus?:string }[]>('/me/sales',{cache:'no-store'}),
  });
  const visibleSales=(sales.data||[]).filter(s=>!listingId||s.listingId===listingId);
 const terminal=(s:typeof visibleSales[number])=>['completed','cancelled','refund_pending','refunded'].includes(s.fulfilmentStatus)||['cancelled','refunded'].includes(s.paymentStatus);
 const shown=visibleSales.filter(s=>saleFilter==='all'||(saleFilter==='active'?!terminal(s):terminal(s)));
 const readable=(s:string)=>s.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
 const stageLabels:Record<string,string>={seller_confirmation_pending:'Awaiting your acceptance',pending_payment:'Awaiting payment',accepted:'Order accepted',preparing:'Preparing order',ready:'Ready for fulfilment',in_transit:'In transit',delivered:'Supplies delivered',completed:'Completed',refund_pending:'Refund under review',cancelled:'Cancelled',refunded:'Refunded'};
 function update(id:string,action:string,title:string){confirmAction({title:title+'?',description:action==='decline'?'The order will be referred for refund review. This does not immediately return funds.':'Confirm this update reflects the actual order progress.',confirmLabel:title,tone:action==='decline'?'danger':'neutral'},()=>fulfil.mutateAsync({id,action}))}

  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: string }) => api(`/listings/${id}/${action}`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['my-listings'] }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/listings/${id}`, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['my-listings'] }),
  });
  const [animalSale,setAnimalSale]=useState<string|null>(null);
  const animalDeliveryUpdate=useMutation({mutationFn:({id,body}:{id:string;body:Record<string,unknown>})=>api('/orders/'+id+'/animal-delivery',{method:'POST',body:JSON.stringify(body)}),onSuccess:()=>{setAnimalSale(null);client.invalidateQueries({queryKey:['my-sales']});client.invalidateQueries({queryKey:['order']})}});
  const [deliverySale,setDeliverySale]=useState<string|null>(null);
  const deliveryPlan=useMutation({mutationFn:({id,values}:{id:string;values:Record<string,string>})=>api('/orders/'+id+'/delivery-plan',{method:'PUT',body:JSON.stringify(values)}),onSuccess:()=>{setDeliverySale(null);client.invalidateQueries({queryKey:['my-sales']});client.invalidateQueries({queryKey:['order']})}});
  const fulfil = useMutation({
    mutationFn: ({ id, action }: { id: string; action: string }) => api(`/orders/${id}/fulfilment`, { method: 'POST', body: JSON.stringify({ action }) }),
    onSuccess: async () => {await Promise.all([client.invalidateQueries({queryKey:['my-sales']}),client.invalidateQueries({queryKey:['my-listings']})]);},
  });
  return (
    <section className={mode==='sales'?'seller-sales-workspace':'section'}>
      {mode!=='sales'&&<><h2 className="section-title">Your listings</h2>{listings.isError&&<p role="alert">{listings.error.message}</p>}{act.isError&&<p role="alert">{act.error.message}</p>}{remove.isError&&<p role="alert">{remove.error.message}</p>}
      {listings.isLoading ? <SectionLoader label="Opening listings" /> : null}
      {listings.data?.length === 0 ? <p className="empty">Draft listings stay private until they are approved and published.</p> : null}
      {(listings.data || []).map((listing) => (
        <article className="row" key={listing.id}>
          <strong>{listing.animal.name}</strong>
          <em>{listing.status}{listing.viewCount != null ? ` · ${listing.viewCount} views` : ''}{listing.moderationNote ? ` · ${listing.moderationNote}` : ''}</em>
          <span>
            {listing.status === 'draft' || listing.status === 'information_required' ? <Button type="button" tone="ghost" onClick={() => act.mutate({id:listing.id,action:'submit'})}>Submit</Button> : null}
            {listing.status === 'approved' ? <Button type="button" tone="ghost" onClick={() => act.mutate({ id: listing.id, action: 'publish' })}>Publish</Button> : null}
            {listing.status === 'published' ? <Button type="button" tone="ghost" onClick={() => act.mutate({ id: listing.id, action: 'pause' })}>Pause</Button> : null}
            {listing.status === 'paused' ? <Button type="button" tone="ghost" onClick={() => act.mutate({ id: listing.id, action: 'resume' })}>Resume</Button> : null}
            {listing.status === 'published' || listing.status === 'paused' ? <Button type="button" tone="ghost" onClick={() => {confirmAction({title:'Mark animal as sold?',description:'Only continue if the animal was sold outside Loving Hearts Pet.',confirmLabel:'Mark as sold',tone:'danger'},()=>act.mutateAsync({id:listing.id,action:'sold'}))}}>Mark sold</Button> : null}
            {['draft', 'published', 'paused', 'approved', 'information_required'].includes(listing.status) ? <Button type="button" tone="quiet" onClick={() => {confirmAction({title:'Withdraw listing?',description:'This listing will no longer be offered on the marketplace.',confirmLabel:'Withdraw listing',tone:'danger'},()=>act.mutateAsync({id:listing.id,action:'withdraw'}))}}>Withdraw</Button> : null}
            {['draft', 'rejected', 'withdrawn', 'paused', 'information_required'].includes(listing.status) ? <Button type="button" tone="quiet" onClick={() => {confirmAction({title:'Delete listing?',description:'This removes the listing from your inventory.',confirmLabel:'Delete listing',tone:'danger'},()=>remove.mutateAsync(listing.id))}}>Delete</Button> : null}
          </span>
        </article>
      ))}
      </>}
      <Dialog open={animalSale!==null} title="Animal delivery schedule" onClose={()=>setAnimalSale(null)}>{animalSale&&<form className="form" onSubmit={e=>{e.preventDefault();animalDeliveryUpdate.mutate({id:animalSale,body:{...Object.fromEntries(new FormData(e.currentTarget)),action:'schedule'}})}}><label className="field"><span>Earliest arrival</span><input name="estimatedStart" type="date" required/></label><label className="field"><span>Latest arrival</span><input name="estimatedEnd" type="date" required/></label><label className="field"><span>Transport provider</span><input name="carrier" required/></label><label className="field"><span>Tracking reference</span><input name="trackingReference"/></label><Button type="submit" pending={animalDeliveryUpdate.isPending}>Save schedule</Button></form>}</Dialog>{animalDeliveryUpdate.isError&&<p role="alert">{animalDeliveryUpdate.error.message}</p>}
      <Dialog open={deliverySale!==null} title="Delivery schedule" onClose={()=>{if(!deliveryPlan.isPending)setDeliverySale(null)}}>{deliverySale&&<form className="form" key={deliverySale} onSubmit={e=>{e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>;deliveryPlan.mutate({id:deliverySale,values})}}><label className="field"><span>Earliest delivery date</span><input type="date" required name="estimatedStart" defaultValue={sales.data?.find(s=>s.id===deliverySale)?.estimatedStart||''}/></label><label className="field"><span>Latest delivery date</span><input type="date" required name="estimatedEnd" defaultValue={sales.data?.find(s=>s.id===deliverySale)?.estimatedEnd||''}/></label><label className="field"><span>Carrier (optional)</span><input name="carrier" maxLength={80}/></label><label className="field"><span>Tracking number (optional)</span><input name="trackingNumber" maxLength={120}/></label>{deliveryPlan.isError&&<p role="alert">{deliveryPlan.error.message}</p>}<Button type="submit" pending={deliveryPlan.isPending}>Save delivery schedule</Button></form>}</Dialog>
      {fulfil.isError&&<p role="alert">{fulfil.error.message}</p>}
      {mode!=='listings'&&<><div className="seller-sales-heading"><div><h2>Sales &amp; delivery</h2><p>Manage payments, fulfilment and handover.</p></div><Button tone="ghost" pending={sales.isFetching} onClick={()=>sales.refetch()}>Refresh</Button></div><div className="seller-sales-filters">{[['all','All orders',visibleSales.length],['active','In progress',visibleSales.filter(s=>!terminal(s)).length],['closed','Closed & refund review',visibleSales.filter(terminal).length]].map(([k,label,count])=><button key={k} type="button" aria-pressed={saleFilter===k} onClick={()=>setSaleFilter(String(k))}>{label} <small>{count}</small></button>)}</div>{sales.isLoading&&<SectionLoader label="Loading sales"/>}{sales.isError&&<p role="alert">{sales.error.message}</p>}
      {sales.isSuccess&&!shown.length&&<div className="seller-sales-empty"><strong>No orders to display</strong><p>{listingId?'Orders for this listing will appear here.':'Orders will appear after a buyer checks out.'}</p></div>}
      {shown.map(sale=>{
       const paid=sale.paymentStatus==='paid',state=sale.fulfilmentStatus,active=paid&&!terminal(sale),accepted=active&&['accepted','preparing','ready','in_transit','delivered'].includes(state),animal=!!sale.listingId,delivery=sale.animalDeliveryMode==='delivery',supplies=Number(sale.supplyCount)>0;
       const canHandover=accepted&&['ready','delivered'].includes(state)&&animal&&sale.transferStatus==='awaiting_handover'&&!Number(sale.sellerConfirmed)&&Number(sale.outstandingSupplies)===0&&(!delivery||sale.animalTrackingStatus==='delivered');
       const progress=['seller_confirmation_pending','accepted','preparing','ready','in_transit','delivered','completed'];const index=progress.indexOf(state);
       const busy=fulfil.isPending||animalDeliveryUpdate.isPending||deliveryPlan.isPending;
       return <article className="seller-sale-card" key={sale.sellerOrderId||sale.id}><header><div><span className="seller-sale-reference">PL-{sale.id.slice(0,8).toUpperCase()}</span><h3>{sale.title||'Supply order'}</h3><small>{sale.createdAt?new Date(sale.createdAt).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}):''}</small></div><div className="seller-sale-total"><Price amount={sale.total} currency={sale.currency}/><Status value={sale.paymentStatus}/></div></header>
       <div className="seller-sale-body"><div className="seller-sale-stage"><div><small>Current stage</small><strong>{stageLabels[state]||readable(state)}</strong></div><Status value={state}/></div>{!terminal(sale)&&<div className="seller-sale-progress">{['Payment','Acceptance','Preparation','Handover / delivery'].map((name,i)=><div key={name} className={(i===0?paid:i===1?index>=1:i===2?index>=3:index>=6)?'done':''}><span/>{name}</div>)}</div>}
       {animal&&<div className="seller-sale-info"><strong>{delivery?'Animal delivery':'Animal collection'}</strong><span>{delivery?readable(sale.animalTrackingStatus||'Not scheduled'):sale.collectionPlace||'Collection not arranged'}</span>{Number(sale.sellerConfirmed)>0&&<small>Seller confirmed handover · {Number(sale.buyerConfirmed)>0?'Buyer confirmed':'Awaiting buyer confirmation'}</small>}</div>}
       {supplies&&<div className="seller-sale-info"><strong>Care supplies</strong><span>{sale.estimatedStart&&sale.estimatedEnd?sale.estimatedStart+' – '+sale.estimatedEnd:'Delivery estimate not set'}</span></div>}
       <div className="seller-sale-next"><strong>{!paid?'Payment must be confirmed before fulfilment.':state==='seller_confirmation_pending'?'Accept the order to begin fulfilment.':state==='refund_pending'?'Refund requires review.':state==='completed'?'This sale is complete.':canHandover?'Confirm handover only after the animal is with the buyer.':'Update the order as each stage is completed.'}</strong></div>
       <div className="seller-sale-actions">
       {active&&state==='seller_confirmation_pending'&&<><Button disabled={busy} onClick={()=>update(sale.id,'accept','Accept order')}>Accept order</Button><Button tone="ghost" disabled={busy} onClick={()=>update(sale.id,'decline','Decline order')}>Decline</Button></>}
       {accepted&&state==='accepted'&&<Button disabled={busy} onClick={()=>update(sale.id,'preparing','Start preparing')}>Start preparing</Button>}
       {accepted&&state==='preparing'&&<Button disabled={busy} onClick={()=>update(sale.id,'ready','Mark ready')}>Mark ready</Button>}
       {accepted&&supplies&&!!sale.hasAddress&&['accepted','preparing','ready','in_transit'].includes(state)&&<Button tone="ghost" disabled={busy} onClick={()=>{deliveryPlan.reset();setDeliverySale(sale.id)}}>{sale.estimatedEnd?'Edit delivery estimate':'Set delivery estimate'}</Button>}
       {accepted&&state==='ready'&&supplies&&<Button disabled={busy||!sale.hasAddress||!sale.estimatedEnd} onClick={()=>update(sale.id,'dispatch','Mark supplies dispatched')}>Dispatch supplies</Button>}
       {accepted&&state==='in_transit'&&supplies&&<Button disabled={busy} onClick={()=>update(sale.id,'deliver','Mark supplies delivered')}>Mark supplies delivered</Button>}
       {accepted&&animal&&delivery&&sale.animalTrackingStatus!=='delivered'&&<>{(!sale.animalTrackingStatus||sale.animalTrackingStatus==='preparing')&&<Button tone="ghost" disabled={busy} onClick={()=>{animalDeliveryUpdate.reset();setAnimalSale(sale.id)}}>Schedule animal delivery</Button>}{state==='ready'&&sale.animalTrackingStatus==='preparing'&&<Button disabled={busy} onClick={()=>confirmAction({title:'Confirm animal dispatch?',description:'Only confirm once the animal has departed with the transport provider.',confirmLabel:'Confirm dispatch'},()=>animalDeliveryUpdate.mutateAsync({id:sale.id,body:{action:'dispatch'}}))}>Animal dispatched</Button>}{sale.animalTrackingStatus==='in_transit'&&<Button disabled={busy} onClick={()=>confirmAction({title:'Confirm animal arrival?',description:'Only confirm once the animal has arrived.',confirmLabel:'Confirm arrival'},()=>animalDeliveryUpdate.mutateAsync({id:sale.id,body:{action:'deliver'}}))}>Animal delivered</Button>}</>}
       {accepted&&animal&&!delivery&&['accepted','preparing','ready'].includes(state)&&<Button tone="ghost" disabled={busy} onClick={()=>confirmAction({title:'Arrange collection',description:'Enter the agreed collection location.',confirmLabel:'Save collection',field:{label:'Collection location',maxLength:255}},async place=>{await api('/orders/'+sale.id+'/collection',{method:'POST',body:JSON.stringify({place})});await sales.refetch()})}>{sale.collectionPlace?'Update collection':'Arrange collection'}</Button>}
       {canHandover&&<Button disabled={busy} onClick={()=>confirmAction({title:'Confirm animal handover?',description:'Confirm that the animal has been handed over and essential care arrangements are in place.',confirmLabel:'Confirm handover'},async()=>{await api('/orders/'+sale.id+'/handover',{method:'POST',body:JSON.stringify({careConfirmed:true})});await Promise.all([sales.refetch(),client.invalidateQueries({queryKey:['my-listings']})])})}>Confirm handover</Button>}
       {accepted&&['ready','delivered'].includes(state)&&(!animal||sale.transferStatus==='completed')&&(!supplies||state==='delivered')&&<Button disabled={busy} onClick={()=>update(sale.id,'complete','Complete order')}>Complete order</Button>}
       <Link className="support-link" to="/account/support">Get help →</Link></div></div></article>})}
    </>}
    </section>
  );
}

export function ServicesPage() {
  const { capability } = useParams();
  const services = useQuery({
    queryKey: ['services', capability || 'all'],
    queryFn: () => api<{ id: string; title: string; city: string; capability: string; price_minor: string; currency_code: string; provider_name: string }[]>(`/services${capability ? `?capability=${capability}` : ''}`),
  });
  const names: Record<string, string> = { veterinary: 'Veterinary care', grooming: 'Grooming', training: 'Training', boarding: 'Boarding and daycare', transport: 'Transportation' };
  return (
    <>
      <header className="services-page-heading">
        <div><span className="catalogue-eyebrow">LOVING HEARTS PET CARE DIRECTORY</span><h1 className="page-title">{capability ? names[capability] || capability : 'Care for every companion'}</h1><p className="lede">Find thoughtful support for their health, comfort, training and journeys.</p></div>
        {capability ? (() => { const item = serviceLinks.find(([key]) => key === capability); return item ? <img src={item[2]} alt={item[3]} /> : null; })() : <img src="/media/services/unsplash/veterinary.jpg" alt="A veterinary professional caring for a dog" />}
      </header>
      {services.isLoading ? <SectionLoader label="Looking for providers" /> : null}
      {!capability ? <div className="service-photo-directory">{serviceLinks.map(([key,label,image,alt]) => <Link to={`/services/${key}`} key={key}><img src={image} alt={alt} loading="lazy"/><span>{label}<b aria-hidden="true"><ArrowIcon /></b></span></Link>)}</div> : null}
      {services.data?.length === 0 ? <p className="empty">No provider is published for this service yet.</p> : null}
      {(services.data || []).map((service) => (
        <article className="row" key={service.id}><strong>{service.title}</strong><em>{service.provider_name} · {service.city}</em><Price amount={service.price_minor} currency={service.currency_code} /></article>
      ))}
    </>
  );
}

export function ContentPage() {
  const slug = useLocation().pathname.replace(/^\//, '') || 'about';
  const page = useQuery({ queryKey: ['content', slug], queryFn: () => api<{ title: string; body: string }>(`/content/${slug}`) });
  if (page.isLoading) return <Skeleton kind="line" />;
  if (!page.data) return <p>That page is not available.</p>;
  const paragraphs = page.data.body.split(/\n\n+/).map((part) => part.trim()).filter(Boolean);
  return (
    <article className="content-page">
      <header className="content-page-head">
        <span className="content-eyebrow">LOVING HEARTS PET · {slug === 'welfare' ? 'OUR PROMISE' : slug === 'trust' ? 'SHOP WITH CONFIDENCE' : slug === 'contact' || slug === 'help' ? 'HERE TO HELP' : 'THE DETAILS'}</span>
        <h1 className="page-title">{page.data.title}</h1>
        <p className="content-intro">{({
          about: 'A thoughtful place for every part of life with animals.',
          help: 'Helpful answers and a clear path to the support you need.',
          contact: 'We’re here to help make your experience with Loving Hearts Pet a good one.',
          trust: 'Confidence comes from clear information, careful checks and a way to speak up.',
          welfare: 'Every decision starts with the animal’s safety, health and quality of life.',
          payments: 'Straightforward information about the ways you can pay on Loving Hearts Pet.',
          refunds: 'Clear guidance when an order changes or something does not go to plan.',
          regions: 'Explore Loving Hearts Pet with clear information about availability where you live.',
          terms: 'The terms that explain how Loving Hearts Pet can be used.',
          privacy: 'How Loving Hearts Pet handles the information needed to provide its services.',
        } as Record<string, string>)[slug] || 'The information you need to use Loving Hearts Pet with confidence.'}</p>
      </header>
      <div className="content-copy">
        {paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
      </div>
      {(slug === 'help' || slug === 'contact') ? <div className="content-next"><strong>Need a hand?</strong><p>Sign in to your Loving Hearts Pet account to send a message about an order, listing or account. Include the relevant order or listing details so our team can help more quickly.</p><Link to="/login">Go to your account <ArrowIcon /></Link></div> : null}
      {slug === 'welfare' || slug === 'trust' ? <div className="content-next"><strong>See something that concerns you?</strong><p>If a listing or interaction raises a concern about an animal’s welfare or someone’s conduct, contact our team with the details. Reports are reviewed with the animal’s wellbeing in mind.</p><Link to="/contact">Contact Loving Hearts Pet <ArrowIcon /></Link></div> : null}
    </article>
  );
}

export function GuidesPage() {
  const guides = useQuery({ queryKey: ['guides'], queryFn: () => api<{ slug: string; title: string; species: string | null }[]>('/guides') });
  if (guides.isLoading) return <SectionLoader label="Opening guides" />;
  return (
    <>
      <h1 className="page-title">Care guides</h1>
      <div className="rows">{(guides.data || []).map((guide) => <Link className="row" key={guide.slug} to={`/guides/${guide.slug}`}><strong>{guide.title}</strong><em>{guide.species}</em><span /></Link>)}</div>
    </>
  );
}

export function GuidePage() {
  const { slug = '' } = useParams();
  const guide = useQuery({ queryKey: ['guide', slug], queryFn: () => api<{ title: string; body: string }>(`/guides/${slug}`) });
  if (guide.isLoading) return <Skeleton kind="line" />;
  if (!guide.data) return <p>That guide is not available.</p>;
  return <article className="prose"><h1 className="page-title">{guide.data.title}</h1><p>{guide.data.body}</p></article>;
}

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const results = useQuery({
    queryKey: ['search', q],
    enabled: q.length > 1,
    queryFn: () => api<{ animals: { id: string; title: string }[]; products: { slug: string; name: string }[]; species: { slug: string; name: string }[]; guides: { slug: string; title: string }[] }>(`/search?q=${encodeURIComponent(q)}`),
  });
  const suggestions = useQuery({
    queryKey: ['suggest', q],
    enabled: q.length > 1,
    queryFn: () => api<string[]>(`/listings/suggest?q=${encodeURIComponent(q)}`),
  });
  const total = (results.data?.animals.length || 0) + (results.data?.products.length || 0) + (results.data?.species.length || 0) + (results.data?.guides.length || 0);
  return (
    <div className="global-search-page">
      <header className="global-search-hero"><span className="catalogue-eyebrow">THE LOVING HEARTS PET DIRECTORY</span><h1 className="page-title">What can we help you find?</h1><p>Discover animals, explore species, find everyday essentials and read practical care guides.</p>
        <form className="global-search-form" onSubmit={(event) => { event.preventDefault(); setParams({ q: String(new FormData(event.currentTarget).get('q') || '').trim() }); }}>
          <label className="field"><span>Search Loving Hearts Pet</span><input name="q" defaultValue={q} placeholder="Try “Golden Retriever”, “cat food” or “rabbit care”" /></label><Button type="submit">Search <ArrowIcon /></Button>
        </form>
        <div className="search-suggestions"><span>EXPLORE</span><Link to="/animals">Animals</Link><Link to="/species">Species directory</Link><Link to="/shop">Supplies</Link><Link to="/guides">Care guides</Link>{(suggestions.data || []).map((title) => <Link key={title} to={`/animals?q=${encodeURIComponent(title)}`}>{title}</Link>)}</div>
      </header>
      {q.length < 2 ? <section className="search-welcome"><h2>A good place to start</h2><p>Search by animal name, species, product or care topic. You can also browse the full directory.</p><Link to="/species">Explore every species <ArrowIcon /></Link></section> : null}
      {results.isFetching ? <SectionLoader label="Searching Loving Hearts Pet" /> : null}
      {results.isError ? <p className="empty">Search is temporarily unavailable. Please try again.</p> : null}
      {results.data ? <section className="search-results-panel"><div className="catalogue-results-head"><div><span className="catalogue-eyebrow">SEARCH RESULTS</span><h2>Results for “{q}”</h2></div><span className="results-count">{total} found</span></div>
        {total === 0 ? <div className="catalogue-empty"><div className="empty-mark">⌕</div><h3>No results found</h3><p>Try a broader search or explore the directory by category.</p><Link to="/species">Browse all species <ArrowIcon /></Link></div> : null}
        {results.data.species.length ? <div className="search-result-group"><h3>Species <span>{results.data.species.length}</span></h3>{results.data.species.map((item) => <Link className="row" key={item.slug} to={`/species/${item.slug}`}><strong>{item.name}</strong><em>Species profile</em><ArrowIcon /></Link>)}</div> : null}
        {results.data.animals.length ? <div className="search-result-group"><h3>Animals <span>{results.data.animals.length}</span></h3>{results.data.animals.map((item) => <Link className="row" key={item.id} to={`/animals/${item.id}`}><strong>{item.title}</strong><em>Animal listing</em><ArrowIcon /></Link>)}</div> : null}
        {results.data.products.length ? <div className="search-result-group"><h3>Supplies <span>{results.data.products.length}</span></h3>{results.data.products.map((item) => <Link className="row" key={item.slug} to={`/shop/${item.slug}`}><strong>{item.name}</strong><em>Shop essential</em><ArrowIcon /></Link>)}</div> : null}
        {results.data.guides.length ? <div className="search-result-group"><h3>Care guides <span>{results.data.guides.length}</span></h3>{results.data.guides.map((item) => <Link className="row" key={item.slug} to={`/guides/${item.slug}`}><strong>{item.title}</strong><em>Care library</em><ArrowIcon /></Link>)}</div> : null}
      </section> : null}
    </div>
  );
}

export function SellersPage() {
  const sellers = useQuery({ queryKey: ['sellers'], queryFn: () => api<{ id: string; name: string; kind: string; city: string | null; country_code: string }[]>('/sellers') });
  if (sellers.isLoading) return <SectionLoader label="Looking for businesses" />;
  return (
    <>
      <h1 className="page-title">Verified businesses</h1>
      {sellers.data?.length === 0 ? <p className="empty">No businesses are listed in the directory yet.</p> : null}
      {(sellers.data || []).map((seller) => <article className="row" key={seller.id}><strong>{seller.name}</strong><em>{seller.kind} · {seller.city}, {seller.country_code}</em><Status value="verified" /></article>)}
    </>
  );
}

function ListingModeration(){return <ListingReviewWorkspace/>}

function AdminOrders(){return <AdminOrderWorkspace/>}

export function AdminPage() {
  const [open, setOpen] = useState(true);
  const [navOpen, setNavOpen] = useState(false);
  const {account,setAccount}=useSession();const location=useLocation();const navigate=useNavigate();
  const sections=[['overview','Overview','overview','admin.access'],['verification','Seller verification','animals','admin.users'],['listings','Seller listings','animals','catalog.listing.moderate'],['platform-inventory','Loving Hearts Pet inventory','bag','catalog.listing.moderate'],['orders','Orders','orders','admin.access'],['payments','Payments','orders','finance.read'],['donations','Donations','animals','catalog.listing.moderate'],['wallets','Receiving wallets','bag','finance.read'],['payment-reviews','Payment reviews','orders','finance.read'],['support','Support & disputes','support','admin.access'],['collections','Collection','reservations','admin.access'],['delivery-settings','Delivery settings','bag','admin.access'],['market-pricing','Market pricing','overview','catalog.listing.moderate'],['mailer','Mailer','support','admin.users'],['infrastructure','Service status','overview','admin.access']];
  const allowed=(permission:string)=>!!account&&(account.permissions.includes('*')||account.permissions.includes(permission));
  const visible=sections.filter(x=>allowed(x[3]));const section=location.hash.slice(1)||'overview';const selected=visible.find(x=>x[0]===section);
  const adminAllowed=allowed('admin.access');
  const logout=useMutation({mutationFn:()=>api('/auth/logout',{method:'POST'}),onSuccess:()=>{setAccount(null);navigate('/admin/login',{replace:true})}});
  useEffect(()=>{setNavOpen(false)},[location.hash]);
  useEffect(()=>{if(!navOpen)return;const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setNavOpen(false)};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey)},[navOpen]);

  if(!account||!adminAllowed)return <Navigate to="/admin/login" replace/>;
  return <div className={'admin-shell '+(!open?'admin-mini':'')+(navOpen?' admin-nav-open':'')}><button type="button" className="admin-backdrop" aria-label="Close navigation" hidden={!navOpen} onClick={()=>setNavOpen(false)}/><aside className={'admin-sidebar'+(navOpen?' is-open':'')}><div className="admin-brand"><PetlovLogo/><button type="button" className="admin-collapse" aria-label={open?'Collapse navigation':'Expand navigation'} onClick={()=>setOpen(v=>!v)}>{open?'‹':'›'}</button><button type="button" className="admin-drawer-close" aria-label="Close navigation" onClick={()=>setNavOpen(false)}>×</button></div><p className="admin-kicker">ADMINISTRATION</p><nav aria-label="Administration">{visible.map(([key,label,icon])=><Link key={key} to={'/admin#'+key} aria-current={section===key?'page':undefined} title={label} onClick={()=>setNavOpen(false)}><AccountIcon name={icon}/><span>{label}</span></Link>)}</nav><div className="admin-side-bottom"><a href="/">Public site <ArrowIcon /></a><button disabled={logout.isPending} onClick={()=>logout.mutate()}>Sign out</button>{logout.isError&&<small>Could not sign out.</small>}</div></aside><main className="admin-workspace"><header className="admin-top"><button type="button" className="admin-menu" aria-expanded={navOpen} aria-label="Administration navigation" onClick={()=>setNavOpen(v=>!v)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 7h18M3 12h18M3 17h18"/></svg></button><div className="admin-title"><span>Loving Hearts Pet / Administration</span><h1>{selected?.[1]||'Access restricted'}</h1></div><div className="admin-identity"><span>{account.displayName.slice(0,1).toUpperCase()}</span><div><strong>{account.displayName}</strong><small>Administrator</small></div></div></header><div className="admin-body" key={section}>{!selected?<p role="alert">You do not have access to this section.</p>:null}{selected&&section==='overview'&&<AdminOverview/>}{selected&&section==='verification'&&<SellerVerification/>}
        {selected&&section==='listings'&&<ListingModeration/>}
        {selected&&section==='platform-inventory'&&<PlatformInventory/>}
        {selected&&section==='orders'&&<AdminOrders/>}
        {selected&&['payments','support','collections'].includes(section)&&<OperationsDesk/>}
        {selected&&section==='donations'&&<DonationAdmin/>}
        {selected&&section==='wallets'&&<ReceivingWallets/>}
        {selected&&section==='delivery-settings'&&<DeliveryAdmin/>}
        {selected&&section==='payment-reviews'&&<PaymentReviews/>}
        {selected&&section==='market-pricing'&&<AdminMarketPricing/>}
        {selected&&section==='mailer'&&<AdminMailer/>}
        {selected&&section==='infrastructure'&&<AdminServiceStatus/>}
      </div></main>
    </div>;
}
