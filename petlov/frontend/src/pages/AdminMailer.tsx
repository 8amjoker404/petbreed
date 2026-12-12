import {useState} from 'react';
import {useQuery,useMutation} from '@tanstack/react-query';
import {api} from '../api/client';
import {Button,SectionLoader} from '../components/ui';
type Mail={id:string;status:string;attempts:number;title:string;kind:string;email:string;created_at:string;next_attempt_at:string;sent_at?:string;last_error?:string;provider_message_id?:string};
type Data={rows:Mail[];counts:Record<string,number>;smtpConfigured:boolean};
const stamp=(s?:string)=>s?new Date(s).toLocaleString():'—';
export function AdminMailer(){
 const [status,setStatus]=useState('all'),[search,setSearch]=useState(''),[preview,setPreview]=useState(false);
 const q=useQuery({queryKey:['admin-mailer',status,search],queryFn:()=>api<Data>('/admin/mailer?'+new URLSearchParams({status,search}),{cache:'no-store'}),refetchInterval:15000});
 const sample=useQuery({queryKey:['mailer-preview'],queryFn:()=>api<{html:string}>('/admin/mailer/preview'),enabled:preview});
 const retry=useMutation({mutationFn:(id:string)=>api('/admin/mailer/'+id+'/retry',{method:'POST'}),onSuccess:()=>q.refetch()});
 if(q.isLoading)return <SectionLoader label="Loading mailer"/>;
 return <div className="ap-workspace"><div className="ap-head"><div><h2>Mailer</h2><p>Monitor queued messages, delivery attempts and email reminders.</p></div><Button tone="ghost" pending={q.isFetching} onClick={()=>q.refetch()}>Refresh</Button></div>
 {q.error&&<p role="alert">{q.error.message}</p>}
 <section className="admin-dashboard-card"><h3>Email transport</h3><p>{q.data?.smtpConfigured?'SMTP configured. Check Service status for connectivity.':'SMTP not configured.'}</p><p>Sent means accepted by the mail server, not confirmed inbox delivery.</p><Button tone="ghost" onClick={()=>setPreview(!preview)}>{preview?'Close preview':'Preview care reminder'}</Button>{preview&&<iframe title="Care reminder template" sandbox="" srcDoc={sample.data?.html||''} style={{width:'100%',height:520,border:0}}/>}</section>
 <div className="ss-metrics">{['pending','sending','sent','failed','skipped'].map(s=><section className="admin-dashboard-card" key={s}><small>{s==='sent'?'SMTP accepted':s}</small><strong>{q.data?.counts[s]||0}</strong></section>)}</div>
 <section className="admin-dashboard-card"><h3>Email history</h3><div style={{display:'flex',gap:12,flexWrap:'wrap',marginBottom:16}}><input aria-label="Search email history" placeholder="Search recipient or subject" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Delivery status" value={status} onChange={e=>setStatus(e.target.value)}>{['all','pending','sending','sent','failed','skipped'].map(s=><option key={s}>{s}</option>)}</select></div>
 {retry.error&&<p role="alert">{retry.error.message}</p>}
 <div style={{overflowX:'auto'}}><table style={{width:'100%',textAlign:'left',borderCollapse:'collapse'}}><thead><tr><th>Message</th><th>Status</th><th>Attempts</th><th>Schedule / sent</th><th>Action</th></tr></thead><tbody>{q.data?.rows.map(r=><tr key={r.id}><td style={{padding:'14px 8px'}}><strong>{r.title}</strong><div>{r.email}</div><small>{r.kind}</small></td><td>{r.status}<div><small>{r.last_error}</small></div></td><td>{r.attempts}</td><td>{stamp(r.sent_at||r.next_attempt_at)}</td><td>{r.status==='failed'&&r.last_error!=='delivery_outcome_unknown'&&<Button tone="ghost" pending={retry.isPending&&retry.variables===r.id} onClick={()=>retry.mutate(r.id)}>Retry</Button>}</td></tr>)}</tbody></table></div>{!q.data?.rows.length&&<p>No matching emails.</p>}<small>Showing the latest 100 matching emails.</small></section></div>
}
