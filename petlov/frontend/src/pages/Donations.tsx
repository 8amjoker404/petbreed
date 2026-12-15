import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useSession } from '../providers/AppProviders';
import { Button, SectionLoader } from '../components/ui';
import './donations.css';

type Fund = {
  id:string; name:string; title:string; photo:string; story:string; status:string;
  goal_minor:string; raised:string; gifts:string;
};
type Catalogue = {sandbox:boolean; rows:Fund[]};
type Gift = {
  name:string; donor_name?:string; message?:string; created_at:string;
  total_minor:string; paymentId:string; status:string;
};
type Method = {
  code:string; name:string; availability:string; kind:string;
  assets:{name:string; code:string; networks:string[]}[];
};
const money = (minor:string) => (Number(minor)/100).toLocaleString('en-US',{
  style:'currency',currency:'USD',minimumFractionDigits:0,maximumFractionDigits:2
});

function Campaign({fund,admin=false,edit}:{fund:Fund;admin?:boolean;edit?:()=>void}) {
  return <article className="fund-card">
    <img src={photoSrc(fund.photo)} alt={fund.name} loading="lazy" referrerPolicy="no-referrer"/>
    <div>
      <small>{fund.name}{admin && ' · '+fund.status}</small>
      <h2>{fund.title}</h2>
      <p>{fund.story}</p>
      <div className="fund-total"><strong>{money(fund.raised)} raised</strong><span>Goal {money(fund.goal_minor)}</span></div>
      <progress aria-label={'Funding for '+fund.name} max={Number(fund.goal_minor)} value={Number(fund.raised)}/>
      <span>{fund.gifts} {Number(fund.gifts)===1?'donation':'donations'}</span>
      {admin ? <Button onClick={edit}>Edit campaign</Button> :
        <Link className="btn" to={'/donate/'+fund.id}>Donate to {fund.name}</Link>}
    </div>
  </article>;
}

function GiftForm({fund}:{fund:Fund}) {
  const {account}=useSession();
  const navigate=useNavigate();
  const [amount,setAmount]=useState('25');
  const [coin,setCoin]=useState('');
  const [requestId]=useState(()=>crypto.randomUUID());
  const country=account?.countryCode || 'US';
  const methods=useQuery({queryKey:['donation-methods',country],enabled:!!account,
    queryFn:()=>api<Method[]>('/payments/methods?country='+country+'&currency=USD&category=donation')});
  const method=methods.data?.find(m=>m.kind==='crypto' && m.availability==='available');
  const asset=method?.assets.find(a=>a.code===coin) || method?.assets[0];
  const submit=useMutation({
    mutationFn:(body:FormData)=>api<{paymentId:string}>('/donations/'+fund.id,{
      method:'POST',body:JSON.stringify({...Object.fromEntries(body),requestId,methodCode:method?.code})
    }),
    onSuccess:result=>navigate('/payments/'+result.paymentId)
  });
  if(!account) return <section className="fund-form"><h2>Donate to {fund.name}</h2>
    <p>Sign in to choose an amount, pay securely and keep track of your donation.</p>
    <Link className="btn" to={'/login?returnTo=/donate/'+fund.id}>Sign in to donate</Link></section>;
  return <form className="fund-form" onSubmit={e=>{e.preventDefault();submit.mutate(new FormData(e.currentTarget))}}>
    <h2>Your donation</h2>
    <div className="fund-picks">{[10,25,50,100].map(n=><button type="button" key={n}
      aria-pressed={Number(amount)===n} onClick={()=>setAmount(String(n))}>${n}</button>)}</div>
    <label>Amount (USD)<input required type="number" name="amount" min="1" max="10000" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
    <label>Your name<input name="donor" required maxLength={100} defaultValue={account.displayName}/></label>
    <label>Private message (optional)<textarea name="message" maxLength={500} placeholder={'Send a little encouragement to '+fund.name}/></label>
    <small>Only the site team can see your name and message.</small>
    {asset && method ? <>
      <label>{method.name}<select name="assetCode" value={asset.code} onChange={e=>setCoin(e.target.value)}>
        {method.assets.map(a=><option key={a.code} value={a.code}>{a.name} ({a.code})</option>)}
      </select></label>
      <label>Network<select key={asset.code} name="networkCode">{asset.networks.map(n=><option key={n}>{n}</option>)}</select></label>
      <Button pending={submit.isPending}>Continue to payment</Button>
    </> : <p role="status">{methods.isLoading?'Checking payment options…':methods.error?.message || 'Payments are currently unavailable in your region.'}</p>}
    {submit.error && <p role="alert">{submit.error.message}</p>}
  </form>;
}

