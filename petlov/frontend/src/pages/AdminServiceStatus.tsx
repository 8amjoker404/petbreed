import {useQuery} from '@tanstack/react-query';
import {api} from '../api/client';
import {Button,SectionLoader} from '../components/ui';
import {useSession} from '../providers/AppProviders';
import './adminPayments.css';
import './serviceStatus.css';
type Check={name:string;status:string;checkedAt?:string|null;lastSuccess?:string|null;lastFailure?:string|null;running?:boolean};
type Snapshot={checkedAt:string;checkDurationMs:number;uptimeSeconds:number;database:string;databaseLatencyMs:number|null;redis:string;smtp:string;smtpCheckedAt:string|null;storage:string;objectStorageConfigured:boolean;paymentMode:string;animalSalesMode:string;activeWallets:number|null;turnstileConfigured:boolean;malwareScannerConfigured:boolean;aiConfigured:boolean;turnstile?:string;malwareScanner?:string;ai?:string;workers:Check[];chains:{network:string;status:string;checkedAt:string|null}[];localTasks:Check[]};
const labels:Record<string,string>={up:'Operational',down:'Unavailable',stale:'Stale heartbeat',unknown:'Not measured',not_configured:'Not configured',configured:'Configured',standby:'Standby',disabled:'Disabled',test:'Test mode',sandbox:'Sandbox mode',live:'Live mode',local:'Local storage'};
const name=(s:string)=>s.replaceAll('-',' ').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const time=(s?:string|null)=>s?new Date(s).toLocaleString():'No recorded check';
function State({value}:{value:string}){return <span className={'ss-state ss-'+value}><i/>{labels[value]||name(value)}</span>}
function Service({title,detail,status}:{title:string;detail:string;status:string}){return <div className="ss-service"><div><strong>{title}</strong><small>{detail}</small></div><State value={status}/></div>}
export function AdminServiceStatus(){
 const {account}=useSession();
 const q=useQuery({queryKey:['admin-service-status-v2',account?.id],queryFn:()=>api<Snapshot>('/admin/infrastructure',{cache:'no-store'}),refetchInterval:15000,retry:1});
 const d=q.data;
 if(q.isLoading)return <SectionLoader label="Checking platform services"/>;
 if(!d||!d.checkedAt)return <section className="admin-dashboard-card"><h2>Service monitoring unavailable</h2><p role="alert">{q.error?.message||'The running API has not returned the updated monitoring data.'}</p><Button onClick={()=>q.refetch()} pending={q.isFetching}>Retry checks</Button></section>;
 const workers=d.workers||[],chains=d.chains||[],tasks=d.localTasks||[];
 const measured=[d.database,d.redis,d.smtp,...workers.map(w=>w.status),...chains.map(w=>w.status),...tasks.map(w=>w.status)];
 const issues=measured.filter(s=>s==='down'||s==='stale').length;
 const unknown=measured.filter(s=>s==='unknown').length;
 const walletsReady=d.activeWallets!=null&&d.activeWallets>0;
 const commerceReady=d.paymentMode==='live'&&d.animalSalesMode==='live'&&walletsReady;
 const integrated=!issues&&!unknown&&commerceReady;
 const config=(v:boolean)=>v?'configured':'not_configured';
 return <div className="ap-workspace ss-workspace"><div className="ap-head"><div><h2>Platform operations</h2><p>Service checks, payment monitoring and background processing.</p></div><Button tone="ghost" pending={q.isFetching} onClick={()=>q.refetch()}>Refresh checks</Button></div>
 {q.isError&&<p role="alert">Refresh failed. Showing the last successful snapshot.</p>}
 <section className="admin-dashboard-card ss-summary"><div><h2>{issues?'Services need attention':unknown?'Some checks are pending':integrated?'Platform services are integrated':'Measured checks are healthy'}</h2><p>{issues} failed or stale checks · {unknown} pending checks{commerceReady?' · commerce path configured':''}</p><small>Last snapshot: {time(d.checkedAt)} · Refreshes every 15 seconds</small></div><State value={issues?'down':unknown?'unknown':'up'}/></section>
 <div className="ss-metrics">{[['API uptime',Math.floor(d.uptimeSeconds/3600)+'h '+Math.floor(d.uptimeSeconds%3600/60)+'m'],['Database latency',d.databaseLatencyMs==null?'Unavailable':d.databaseLatencyMs+' ms'],['Active wallet records',d.activeWallets??'Unavailable'],['Fresh worker heartbeats',workers.length?workers.filter(w=>w.status==='up').length+' / '+workers.length:'Unavailable']].map(([k,v])=><section className="admin-dashboard-card" key={k}><small>{k}</small><strong>{v}</strong></section>)}</div>
 <div className="ss-grid"><section className="admin-dashboard-card"><h2>Core infrastructure</h2><Service title="Marketplace database" detail="MySQL connectivity check" status={d.database}/><Service title="Cache & rate limiting" detail="Redis connectivity check" status={d.redis}/><Service title="Customer email" detail={'SMTP handshake · '+time(d.smtpCheckedAt)} status={d.smtp}/><Service title="File storage" detail={d.storage==='local'?'Local driver configured; file access not checked':'Object storage credentials; connectivity not checked'} status={d.storage==='local'?'local':config(d.objectStorageConfigured)}/></section>
 <section className="admin-dashboard-card"><h2>Commerce configuration</h2><Service title="Payment processing" detail="Configured mode; not proof of settlement" status={d.paymentMode}/><Service title="Animal purchases" detail="Configured sales mode" status={d.animalSalesMode}/><Service title="Receiving wallets" detail={d.activeWallets==null?'Count unavailable':d.activeWallets+' enabled wallet records'} status={d.activeWallets==null?'unknown':config(walletsReady)}/><p className="ss-note">Live configuration does not guarantee checkout availability for every asset or country.</p></section></div>
 <section className="admin-dashboard-card"><h2>Blockchain verification</h2><p className="ss-note">Last reported network monitor checks. Records older than three minutes are stale.</p>{chains.length?chains.map(c=><Service key={c.network} title={name(c.network)} detail={time(c.checkedAt)} status={c.status}/>):<p>Network monitoring data unavailable.</p>}</section>
 <div className="ss-grid"><section className="admin-dashboard-card"><h2>Background workers</h2><p className="ss-note">Heartbeat freshness, not confirmation of successful task completion.</p>{workers.length?workers.map(w=><Service key={w.name} title={name(w.name)} detail={time(w.checkedAt)} status={w.status}/>):<p>Worker records unavailable.</p>}</section><section className="admin-dashboard-card"><h2>API scheduled tasks</h2>{tasks.length?tasks.map(t=><Service key={t.name} title={name(t.name)} detail={'Last success: '+time(t.lastSuccess)+(t.lastFailure?' · Last failure: '+time(t.lastFailure):'')+(t.running?' · Running':'')} status={t.status}/>):<p>No task results reported.</p>}</section></div>
 <section className="admin-dashboard-card"><h2>Security & integrations</h2><p className="ss-note">Configuration indicators only; these integrations are not actively probed.</p><Service title="Bot protection" detail={d.turnstile==='standby'?'Not required in this environment':'Turnstile credentials'} status={d.turnstile||config(d.turnstileConfigured)}/><Service title="File malware scanner" detail={d.malwareScanner==='standby'?'Not required in this environment':'ClamAV configuration'} status={d.malwareScanner||config(d.malwareScannerConfigured)}/><Service title="AI services" detail={d.ai==='standby'?'Not required in this environment':'Provider configuration'} status={d.ai||config(d.aiConfigured)}/></section>
 <small>Snapshot duration: {d.checkDurationMs} ms. No payment or configuration changes are performed by this dashboard.</small></div>
}