function History({admin=false}:{admin?:boolean}) {
  const {account}=useSession();
  const gifts=useQuery({queryKey:['donation-history',admin,account?.id],enabled:!!account,
    queryFn:()=>api<Gift[]>(admin?'/admin/donations/history':'/donations/mine'),refetchInterval:30000});
  if(!account) return null;
  return <section className="fund-history"><h2>{admin?'Recent donations':'My donations'}</h2>
    {gifts.error && <p role="alert">{gifts.error.message}</p>}
    {gifts.data?.length===0 && <p>No donations yet.</p>}
    {gifts.data?.map(g=><article key={g.paymentId}>
      <div><strong>{g.name} · {money(g.total_minor)}</strong>
        <p>{new Date(g.created_at).toLocaleDateString()} · {g.status.replaceAll('_',' ')}</p></div>
      {admin?<div>{g.donor_name}<p>{g.message}</p><small>{g.paymentId}</small></div>:
        <Link to={'/payments/'+g.paymentId}>View payment →</Link>}
    </article>)}
  </section>;
}

export default function Donations() {
  const {id}=useParams();
  const funds=useQuery({queryKey:['fundraisers'],queryFn:()=>api<Catalogue>('/donations'),refetchInterval:30000});
  const fund=funds.data?.rows.find(f=>f.id===id);
  if(funds.isLoading)return <SectionLoader label="Loading fundraisers"/>;
  return <section className="funds">
    {id?<Link to="/donate">← All fundraisers</Link>:<small>Loving Hearts Pet · Fundraisers</small>}
    <h1>{id?fund?.title || 'Fundraiser':'Help a pet get the care they need'}</h1>
    {funds.error?<p role="alert">{funds.error.message}</p>:id?
      fund?<div className="fund-detail">
        <div><img src={photoSrc(fund.photo)} alt={fund.name} referrerPolicy="no-referrer"/>
          <h2>Meet {fund.name}</h2><p>{fund.story}</p>
          <progress aria-label="Progress" max={Number(fund.goal_minor)} value={Number(fund.raised)}/>
          <strong>{money(fund.raised)} raised toward {money(fund.goal_minor)}</strong>
        </div>
        <GiftForm key={id} fund={fund}/>
      </div>:<p>This campaign is no longer available.</p>:
      <>{!funds.data?.rows.length && <p>There are no active fundraisers right now.</p>}
        <div className="fund-grid">{funds.data?.rows.map(f=><Campaign key={f.id} fund={f}/>)}</div>
        <History/></>}
  </section>;
}

function photoSrc(value:string) {
  return value.startsWith('/donation-photos/') ? (import.meta.env.VITE_API_URL || '/api/v1').replace(/\/$/,'')+value : value;
}

function CampaignPhoto({initial=''}:{initial?:string}) {
  const [url,setUrl]=useState(initial);
  const [local,setLocal]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>()=>{if(local) URL.revokeObjectURL(local)},[local]);
  const source=local || photoSrc(url.trim());
  return <div className="fund-photo">
    <label>Photo URL<input name="photo" type="text" maxLength={700} value={url}
      required={!local} disabled={!!local} placeholder="https://… or /media/…"
      onChange={e=>{setUrl(e.target.value);setError('')}}/></label>
    <label>Or upload a photo<input type="file" name="photoFile" accept="image/jpeg,image/png,image/webp"
      onChange={e=>{
        const file=e.target.files?.[0];
        if(file && (file.size>8*1024*1024 || !['image/jpeg','image/png','image/webp'].includes(file.type))){
          e.target.value='';setLocal('');setError('Choose a JPEG, PNG or WebP file up to 8 MB.');return;
        }
        setError('');setLocal(file?URL.createObjectURL(file):'');
      }}/></label>
    <small>JPEG, PNG or WebP · Up to 8 MB</small>
    {local && <button type="button" onClick={e=>{
      const input=e.currentTarget.form?.elements.namedItem('photoFile') as HTMLInputElement;
      input.value='';setLocal('');setError('');
    }}>Remove selected file</button>}
    {source && /^(https:\/\/|blob:|\/media\/|\/api\/)/.test(source) &&
      <img key={source} src={source} alt="Campaign photo preview" referrerPolicy="no-referrer"
        onError={()=>setError('Unable to preview this image. Check the URL or choose another photo.')}
        onLoad={()=>setError('')}/>}
    {error && <small role="alert">{error}</small>}
  </div>;
}

function CampaignTotals({fund}:{fund?:Fund|null}) {
  const [entryId]=useState(()=>crypto.randomUUID());
  const raised=Number(fund?.raised || 0)/100;
  const gifts=Number(fund?.gifts || 0);
  return <>
    <input type="hidden" name="entryId" value={entryId}/>
    <label>Raised (USD)<input type="number" name="raised" required min={raised} step="0.01" defaultValue={raised.toFixed(2)}/></label>
    <label>Donations<input type="number" name="gifts" required min={gifts} step="1" defaultValue={gifts}/></label>
  </>;
}

export function DonationAdmin() {
  const {account}=useSession();
  const client=useQueryClient();
  const [editing,setEditing]=useState<Fund|null|undefined>();
  const funds=useQuery({queryKey:['admin-funds',account?.id],queryFn:()=>api<Catalogue>('/admin/donations')});
  const save=useMutation({
    mutationFn:(data:FormData)=>api('/admin/donations'+(editing?'/'+editing.id:''),{
      method:editing?'PATCH':'POST',body:data
    }),
    onSuccess:async()=>{
      await Promise.all(['admin-funds','donation-history','fundraisers'].map(key=>client.invalidateQueries({queryKey:[key]})));
      setEditing(undefined);
    }
  });
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    if(data.has('raised')){
      // Only record the increase over the snapshot shown when the editor opened.
      const cents=Math.round(Number(data.get('raised'))*100)-Number(editing?.raised || 0);
      const count=Number(data.get('gifts'))-Number(editing?.gifts || 0);
      data.delete('raised');
      data.delete('gifts');
      if(cents || count){
        data.set('anonymousAmount',(cents/100).toFixed(2));
        data.set('anonymousCount',String(count || 1));
      }
    }
    if(!(data.get('photoFile') as File)?.size)data.delete('photoFile');
    save.mutate(data)}
  const finance=account?.permissions.some(p=>p==='*'||p==='finance.read');
  return <section className="funds fund-desk">
    <h2>Pet fundraisers</h2>
    <p>Active campaigns accept donations until closed.</p>
    {funds.error && <p role="alert">{funds.error.message}</p>}
    {editing===undefined?<><Button onClick={()=>{save.reset();setEditing(null)}}>New campaign</Button>
      <div className="fund-grid">{funds.data?.rows.map(f=><Campaign admin key={f.id} fund={f} edit={()=>{save.reset();setEditing(f)}}/>)}</div>
      {finance && <History admin/>}</>:
      <form className="fund-form" onSubmit={submit}>
        <h2>{editing?'Edit '+editing.name:'New campaign'}</h2>
        <label>Pet name<input required name="name" maxLength={80} defaultValue={editing?.name}/></label>
        <label>Fundraiser title<input required name="title" maxLength={150} defaultValue={editing?.title}/></label>
        <label>Story and use of funds<textarea required name="story" rows={5} maxLength={4000} defaultValue={editing?.story}/></label>
        <CampaignPhoto initial={editing?.photo}/>
        <label>Goal (USD)<input required type="number" min="1" step="0.01" max="10000000" name="goal" defaultValue={editing?Number(editing.goal_minor)/100:undefined}/></label>
        {account?.permissions.some(p=>p==='*'||p==='finance.reconcile') && <CampaignTotals fund={editing}/>}
        <label>Status<select name="status" defaultValue={editing?.status || 'draft'}>
          <option value="draft">Draft</option><option value="active">Active</option><option value="closed">Closed</option>
        </select></label>
        {save.error && <p role="alert">{save.error.message}</p>}
        <Button pending={save.isPending}>Save campaign</Button>
        <Button type="button" tone="ghost" disabled={save.isPending} onClick={()=>setEditing(undefined)}>Cancel</Button>
      </form>}
  </section>;
}
