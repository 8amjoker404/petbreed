import {preferredWeightUnit,weightInMilligrams,weightInUnit,weightRangeError,type WeightUnit} from '../utils/weight';
import { useMutation, useQuery, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useRef, useId, type ReactNode, type FormEvent } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { api, ApiError, getAccessToken } from '../api/client';
import { AnimalPhotoDialog, AnimalPhotoPicker } from '../components/AnimalPhotoPicker';
import { Select } from '../components/Select';
import { Button, Dialog, Price, Skeleton } from '../components/ui';
import { ageLabel } from '../components/cards';

type CareAnimal = {
  id: string; name: string; species: string; breed?: string | null; sex?: string | null; date_of_birth?: string | null;
  has_photo?: number; has_purchase_photo?: number; updated_at?: string; weight_grams?: number | string | null; weight_milligrams?: number | string | null;
};

const TABS = [
  ['', 'Overview'],
  ['care', 'Care tracker'],
  ['health', 'Health records'],
  ['growth', 'Growth & development'],
  ['reminders', 'Reminders'],
  ['activity', 'Activity history'],
] as const;

const CATEGORIES = [
  ['feeding', 'Feeding'], ['water', 'Drinking water'], ['grooming', 'Grooming'], ['exercise', 'Walking and exercise'],
  ['cleaning', 'Enclosure or litter cleaning'], ['medication', 'Medication'], ['training', 'Training'], ['custom', 'Custom'],
];
const REPEATS = [['once', 'One time'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['custom', 'Custom']];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HEALTH = [
  ['visit', 'Veterinary visit'], ['vaccination', 'Vaccination'], ['medication', 'Medication'], ['allergy', 'Allergy'],
  ['condition', 'Health condition'], ['treatment', 'Treatment'], ['observation', 'Owner observation'], ['vet_contact', 'Veterinary contact'],
];
const REMINDERS = [
  ['feeding', 'Feeding'], ['care', 'Care'], ['appointment', 'Veterinary appointment'], ['vaccination', 'Vaccination'],
  ['medication', 'Medication'], ['grooming', 'Grooming'], ['deworming','Deworming'], ['flea_tick','Flea and tick treatment'], ['checkup','Health checkup'], ['birthday','Birthday'], ['custom', 'Custom'],
];

type Task = { id: string; title: string; description?: string | null; category: string; scheduled_time: string; start_on: string; recurrence: string; interval_days?: number | null; weekdays?: string | null; end_on?: string | null; notes?: string | null; status: string; occurrence_on?: string; completed?: boolean; late?: boolean };
type HealthEntry = { id: string; kind: string; recorded_on: string; summary: string; details?: string | null; source: string; follow_up_on?: string | null; vet_name?: string | null; vet_contact?: string | null };
type Vaccine = { id: string; vaccine_name: string; administered_on: string; next_due_on?: string | null; notes?: string | null; source: string };
type Doc = { id: string; original_name: string; mime_type?: string | null; source: string; notes?: string | null };
type Weight = { id: string; recorded_on: string; weight_milligrams: number | string; label: string; notes?: string | null };
type Milestone = { id: string; title: string; noted_on: string; notes?: string | null };
type Reminder = { timezone?:string; interval_days?:number|null; last_fired_at?:string|null; id: string; kind: string; title: string; notes?: string | null; next_fire_at: string; recurrence: string; status: string; notify_in_app: number; notify_email: number; snoozed_until?: string | null };
type Activity = { id: string; kind: string; summary: string; created_at: string };
type Supply = { slug: string; name: string; currency: string; price: string; sku: string; photo?: string | null; available: number; kit: boolean };

async function openPrivateFile(animalId:string,documentId:string,name:string){
 const path=(import.meta.env.VITE_API_URL||'/api/v1')+'/me/animals/'+encodeURIComponent(animalId)+'/documents/'+encodeURIComponent(documentId);
 const response=await fetch(path,{headers:{authorization:'Bearer '+getAccessToken(),'x-petlov-client':'web'},credentials:'include'});
 if(!response.ok)throw new Error('Could not download this document. Please try again.');
 const url=URL.createObjectURL(await response.blob());const link=document.createElement('a');link.href=url;link.download=name||'document';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}

function labelOf(list: string[][], value?: string | null) {
  return list.find((item) => item[0] === value)?.[1] || value || '';
}
function sourceLine(source?: string) {
  return source === 'veterinarian' ? 'Marked as a veterinarian’s document. Loving Hearts Pet has not verified it.' : 'Recorded by you.';
}
function when(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 16).replace('T', ' ');
  return date.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
function weightText(milligrams?: number | string | null, grams?: number | string | null) {
  const mg = Number(milligrams);
  if (Number.isFinite(mg) && mg > 0) {
    if (mg >= 1000000) return `${(mg / 1000000).toFixed(3).replace(/\.?0+$/, '')} kg`;
    if (mg >= 1000) return `${(mg / 1000).toFixed(3).replace(/\.?0+$/, '')} g`;
    return `${mg} mg`;
  }
  const g = Number(grams);
  if (!Number.isFinite(g) || g <= 0) return 'Not recorded';
  return g >= 1000 ? `${(g / 1000).toFixed(2).replace(/\.?0+$/, '')} kg` : `${g} g`;
}
function changeText(milligrams?: number | null) {
  if (milligrams == null) return 'No earlier measurement';
  if (milligrams === 0) return 'No change';
  const sign = milligrams > 0 ? '+' : milligrams < 0 ? '−' : '';
  return `${sign}${weightText(Math.abs(milligrams))}`;
}

function DateField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const base = value ? new Date(`${value}T00:00:00`) : new Date();
  const [cursor, setCursor] = useState(new Date(base.getFullYear(), base.getMonth(), 1));
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const start = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const cells = [...Array(start).fill(null), ...Array.from({ length: days }, (_, index) => index + 1)];
  return (
    <div className="care-date">
      <span>{label}</span>
      <button type="button" className="care-date-button" aria-expanded={open} onClick={() => setOpen(!open)}>{value ? new Date(value.slice(0,10)+'T00:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}) : 'Choose a date'}<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 10h18"/></svg></button>
      {open && <div className="care-calendar" role="dialog" aria-label={label}>
        <div className="care-calendar-nav"><button type="button" onClick={() => setCursor(new Date(year, month - 1, 1))} aria-label="Previous month">‹</button><strong>{cursor.toLocaleString(undefined, { month: 'long', year: 'numeric' })}</strong><button type="button" onClick={() => setCursor(new Date(year, month + 1, 1))} aria-label="Next month">›</button></div>
        <div className="care-calendar-grid">{WEEKDAYS.map((day) => <span key={day}>{day}</span>)}{cells.map((day, index) => day ? <button type="button" key={index} className={value === `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}` ? 'is-selected' : ''} onClick={() => { onChange(`${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`); setOpen(false); }}>{day}</button> : <span key={index} />)}</div>
      <button type="button" className="care-calendar-clear" onClick={()=>{onChange('');setOpen(false)}}>Clear date</button></div>}
    </div>
  );
}
function TimeField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [hour, minute] = (value || '09:00').split(':');
  return <div className="care-time"><span>Time</span><Select aria-label="Hour" value={hour} options={Array.from({ length: 24 }, (_, item) => ({ value: String(item).padStart(2, '0'), label: String(item).padStart(2, '0') }))} onChange={(event) => onChange(`${event.target.value}:${minute}`)} /><Select aria-label="Minute" value={minute} options={Array.from({ length: 60 }, (_, item) => ({ value: String(item).padStart(2, '0'), label: String(item).padStart(2, '0') }))} onChange={(event) => onChange(`${hour}:${event.target.value}`)} /></div>;
}

function Chart({ rows }: { rows: Weight[] }) {
  if (rows.length < 2) return <p className="care-empty-copy">Add at least two measurements to see the chart.</p>;
  const values = rows.map((row) => Number(row.weight_milligrams));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const width = 640;
  const height = 220;
  const points = values.map((value, index) => {
    const x = rows.length === 1 ? width / 2 : (index / (rows.length - 1)) * (width - 24) + 12;
    const y = height - 24 - ((value - min) / span) * (height - 48);
    return `${x},${y}`;
  }).join(' ');
  return <svg className="care-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Weight history">
    <polyline points={points} fill="none" stroke="#365c73" strokeWidth="2.5" />
    {values.map((_, index) => {
      const [x, y] = points.split(' ')[index].split(',');
      return <circle key={rows[index].id} cx={x} cy={y} r="4" fill="#fff" stroke="#365c73" strokeWidth="2"><title>{`${rows[index].recorded_on}: ${rows[index].label}`}</title></circle>;
    })}
  </svg>;
}

function Portrait({ animal }: { animal: CareAnimal }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!animal.has_photo && !animal.has_purchase_photo) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    fetch(`/api/v1/me/animals/${animal.id}/photo`, { headers: { authorization: `Bearer ${getAccessToken()}` }, credentials: 'include', signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error('missing'); return response.blob(); })
      .then((blob) => { if (!controller.signal.aborted) { objectUrl = URL.createObjectURL(blob); setSrc(objectUrl); } })
      .catch(() => undefined);
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [animal.id, animal.updated_at, animal.has_photo, animal.has_purchase_photo]);
  if (src) return <div className="pet-portrait"><img src={src} alt={animal.name} /></div>;
  return <div className="pet-portrait"><div className="pet-portrait-empty"><span>No photograph</span></div></div>;
}

export function AnimalCareProfile({ animal, tab }: { animal: CareAnimal; tab: string }) {
  const client = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [editingPhoto, setEditingPhoto] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [taskOpen, setTaskOpen] = useState<Task | null | false>(false);
  const [healthOpen, setHealthOpen] = useState<HealthEntry | null | false>(false);
  const [vaccineOpen, setVaccineOpen] = useState<Vaccine | null | false>(false);
  const [confirm, setConfirm] = useState<{ title: string; run: () => void } | null>(null);
  const base = `/account/animals/${animal.id}`;
  const photo = useMutation({
    mutationFn: () => { const body = new FormData(); if (file) body.append('file', file); return api(`/me/animals/${animal.id}/photo`, { method: 'POST', body }); },
    onSuccess: async () => { setFile(null); setEditingPhoto(false); setNotice('Photograph saved.'); await client.invalidateQueries({ queryKey: ['dashboard'] }); },
  });
  const overview = useQuery({ queryKey: ['animal-overview', animal.id], queryFn: () => api<{ progress: { scheduled: number; completed: number; percent: number }; outstanding: Task[]; today: Task[]; reminders: Reminder[]; health: HealthEntry[]; vaccinations: Vaccine[]; activity: Activity[]; weight: Weight | null; supplies: Supply[] }>(`/me/animals/${animal.id}/overview`) });
  const tasks = useQuery({ queryKey: ['animal-tasks', animal.id], enabled: tab === 'care', queryFn: () => api<{ progress: { scheduled: number; completed: number; percent: number }; suggestions: { category: string; title: string; recurrence: string; description: string }[]; tasks: Task[]; today: Task[]; upcoming: Task[]; overdue: Task[]; completed: Task[] }>(`/me/animals/${animal.id}/tasks`) });
  const health = useQuery({ queryKey: ['animal-health', animal.id], enabled: tab === 'health', queryFn: () => api<{ records: HealthEntry[]; vaccinations: Vaccine[]; documents: Doc[] }>(`/me/animals/${animal.id}/health`) });
  const growth = useQuery({ queryKey: ['animal-weights', animal.id], enabled: tab === 'growth', queryFn: () => api<{ measurements: Weight[]; latest: Weight | null; changeMilligrams: number | null; milestones: Milestone[] }>(`/me/animals/${animal.id}/weights`) });
  const reminders = useQuery({ queryKey: ['animal-reminders', animal.id], enabled: tab === 'reminders' || tab === 'overview', queryFn: () => api<Reminder[]>(`/me/animals/${animal.id}/reminders`) });
  const [activityKind,setActivityKind]=useState('');
  const activity=useInfiniteQuery({
    queryKey:['animal-activity',animal.id,activityKind],enabled:tab==='activity',
    initialPageParam:'' as string,
    queryFn:({pageParam,signal})=>{const params=new URLSearchParams();if(pageParam)params.set('before',pageParam);if(activityKind)params.set('kind',activityKind);return api<{items:Activity[];next:string|null}>(`/me/animals/${animal.id}/activity?${params.toString()}`,{signal})},
    getNextPageParam:last=>last.next||undefined,
  });
  const refresh = async () => { setError(''); await Promise.all([overview.refetch(), tasks.refetch(), health.refetch(), growth.refetch(), reminders.refetch(), client.invalidateQueries({ queryKey: ['dashboard'] }),client.invalidateQueries({queryKey:['animal-activity',animal.id]})]); };
  const fail = (reason: unknown) => setError(reason instanceof ApiError ? reason.message : 'That could not be saved.');
  const taskSave = useMutation({ mutationFn: (body: Record<string, unknown>) => api(`/me/animals/${animal.id}/tasks${body.id ? `/${body.id}` : ''}`, { method: body.id ? 'PUT' : 'POST', body: JSON.stringify(body) }), onSuccess: async () => { setTaskOpen(false); setNotice('Care task saved.'); await refresh(); }, onError: fail });
  const taskStatus = useMutation({ mutationFn: (body: { id: string; status: string }) => api(`/me/animals/${animal.id}/tasks/${body.id}/status`, { method: 'POST', body: JSON.stringify({ status: body.status }) }), onSuccess: refresh, onError: fail });
  const taskDone = useMutation({ mutationFn: (body: { id: string; date: string; undo?: boolean }) => api(`/me/animals/${animal.id}/tasks/${body.id}/complete${body.undo ? `?date=${body.date}` : ''}`, { method: body.undo ? 'DELETE' : 'POST', body: JSON.stringify({ date: body.date }) }), onSuccess: refresh, onError: fail });
  const taskDelete = useMutation({ mutationFn: (id: string) => api(`/me/animals/${animal.id}/tasks/${id}`, { method: 'DELETE' }), onSuccess: refresh, onError: fail });
  const healthSave = useMutation({ mutationFn: (body: Record<string, unknown>) => api(`/me/animals/${animal.id}/health${body.id ? `/${body.id}` : ''}`, { method: body.id ? 'PUT' : 'POST', body: JSON.stringify(body) }), onSuccess: async () => { setHealthOpen(false); setNotice('Health record saved.'); await refresh(); }, onError: fail });
  const vaccineSave = useMutation({ mutationFn: (body: Record<string, unknown>) => api(`/me/animals/${animal.id}/vaccinations${body.id ? `/${body.id}` : ''}`, { method: body.id ? 'PUT' : 'POST', body: JSON.stringify(body) }), onSuccess: async () => { setVaccineOpen(false); setNotice('Vaccination saved.'); await refresh(); }, onError: fail });
  const upload = useMutation({ mutationFn: (form: FormData) => api(`/me/animals/${animal.id}/documents`, { method: 'POST', body: form }), onSuccess: async () => { setNotice('Document saved.'); await refresh(); }, onError: fail });
  const weightSave = useMutation({ mutationFn: (body: Record<string, unknown>) => api(`/me/animals/${animal.id}/weights${body.id ? `/${body.id}` : ''}`, { method: body.id ? 'PUT' : 'POST', body: JSON.stringify(body) }), onSuccess: async () => { setNotice('Weight saved.'); await refresh(); }, onError: fail });
  const milestoneSave = useMutation({ mutationFn: (body: Record<string, unknown>) => api(`/me/animals/${animal.id}/milestones${body.id ? `/${body.id}` : ''}`, { method: body.id ? 'PUT' : 'POST', body: JSON.stringify(body) }), onSuccess: async () => { setNotice('Milestone saved.'); await refresh(); }, onError: fail });
  const reminderSave = useMutation({ mutationFn: (body: Record<string, unknown>) => api(`/me/animals/${animal.id}/reminders${body.id ? `/${body.id}` : ''}`, { method: body.id ? 'PUT' : 'POST', body: JSON.stringify(body) }), onSuccess: async () => { setNotice('Reminder saved.'); await refresh(); }, onError: fail });
  const reminderAct = useMutation({ mutationFn: (body: { id: string; action: string; minutes?: number }) => api(`/me/animals/${animal.id}/reminders/${body.id}/${body.action}`, { method: 'POST', body: JSON.stringify({ minutes: body.minutes }) }), onSuccess: refresh, onError: fail });
  const basket = useMutation({ mutationFn: (sku: string) => api('/cart/items', { method: 'POST', body: JSON.stringify({ sku, quantity: 1 }) }), onSuccess: () => setNotice('Added to your basket.'), onError: fail });
  const sex = animal.sex === 'female' ? 'Female' : animal.sex === 'male' ? 'Male' : 'Sex not recorded';
  const currentTab = TABS.some((item) => item[0] === tab) ? tab : '';
  const ask = (title: string, run: () => void) => setConfirm({ title, run });
  return (
    <div className="pet-profile care-desk">
      <div className="pet-profile-top"><Link className="care-record-back" to="/account/animals">My animals</Link><Link className="customer-action" to={`${base}/edit`}>Edit profile</Link></div>
      <section className="pet-profile-hero"><div className="pet-profile-image"><Portrait animal={animal} /><button className="pet-photo-action" type="button" onClick={() => { setFile(null); photo.reset(); setEditingPhoto(true); }}>{animal.has_photo ? 'Change photo' : 'Add photo'}</button></div><div className="pet-profile-heading"><h1>{animal.name}</h1><p>{[animal.species, animal.breed].filter(Boolean).join(' · ')}</p><div className="pet-tags"><span>{sex}</span><span>{ageLabel(animal.date_of_birth)}</span><span>{weightText(animal.weight_milligrams, animal.weight_grams)}</span></div></div></section>
      <nav className="care-tabs" aria-label="Animal profile">{TABS.map(([path, label]) => <NavLink key={label} end={path === ''} to={path ? `${base}/${path}` : base}>{label}</NavLink>)}</nav>
      {notice && <p role="status" className="order-feedback">{notice}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {currentTab === '' && <Overview animal={animal} data={overview.data} loading={overview.isLoading} onRecord={() => setTaskOpen(null)} />}
      {currentTab === 'care' && <CareTracker data={tasks.data} loading={tasks.isLoading} busy={taskDone.isPending || taskStatus.isPending} onCreate={() => setTaskOpen(null)} onEdit={(task) => setTaskOpen(task)} onDone={(task, undo) => taskDone.mutate({ id: task.id, date: task.occurrence_on || task.start_on, undo })} onStatus={(task) => taskStatus.mutate({ id: task.id, status: task.status === 'paused' ? 'active' : 'paused' })} onDelete={(task) => ask(`Remove ${task.title}? Past completions stay in the activity history.`, () => { setConfirm(null); taskDelete.mutate(task.id); })} onUse={(suggestion) => setTaskOpen({ id: '', title: suggestion.title, category: suggestion.category, recurrence: suggestion.recurrence, scheduled_time: '09:00', start_on: new Date().toISOString().slice(0, 10), status: 'active' })} />}
      {currentTab === 'health' && <HealthPanel records={health.data?.records || []} vaccines={health.data?.vaccinations || []} documents={health.data?.documents || []} loading={health.isLoading} animalId={animal.id} onHealth={() => setHealthOpen(null)} onEditHealth={setHealthOpen} onVaccine={() => setVaccineOpen(null)} onEditVaccine={setVaccineOpen} onUpload={(form) => upload.mutateAsync(form)} uploading={upload.isPending} onDelete={(kind, id, name) => ask(`Remove ${name}? This does not erase the activity history.`, () => { setConfirm(null); api(`/me/animals/${animal.id}/${kind}/${id}`, { method: 'DELETE' }).then(refresh).catch(fail); })} />}
      {currentTab === 'growth' && <Growth data={growth.data} loading={growth.isLoading} error={growth.isError} onRetry={()=>growth.refetch()} profileWeight={weightText(animal.weight_milligrams,animal.weight_grams)} saving={weightSave.isPending} milestoneSaving={milestoneSave.isPending} onSave={body=>weightSave.mutateAsync(body)} onMilestone={body=>milestoneSave.mutateAsync(body)} onDelete={id=>ask('Remove this measurement?',()=>{setConfirm(null);api(`/me/animals/${animal.id}/weights/${id}`,{method:'DELETE'}).then(refresh).catch(fail)})} onDeleteMilestone={id=>ask('Remove this milestone?',()=>{setConfirm(null);api(`/me/animals/${animal.id}/milestones/${id}`,{method:'DELETE'}).then(refresh).catch(fail)})}/>}
      {currentTab === 'reminders' && <Reminders rows={reminders.data||[]} loading={reminders.isLoading} error={reminders.isError} onRetry={()=>reminders.refetch()} onSave={body=>reminderSave.mutateAsync(body)} saving={reminderSave.isPending} actionBusy={reminderAct.isPending} onAction={(id,action,minutes)=>reminderAct.mutateAsync({id,action,minutes})}/>}
      {currentTab === 'activity' && <ActivityList items={activity.data?.pages.flatMap(page=>page.items)||[]} loading={activity.isLoading} error={activity.isError&&!activity.data} moreError={activity.isFetchNextPageError} hasMore={activity.hasNextPage} loadingMore={activity.isFetchingNextPage} kind={activityKind} onKind={setActivityKind} onRetry={()=>activity.refetch()} onMore={()=>{if(activity.hasNextPage&&!activity.isFetchingNextPage)void activity.fetchNextPage()}}/>}
      {currentTab === '' && <Supplies rows={overview.data?.supplies || []} onAdd={(sku) => basket.mutate(sku)} pending={basket.isPending} />}
      <AnimalPhotoDialog open={editingPhoto} name={animal.name} file={file} onChange={setFile} onClose={() => { if (!photo.isPending) { setEditingPhoto(false); setFile(null); } }} onSave={() => photo.mutate()} pending={photo.isPending} error={photo.isError ? photo.error.message : undefined} />
      <TaskDialog key={taskOpen === false ? 'closed' : taskOpen?.id || 'new'} open={taskOpen !== false} task={taskOpen || null} pending={taskSave.isPending} error={taskSave.error instanceof Error?taskSave.error.message:undefined} onClose={() => {setTaskOpen(false);taskSave.reset()}} onSave={(body) => taskSave.mutate(body)} />
      <HealthDialog key={healthOpen === false ? 'closed' : healthOpen?.id || 'new'} open={healthOpen !== false} entry={healthOpen || null} pending={healthSave.isPending} error={healthSave.error instanceof Error?healthSave.error.message:undefined} onClose={() => {setHealthOpen(false);healthSave.reset()}} onSave={(body) => healthSave.mutate(body)} />
      <VaccineDialog key={vaccineOpen === false ? 'closed' : vaccineOpen?.id || 'new'} open={vaccineOpen !== false} entry={vaccineOpen || null} pending={vaccineSave.isPending} error={vaccineSave.error instanceof Error?vaccineSave.error.message:undefined} onClose={() => {setVaccineOpen(false);vaccineSave.reset()}} onSave={(body) => vaccineSave.mutate(body)} />
      <Dialog open={Boolean(confirm)} title="Confirm" onClose={() => setConfirm(null)}><p>{confirm?.title}</p><Button type="button" onClick={() => confirm?.run()}>Remove</Button></Dialog>
    </div>
  );
}

function Overview({ animal, data, loading, onRecord }: { animal: CareAnimal; data?: { progress: { percent: number; scheduled: number; completed: number }; outstanding: Task[]; reminders: Reminder[]; health: HealthEntry[]; activity: Activity[]; weight: Weight | null }; loading: boolean; onRecord: () => void }) {
  if (loading) return <div className="care-grid">{[1, 2, 3, 4].map((item) => <Skeleton key={item} />)}</div>;
  const progress = data?.progress || { percent: 0, scheduled: 0, completed: 0 };
  return <div className="care-grid">
    <section className="pet-panel"><h2>Today</h2><p className="care-percent"><strong>{progress.scheduled ? `${progress.percent}%` : '—'}</strong><span>{progress.scheduled ? `${progress.completed} of ${progress.scheduled} done` : 'No care scheduled today'}</span></p><div className="care-meter" aria-hidden="true"><span style={{ width: `${progress.percent}%` }} /></div></section>
    <section className="pet-panel"><h2>Latest weight</h2><p className="care-percent"><strong>{data?.weight?.label || weightText(animal.weight_milligrams, animal.weight_grams)}</strong><span>{ageLabel(animal.date_of_birth)}</span></p></section>
    <section className="pet-panel care-span"><h2>Outstanding</h2>{data?.outstanding.length ? <ul className="care-list">{data.outstanding.map((task) => <li key={`${task.id}-${task.occurrence_on}`}><strong>{task.title}</strong><span>{task.occurrence_on} · {task.scheduled_time}</span></li>)}</ul> : <p className="care-empty-copy">Nothing is overdue.</p>}<button type="button" className="pet-text-link" onClick={onRecord}>Record care</button></section>
    <section className="pet-panel"><h2>Upcoming reminders</h2>{data?.reminders.length ? <ul className="care-list">{data.reminders.map((item) => <li key={item.id}><strong>{item.title}</strong><span>{when(item.next_fire_at)}</span></li>)}</ul> : <p className="care-empty-copy">No upcoming reminders.</p>}</section>
    <section className="pet-panel"><h2>Recent health records</h2>{data?.health.length ? <ul className="care-list">{data.health.map((item) => <li key={item.id}><strong>{item.summary}</strong><span>{labelOf(HEALTH, item.kind)} · {item.recorded_on}</span></li>)}</ul> : <p className="care-empty-copy">No health records yet.</p>}</section>
    <section className="pet-panel care-span"><h2>Latest activity</h2>{data?.activity.length ? <ul className="care-list">{data.activity.map((item) => <li key={item.id}><strong>{item.summary}</strong><span>{when(item.created_at)}</span></li>)}</ul> : <p className="care-empty-copy">Activity will appear here as you use this record.</p>}</section>
  </div>;
}

function CareTracker({ data, loading, busy, onCreate, onEdit, onDone, onStatus, onDelete, onUse }: { data?: { progress: { percent: number; scheduled: number; completed: number }; suggestions: { category: string; title: string; recurrence: string; description: string }[]; tasks: Task[]; today: Task[]; upcoming: Task[]; overdue: Task[]; completed: Task[] }; loading: boolean; busy: boolean; onCreate: () => void; onEdit: (task: Task) => void; onDone: (task: Task, undo?: boolean) => void; onStatus: (task: Task) => void; onDelete: (task: Task) => void; onUse: (suggestion: { category: string; title: string; recurrence: string }) => void }) {
  if (loading || !data) return <Skeleton />;
  const blocks = [['Today', data.today], ['Overdue', data.overdue], ['Upcoming', data.upcoming], ['Completed', data.completed]] as const;
  return <div className="care-stack">
    <div className="care-toolbar"><p>{data.progress.scheduled ? `${data.progress.completed} of ${data.progress.scheduled} today` : 'Nothing is scheduled today.'}</p><Button type="button" onClick={onCreate}>Add care task</Button></div>
    <div className="care-meter" aria-label="Today’s care"><span style={{ width: `${data.progress.percent}%` }} /></div>
    {blocks.map(([title, rows]) => <section key={title} className="pet-panel"><h2>{title}</h2>{rows.length ? rows.map((task) => <article key={`${title}-${task.id}-${task.occurrence_on}`} className="care-row"><div><strong>{task.title}</strong><p>{labelOf(CATEGORIES, task.category)} · {task.occurrence_on} · {task.scheduled_time}{task.late ? ' · Late' : ''}</p></div><div className="care-row-actions">{title !== 'Upcoming' && <Button type="button" tone="ghost" pending={busy} onClick={() => onDone(task, title === 'Completed' || task.completed)}>{task.completed || title === 'Completed' ? 'Undo' : 'Done'}</Button>}</div></article>) : <p className="care-empty-copy">None.</p>}</section>)}
    <section className="pet-panel"><h2>Your tasks</h2>{data.tasks.length ? data.tasks.map((task) => <article key={task.id} className="care-row"><div><strong>{task.title}</strong><p>{labelOf(CATEGORIES, task.category)} · {labelOf(REPEATS, task.recurrence)} · {task.scheduled_time} · {task.status === 'paused' ? 'Paused' : 'Active'}</p>{task.notes && <p>{task.notes}</p>}</div><div className="care-row-actions"><Button type="button" tone="ghost" onClick={() => onEdit(task)}>Edit</Button><Button type="button" tone="ghost" onClick={() => onStatus(task)}>{task.status === 'paused' ? 'Resume' : 'Pause'}</Button><Button type="button" tone="ghost" onClick={() => onDelete(task)}>Delete</Button></div></article>) : <p className="care-empty-copy">Add the care you actually give. Nothing is required.</p>}</section>
    {data.suggestions.length>0&&<section className="pet-panel care-suggestion-panel" aria-labelledby="care-suggested-heading"><h2 id="care-suggested-heading">Suggested care</h2><div className="care-suggestions">{data.suggestions.map(item=><button type="button" key={item.title} aria-label={'Add ' + item.title} onClick={()=>onUse(item)}><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg><span>{item.title}</span></button>)}</div></section>}
  </div>;
}

function HealthPanel(props: { records: HealthEntry[]; vaccines: Vaccine[]; documents: Doc[]; loading: boolean; animalId: string; onHealth: () => void; onEditHealth: (entry: HealthEntry) => void; onVaccine: () => void; onEditVaccine: (entry: Vaccine) => void; onUpload: (form: FormData) => Promise<unknown>; uploading: boolean; onDelete: (kind: string, id: string, name: string) => void }) {
  const [source,setSource]=useState('owner');const [docOpen,setDocOpen]=useState(false);const [file,setFile]=useState<File|null>(null);const [docError,setDocError]=useState('');
  const openUpload=()=>{setFile(null);setSource('owner');setDocError('');setDocOpen(true)};
  if (props.loading) return <Skeleton />;
  return <div className="care-stack">
    <div className="care-health-heading"><div><h2>Health records</h2><p>Keep track of care, vaccinations and important documents.</p></div></div>
    <section className="pet-panel care-health-panel"><div className="care-health-section-head"><div><h2>Records <small>{props.records.length}</small></h2><p>Visits, treatments and observations</p></div><Button type="button" onClick={props.onHealth}>+ Add record</Button></div>{props.records.length ? props.records.map((entry) => <article key={entry.id} className="care-row"><div><strong>{entry.summary}</strong><p>{labelOf(HEALTH, entry.kind)} · {entry.recorded_on}</p><p>{sourceLine(entry.source)}</p>{entry.details && <p>{entry.details}</p>}{entry.follow_up_on && <p>Follow-up {entry.follow_up_on}</p>}{(entry.vet_name || entry.vet_contact) && <p>{[entry.vet_name, entry.vet_contact].filter(Boolean).join(' · ')}</p>}</div><div className="care-row-actions"><Button type="button" tone="ghost" onClick={() => props.onEditHealth(entry)}>Edit</Button><Button type="button" tone="ghost" onClick={() => props.onDelete('health', entry.id, entry.summary)}>Remove</Button></div></article>) : <p className="care-empty-copy">No health records yet. Owner entries are not veterinary certificates.</p>}</section>
    <section className="pet-panel care-health-panel"><div className="care-health-section-head"><div><h2>Vaccinations <small>{props.vaccines.length}</small></h2><p>Vaccination history and due dates</p></div><Button type="button" tone="ghost" onClick={props.onVaccine}>+ Add vaccination</Button></div>{props.vaccines.length ? props.vaccines.map((entry) => <article key={entry.id} className="care-row"><div><strong>{entry.vaccine_name}</strong><p>Given {entry.administered_on}{entry.next_due_on ? ` · Next ${entry.next_due_on}` : ''}</p><p>{sourceLine(entry.source)}</p></div><div className="care-row-actions"><Button type="button" tone="ghost" onClick={() => props.onEditVaccine(entry)}>Edit</Button><Button type="button" tone="ghost" onClick={() => props.onDelete('vaccinations', entry.id, entry.vaccine_name)}>Remove</Button></div></article>) : <p className="care-empty-copy">No vaccinations recorded.</p>}</section>
    <section className="pet-panel care-health-panel"><div className="care-health-section-head"><div><h2>Documents <small>{props.documents.length}</small></h2><p>Medical files and veterinary paperwork</p></div><Button type="button" tone="ghost" onClick={openUpload}>+ Upload document</Button></div>{props.documents.length?props.documents.map(doc=><article key={doc.id} className="care-document-row"><span className="care-document-icon" aria-hidden="true">{doc.mime_type==='application/pdf'?'PDF':'FILE'}</span><div className="care-document-info"><strong>{doc.original_name}</strong><p>{sourceLine(doc.source)}</p>{doc.notes&&<p>{doc.notes}</p>}</div><div className="care-document-actions"><Button type="button" tone="ghost" onClick={async()=>{try{await openPrivateFile(props.animalId,doc.id,doc.original_name);setDocError('')}catch(e){setDocError(e instanceof Error?e.message:'Could not open document.')}}}>Download</Button><Button type="button" tone="ghost" onClick={()=>props.onDelete('documents',doc.id,doc.original_name)}>Remove</Button></div></article>):<p className="care-empty-copy">No documents uploaded.</p>}{!docOpen&&docError&&<p className="care-editor-error" role="alert">{docError}</p>}</section>
    <CareFormDialog open={docOpen} title="Upload document" description="Keep a private copy of important health paperwork." pending={props.uploading} error={docError} onClose={()=>{if(!props.uploading){setDocOpen(false);setFile(null);setDocError('')}}} saveLabel="Save document" disabled={!file} onSubmit={async e=>{if(!file)return;const form=new FormData(e.currentTarget);form.set('file',file);form.set('source',source);setDocError('');try{await props.onUpload(form);setDocOpen(false);setFile(null)}catch(err){setDocError(err instanceof Error?err.message:'Upload failed. Try again.')}}}><AnimalPhotoPicker allowPdf file={file} onChange={f=>{setFile(f);setDocError('')}} disabled={props.uploading}/><div className="care-editor-field"><span>Document source</span><Select aria-label="Document source" value={source} options={[{value:'owner',label:'My record'},{value:'veterinarian',label:'From a veterinarian'}]} onChange={e=>setSource(e.target.value)}/></div><label>Notes (optional)<textarea name="notes" maxLength={500} rows={2} placeholder="Add a short description."/></label></CareFormDialog>
  </div>;
}

function Growth({data,loading,error,onRetry,profileWeight,saving,milestoneSaving,onSave,onMilestone,onDelete,onDeleteMilestone}:{data?:{measurements:Weight[];latest:Weight|null;changeMilligrams:number|null;milestones:Milestone[]};loading:boolean;error:boolean;onRetry:()=>void;profileWeight:string;saving:boolean;milestoneSaving:boolean;onSave:(body:Record<string,unknown>)=>Promise<unknown>;onMilestone:(body:Record<string,unknown>)=>Promise<unknown>;onDelete:(id:string)=>void;onDeleteMilestone:(id:string)=>void}){
 const [editor,setEditor]=useState<{kind:'weight';row?:Weight}|{kind:'milestone';row?:Milestone}|null>(null);
 const [date,setDate]=useState(localDay);const [unit,setUnit]=useState<WeightUnit>('g');const [amount,setAmount]=useState('');const canonicalWeight=useRef<number|null>(null);const [formError,setFormError]=useState('');
 const busy=saving||milestoneSaving;
 function openWeight(row?:Weight){const mg=row?Number(row.weight_milligrams):null;const next=mg?preferredWeightUnit(mg):'g';canonicalWeight.current=mg;setDate(row?.recorded_on||localDay());setUnit(next);setAmount(mg?weightInUnit(mg,next):'');setFormError('');setEditor({kind:'weight',row})}
 function changeWeightUnit(next:WeightUnit){if(next===unit)return;const mg=canonicalWeight.current;if(mg!==null&&Number.isFinite(mg))setAmount(weightInUnit(mg,next));setUnit(next);setFormError('')}
 function openMilestone(row?:Milestone){setDate(row?.noted_on||localDay());setFormError('');setEditor({kind:'milestone',row})}
 if(error&&!data)return <section className="pet-panel"><p role="alert">Could not load growth records.</p><Button type="button" onClick={onRetry}>Try again</Button></section>;
 if(loading||!data)return <Skeleton/>;
 return <div className="care-stack care-growth">
 <div className="care-health-heading care-growth-heading"><div><h2>Growth & development</h2><p>Track measurements and important moments.</p></div><Button type="button" onClick={()=>openWeight()}>+ Record weight</Button></div>
 <div className="care-growth-metrics"><section className="pet-panel"><span>Latest weight</span><strong>{data.latest?.label||(profileWeight!=='Not recorded'?profileWeight:'—')}</strong><small>{data.latest?'Measured '+data.latest.recorded_on:profileWeight!=='Not recorded'?'From animal profile':'No weight recorded'}</small></section><section className="pet-panel"><span>Change since last measurement</span><strong>{data.changeMilligrams==null?'—':changeText(data.changeMilligrams)}</strong><small>{data.changeMilligrams==null?'Needs two measurements':'Compared with previous entry'}</small></section><section className="pet-panel"><span>Measurements</span><strong>{data.measurements.length}</strong><small>Recorded entries</small></section></div>
 <section className="pet-panel care-health-panel"><div className="care-health-section-head"><div><h2>Weight trend</h2><p>Recorded measurements over time</p></div></div>{data.measurements.length>=2?<Chart rows={data.measurements}/>:<div className="care-growth-empty"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><path d="M3 3v18h18M6 16l5-5 4 3 5-7"/></svg><strong>{data.measurements.length?'Your first measurement is recorded':'Start tracking weight'}</strong><span>{data.measurements.length?'Add another measurement to see the trend.':'Record a measurement to begin your history.'}</span><button type="button" className="care-growth-link" onClick={()=>openWeight()}>Record weight →</button></div>}</section>
 <section className="pet-panel care-health-panel"><div className="care-health-section-head"><div><h2>Measurement history <small>{data.measurements.length}</small></h2><p>Previous weight records</p></div></div>{data.measurements.length?<div className="care-growth-list">{[...data.measurements].reverse().map(row=><article key={row.id} className="care-document-row"><span className="care-growth-dot" aria-hidden="true"/><div className="care-document-info"><strong>{row.label}</strong><p>{row.recorded_on}{row.notes?' · '+row.notes:''}</p></div><div className="care-document-actions"><Button type="button" tone="ghost" onClick={()=>openWeight(row)}>Edit</Button><Button type="button" tone="ghost" onClick={()=>onDelete(row.id)}>Remove</Button></div></article>)}</div>:<p className="care-empty-copy">No measurements yet.</p>}</section>
 <section className="pet-panel care-health-panel"><div className="care-health-section-head"><div><h2>Milestones <small>{data.milestones.length}</small></h2><p>Important moments in your animal’s development</p></div><Button type="button" tone="ghost" onClick={()=>openMilestone()}>+ Add milestone</Button></div>{data.milestones.length?data.milestones.map(row=><article key={row.id} className="care-document-row"><span className="care-growth-dot" aria-hidden="true"/><div className="care-document-info"><strong>{row.title}</strong><p>{row.noted_on}</p>{row.notes&&<p>{row.notes}</p>}</div><div className="care-document-actions"><Button type="button" tone="ghost" onClick={()=>openMilestone(row)}>Edit</Button><Button type="button" tone="ghost" onClick={()=>onDeleteMilestone(row.id)}>Remove</Button></div></article>):<p className="care-empty-copy">No milestones recorded yet.</p>}</section>
 <CareFormDialog key={editor?editor.kind+(editor.row?.id||'new'):'closed'} open={!!editor} title={editor?.kind==='milestone'?(editor.row?'Edit milestone':'Add milestone'):(editor?.row?'Edit measurement':'Record weight')} description={editor?.kind==='milestone'?'Save a moment worth remembering.':'Enter the weight you measured and the date.'} pending={busy} error={formError} onClose={()=>{if(!busy)setEditor(null)}} saveLabel={editor?.row?'Save changes':editor?.kind==='milestone'?'Save milestone':'Save measurement'} onSubmit={async e=>{if(!editor)return;const form=new FormData(e.currentTarget);setFormError('');if(!date){setFormError('Choose a date.');return}if(editor.kind==='weight'&&date>localDay()){setFormError('The measurement date cannot be in the future.');return}try{if(editor.kind==='weight'){const issue=weightRangeError(amount,unit);if(issue){setFormError(issue);return}await onSave({id:editor.row?.id,weight:amount,unit,recordedOn:date,notes:form.get('notes')});}else await onMilestone({id:editor.row?.id,title:form.get('title'),notedOn:date,notes:form.get('notes')});setEditor(null)}catch(err){setFormError(err instanceof Error?err.message:'Could not save. Try again.')}}}>
 {editor?.kind==='weight'?<div className="care-editor-grid"><label>Weight<input name="weight" inputMode="decimal" type="number" min="0" step="any" required placeholder="Enter weight" value={amount} onChange={e=>{setAmount(e.target.value);canonicalWeight.current=weightInMilligrams(e.target.value,unit);setFormError('')}}/></label><div className="care-editor-field"><span>Unit</span><Select aria-label="Weight unit" value={unit} options={[{value:'g',label:'Grams (g)'},{value:'kg',label:'Kilograms (kg)'},{value:'lb',label:'Pounds (lb)'}]} onChange={e=>changeWeightUnit(e.target.value as WeightUnit)}/></div><div className="care-editor-wide"><DateField label="Measurement date" value={date} onChange={setDate}/></div></div>:<><label>Milestone name<input name="title" required maxLength={180} placeholder="e.g. First training session" defaultValue={editor?.kind==='milestone'?editor.row?.title||'':''}/></label><DateField label="Date" value={date} onChange={setDate}/></>}
 <label>Notes (optional)<textarea name="notes" maxLength={1000} rows={2} placeholder="Add any details to remember." defaultValue={editor?.row?.notes||''}/></label>
 </CareFormDialog></div>;
}

function reminderLocal(iso:string,zone:string){
 const date=new Date(iso);if(!Number.isFinite(date.getTime()))return {date:localDay(),time:'09:00'};
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date);
 const part=(type:string)=>parts.find(p=>p.type===type)?.value||'';
 return {date:part('year')+'-'+part('month')+'-'+part('day'),time:part('hour')+':'+part('minute')};
}
function Reminders({rows,loading,error,onRetry,onSave,saving,actionBusy,onAction}:{rows:Reminder[];loading:boolean;error:boolean;onRetry:()=>void;onSave:(body:Record<string,unknown>)=>Promise<unknown>;saving:boolean;actionBusy:boolean;onAction:(id:string,action:string,minutes?:number)=>Promise<unknown>}){
 const browserZone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
 const [editor,setEditor]=useState<Reminder|null|false>(false);
 const [zone,setZone]=useState(browserZone);const [date,setDate]=useState(localDay);const [time,setTime]=useState('09:00');const [kind,setKind]=useState('care');const [recurrence,setRecurrence]=useState('once');const [inApp,setInApp]=useState(true);const [email,setEmail]=useState(false);const [formError,setFormError]=useState('');
 const [filter,setFilter]=useState('scheduled');const [action,setAction]=useState<{row:Reminder;kind:string}|null>(null);const [actionError,setActionError]=useState('');const [snooze,setSnooze]=useState('60');
 function open(row?:Reminder){const tz=row?.timezone||browserZone;const next=reminderLocal(row?.next_fire_at||new Date(Date.now()+3600000).toISOString(),tz);setZone(tz);setDate(next.date);setTime(next.time);setKind(row?.kind||'care');setRecurrence(row?.recurrence||'once');setInApp(row?Boolean(Number(row.notify_in_app)):true);setEmail(row?Boolean(Number(row.notify_email)):false);setFormError('');setEditor(row||null)}
 const active=rows.filter(r=>r.status==='active').sort((a,b)=>Date.parse(a.next_fire_at)-Date.parse(b.next_fire_at));const paused=rows.filter(r=>r.status==='paused');const past=rows.filter(r=>!['active','paused'].includes(r.status));const displayed=filter==='history'?past:filter==='paused'?paused:active;
 const statusLabel=(row:Reminder)=>row.status==='active'?(row.snoozed_until&&Date.parse(row.snoozed_until)>Date.now()?'Snoozed':'Scheduled'):row.status==='paused'?'Paused':row.status==='completed'?'Completed':row.status==='dismissed'?'Dismissed':row.status;
 const scheduleText=(row:Reminder)=>{const d=new Date(row.next_fire_at);return Number.isFinite(d.getTime())?d.toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZone:row.timezone||browserZone}):'No date available'};
 function chooseAction(row:Reminder,kind:string){setActionError('');setSnooze('60');setAction({row,kind})}
 if(loading)return <Skeleton/>;
 if(error)return <section className="pet-panel"><p role="alert">Could not load reminders.</p><Button type="button" onClick={onRetry}>Try again</Button></section>;
 return <div className="care-stack care-reminders-page"><div className="care-health-heading care-growth-heading"><div><h2>Reminders</h2><p>Stay on top of your companion’s routine.</p></div><Button type="button" onClick={()=>open()}>+ New reminder</Button></div>
 <div className="care-growth-metrics"><section className="pet-panel"><span>Scheduled</span><strong>{active.length}</strong><small>Active reminders</small></section><section className="pet-panel"><span>Next reminder</span><strong className="care-reminder-next">{active[0]?active[0].title:'—'}</strong><small>{active[0]?scheduleText(active[0]):'Nothing scheduled'}</small></section><section className="pet-panel"><span>Paused</span><strong>{paused.length}</strong><small>Temporarily disabled</small></section></div>
 <section className="pet-panel care-health-panel"><div className="care-health-section-head"><div><h2>Your reminders</h2><p>Manage schedules and notification preferences.</p></div></div><div className="care-reminder-filters" aria-label="Filter reminders">{[['scheduled','Scheduled',active.length],['paused','Paused',paused.length],['history','History',past.length]].map(([key,label,count])=><button key={key} type="button" aria-pressed={filter===key} onClick={()=>setFilter(String(key))}>{label}<span>{count}</span></button>)}</div>
 {displayed.length?displayed.map(row=><article key={row.id} className="care-reminder-row"><div className="care-reminder-icon" aria-hidden="true"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg></div><div className="care-reminder-info"><div className="care-reminder-title"><strong>{row.title}</strong><span className="care-reminder-status">{statusLabel(row)}</span></div><p>{labelOf(REMINDERS,row.kind)} · {row.recurrence==='custom'?'Every '+row.interval_days+' days':labelOf(REPEATS,row.recurrence)}</p><p>{scheduleText(row)} · {(row.timezone||browserZone).replaceAll('_',' ')}</p><small>{[Number(row.notify_in_app)?'In-app':null,Number(row.notify_email)?'Email':null].filter(Boolean).join(' + ')||'No notifications'}</small>{row.notes&&<p className="care-reminder-notes">{row.notes}</p>}</div><div className="care-reminder-actions">{['active','paused'].includes(row.status)&&<><Button type="button" tone="ghost" disabled={actionBusy} onClick={()=>open(row)}>Edit</Button><Select aria-label={'Actions for '+row.title} value="" placeholder="Actions" options={[...(row.status==='active'?[{value:'snooze',label:'Snooze'},{value:'pause',label:'Pause'},{value:'complete',label:'Mark complete'}]:[{value:'resume',label:'Resume'}]),{value:'dismiss',label:'Dismiss'}]} disabled={actionBusy} onChange={e=>{if(e.target.value)chooseAction(row,e.target.value)}}/></>}{!['active','paused'].includes(row.status)&&<Button type="button" tone="ghost" onClick={()=>open(row)}>Reschedule</Button>}</div></article>):<div className="care-growth-empty"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><strong>{filter==='scheduled'?'No scheduled reminders':filter==='paused'?'No paused reminders':'No reminder history'}</strong>{filter==='scheduled'&&<button type="button" className="care-growth-link" onClick={()=>open()}>Create a reminder →</button>}</div>}</section>
 <CareFormDialog key={editor===false?'closed':editor?.id||'new'} open={editor!==false} title={editor?'Edit reminder':'New reminder'} description="Choose when and how you want to be reminded." pending={saving} error={formError} onClose={()=>{if(!saving)setEditor(false)}} saveLabel={editor?'Save changes':'Create reminder'} onSubmit={async e=>{const form=new FormData(e.currentTarget);setFormError('');if(!String(form.get('title')||'').trim()){setFormError('Enter a reminder name.');return}if(!date){setFormError('Choose a reminder date.');return}if(!inApp&&!email){setFormError('Select at least one notification method.');return}try{await onSave({id:editor&&editor.id||undefined,title:form.get('title'),notes:form.get('notes'),kind,date,time,timezone:zone,recurrence,intervalDays:form.get('intervalDays'),notifyInApp:inApp,notifyEmail:email});setEditor(false);setFilter('scheduled')}catch(err){setFormError(err instanceof Error?err.message:'Could not save reminder. Try again.')}}}>
 <section className="care-editor-section"><h3>Reminder details</h3><label>Reminder name<input name="title" required maxLength={180} defaultValue={editor&&editor.title||''} placeholder="e.g. Veterinary appointment"/></label><div className="care-editor-field"><span>Category</span><Select aria-label="Reminder type" value={kind} options={REMINDERS.map(([value,label])=>({value,label}))} onChange={e=>setKind(e.target.value)}/></div></section>
 <section className="care-editor-section"><h3>Schedule</h3><div className="care-editor-grid"><DateField label="Date" value={date} onChange={setDate}/><TimeField value={time} onChange={setTime}/><div className="care-editor-field care-editor-wide"><span>Repeat</span><Select aria-label="Repeat" value={recurrence} options={REPEATS.map(([value,label])=>({value,label}))} onChange={e=>setRecurrence(e.target.value)}/></div>{recurrence==='custom'&&<label className="care-editor-wide">Repeat every (days)<input name="intervalDays" type="number" min="1" max="365" required defaultValue={editor&&editor.interval_days||2}/></label>}</div><p className="care-reminder-zone">Time zone: {zone.replaceAll('_',' ')}</p></section>
 <section className="care-editor-section"><h3>Notify me by</h3><label className="care-notification-option"><div><strong>In-app notification</strong><small>In your Loving Hearts Pet account</small></div><input type="checkbox" checked={inApp} onChange={e=>setInApp(e.target.checked)}/></label><label className="care-notification-option"><div><strong>Email</strong><small>Send to your account email when email delivery is available</small></div><input type="checkbox" checked={email} onChange={e=>setEmail(e.target.checked)}/></label></section><label>Notes (optional)<textarea name="notes" rows={2} maxLength={1000} placeholder="Anything else to remember?" defaultValue={editor&&editor.notes||''}/></label>
 </CareFormDialog>
 <CareFormDialog open={!!action} title={action?.kind==='snooze'?'Snooze reminder':action?.kind==='dismiss'?'Dismiss reminder':action?.kind==='complete'?'Complete reminder':action?.kind==='pause'?'Pause reminder':'Resume reminder'} description={action?.row.title||''} pending={actionBusy} error={actionError} onClose={()=>{if(!actionBusy)setAction(null)}} saveLabel={action?.kind==='snooze'?'Snooze':action?.kind==='complete'?'Mark complete':action?.kind==='dismiss'?'Dismiss':action?.kind==='pause'?'Pause':'Resume'} onSubmit={async()=>{if(!action)return;setActionError('');try{await onAction(action.row.id,action.kind,action.kind==='snooze'?Number(snooze):undefined);setAction(null)}catch(err){setActionError(err instanceof Error?err.message:'Could not update reminder.')}}}>{action?.kind==='snooze'?<div className="care-editor-field"><span>Remind me again in</span><Select aria-label="Snooze duration" value={snooze} options={[{value:'15',label:'15 minutes'},{value:'60',label:'1 hour'},{value:'180',label:'3 hours'},{value:'1440',label:'1 day'}]} onChange={e=>setSnooze(e.target.value)}/></div>:<p className="care-empty-copy">{action?.kind==='dismiss'?'This reminder will stop sending notifications.':action?.kind==='complete'?'This marks the reminder complete and stops its current schedule.':action?.kind==='pause'?'Notifications will stop until you resume this reminder.':'Notifications will be enabled again.'}</p>}</CareFormDialog>
 </div>;
}

const ACTIVITY_GROUPS=[
 {key:'profile',label:'Profile',icon:'profile',events:[['registered','Animal registered'],['profile_updated','Profile updated'],['photo_changed','Photograph changed'],['ownership_transfer','Ownership transfer']]},
 {key:'care',label:'Care',icon:'care',events:[['care_task_created','Task added'],['care_task_updated','Task updated'],['care_task_paused','Task paused'],['care_task_resumed','Task resumed'],['care_task_deleted','Task removed'],['care_completed','Care completed'],['care_undone','Care completion undone']]},
 {key:'health',label:'Health',icon:'health',events:[['health_added','Health record added'],['health_updated','Health record updated'],['health_removed','Health record removed'],['vaccination_added','Vaccination recorded'],['vaccination_updated','Vaccination updated'],['vaccination_removed','Vaccination removed'],['document_added','Document added'],['document_removed','Document removed']]},
 {key:'growth',label:'Growth',icon:'growth',events:[['weight_recorded','Weight recorded'],['weight_updated','Weight updated'],['weight_removed','Weight removed'],['milestone_recorded','Milestone recorded'],['milestone_updated','Milestone updated'],['milestone_removed','Milestone removed']]},
 {key:'reminders',label:'Reminders',icon:'reminder',events:[['reminder_created','Reminder added'],['reminder_rescheduled','Reminder rescheduled'],['reminder_completed','Reminder completed'],['reminder_dismissed','Reminder dismissed']]},
];
function ActivityIcon({kind}:{kind:string}){
 const icon=ACTIVITY_GROUPS.find(g=>g.events.some(e=>e[0]===kind))?.icon;
 return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon==='reminder'?<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>:icon==='growth'?<path d="M3 3v18h18M6 16l5-5 4 3 5-7"/>:icon==='health'?<path d="M12 20S3 15 3 9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6-9 11-9 11Z"/>:icon==='care'?<><rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4m8-4v4M8 14l3 3 5-6"/></>:<><circle cx="12" cy="8" r="3"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/></>}</svg>
}
function activityPresentation(item:Activity){
 const group=ACTIVITY_GROUPS.find(g=>g.events.some(event=>event[0]===item.kind));
 const action=group?.events.find(event=>event[0]===item.kind)?.[1];
 const colon=item.summary.indexOf(': ');
 let detail=colon>=0?item.summary.slice(colon+2):'';
 if(item.kind==='care_completed')detail=item.summary.replace(/ completed$/,'');
 if(item.kind==='care_undone')detail=item.summary.replace(/ marked not done$/,'');
 if(item.kind==='care_task_paused'||item.kind==='care_task_resumed')detail=item.summary.replace(/ (paused|resumed)$/,'');
 // Preserve the original description for events that do not have a separate subject.
 return {category:group?.label||'Other',key:group?.key||'other',action:action||item.summary,detail:detail||(!action||item.summary===action?'':item.summary)};
}
function ActivityList({items,loading,error,moreError,hasMore,loadingMore,kind,onKind,onRetry,onMore}:{items:Activity[];loading:boolean;error:boolean;moreError:boolean;hasMore:boolean;loadingMore:boolean;kind:string;onKind:(kind:string)=>void;onRetry:()=>void;onMore:()=>void}){
 const groups=new Map<string,{label:string;rows:Activity[]}>();
 const dateKey=(d:Date)=>[d.getFullYear(),d.getMonth()+1,d.getDate()].join('-');
 const today=new Date(),yesterday=new Date(today);yesterday.setDate(today.getDate()-1);
 for(const item of new Map(items.map(row=>[String(row.id),row])).values()){
  const date=new Date(item.created_at);const valid=Number.isFinite(date.getTime());const key=valid?dateKey(date):'unknown';
  if(!groups.has(key)){const label=!valid?'Date unavailable':key===dateKey(today)?'Today':key===dateKey(yesterday)?'Yesterday':date.toLocaleDateString(undefined,{day:'numeric',month:'long',year:'numeric'});groups.set(key,{label,rows:[]})}
  groups.get(key)!.rows.push(item);
 }
 return <div className="care-stack care-activity-page"><div className="care-health-heading care-growth-heading"><div><h2>Activity history</h2><p>A record of your companion’s care and profile updates.</p></div></div>
 <section className="pet-panel care-health-panel care-activity-panel"><div className="care-health-section-head care-activity-head"><h2>Timeline</h2><span className="care-activity-count">{loading?'':items.length+' loaded'}</span></div>
 <div className="care-category-filters" role="group" aria-label="Filter activity by category">{[{key:'',label:'All'},...['care','health','growth','reminders','profile'].map(key=>ACTIVITY_GROUPS.find(g=>g.key===key)!)].map(group=>{const value=group.key?'category:'+group.key:'';return <button key={group.key} type="button" aria-pressed={kind===value} onClick={()=>onKind(value)}>{group.label}</button>})}</div>
 {loading?<div className="care-activity-loading" aria-busy="true"><Skeleton/><Skeleton/><Skeleton/></div>:error?<div className="care-growth-empty"><strong>Could not load activity</strong><button type="button" className="care-growth-link" onClick={onRetry}>Try again</button></div>:groups.size?<div className="care-activity-groups">{[...groups.entries()].map(([key,group])=><section key={key} className="care-activity-day"><h3>{group.label}</h3><ol className="care-activity-events">{group.rows.map(item=>{const date=new Date(item.created_at);const valid=Number.isFinite(date.getTime());const entry=activityPresentation(item);return <li key={item.id}><span className="care-activity-icon"><ActivityIcon kind={item.kind}/></span><div className="care-activity-entry"><div className="care-activity-action"><span className="care-activity-category">{entry.category}</span><strong>{entry.action}</strong></div>{entry.detail&&<p>{entry.detail}</p>}</div><time dateTime={valid?date.toISOString():undefined}>{valid?date.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}):'—'}</time></li>})}</ol></section>)}</div>:<div className="care-growth-empty"><ActivityIcon kind="registered"/><strong>{kind?'No matching activity':'No activity yet'}</strong><span>{kind?'Try a different activity filter.':'Care and profile updates will appear here.'}</span>{kind&&<button type="button" className="care-growth-link" onClick={()=>onKind('')}>Clear filter</button>}</div>}
 {moreError&&<p className="care-editor-error" role="alert">Could not load older activity. Try again.</p>}{hasMore&&<div className="care-activity-footer"><Button type="button" tone="ghost" pending={loadingMore} onClick={onMore}>Load older activity</Button></div>}
 </section></div>
}
function Supplies({ rows, onAdd, pending }: { rows: Supply[]; onAdd: (sku: string) => void; pending: boolean }) {
  if (!rows.length) return <section className="pet-panel"><h2>Care essentials</h2><p className="care-empty-copy">No published supplies are linked to this species.</p><Link to="/shop">Browse the shop</Link></section>;
  return <section className="pet-panel"><h2>Care essentials</h2><div className="care-supplies">{rows.map((item) => <article key={item.slug}><Link to={`/shop/${item.slug}`}>{item.photo ? <img src={item.photo} alt="" /> : <span className="care-supply-empty">No photograph</span>}<strong>{item.name}</strong></Link><p><Price amount={item.price} currency={item.currency} /> · {item.available > 0 ? `${item.available} available` : 'Unavailable'}</p>{item.available > 0 ? <Button type="button" pending={pending} onClick={() => onAdd(item.sku)}>Add to basket</Button> : null}</article>)}</div></section>;
}

function CareFormDialog({open,title,description,pending,error,onClose,onSubmit,saveLabel,children,disabled=false}:{open:boolean;title:string;description:string;pending:boolean;error?:string;onClose:()=>void;onSubmit:(event:FormEvent<HTMLFormElement>)=>void;saveLabel:string;children:ReactNode;disabled?:boolean}){
 const ref=useRef<HTMLDialogElement>(null),titleId=useId(),descId=useId();
 useEffect(()=>{const el=ref.current;if(!el)return;if(open&&!el.open)el.showModal();if(!open&&el.open)el.close()},[open]);
 return <dialog ref={ref} className="care-editor-dialog" aria-labelledby={titleId} aria-describedby={descId} onCancel={e=>{e.preventDefault();if(!pending)onClose()}}>
 <header className="care-editor-header"><div className="care-editor-symbol"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4m8-4v4M4 10h16m-12 5 2 2 5-5"/></svg></div><button type="button" className="care-editor-close" aria-label="Close editor" disabled={pending} onClick={onClose}>×</button><h2 id={titleId}>{title}</h2><p id={descId}>{description}</p></header>
 {open&&<form className="care-editor-form care-form" onSubmit={e=>{e.preventDefault();if(!pending&&!disabled)onSubmit(e)}}><div className="care-editor-body">{children}</div><footer className="care-editor-footer">{error&&<p className="care-editor-error" role="alert">{error}</p>}<div className="care-editor-actions"><Button type="button" tone="ghost" disabled={pending} onClick={onClose}>Cancel</Button><Button type="submit" disabled={disabled} pending={pending}>{saveLabel}</Button></div></footer></form>}
 </dialog>;
}

function TaskDialog({ open, task, pending, error, onClose, onSave }: { open: boolean; task: Task | null; pending: boolean; error?:string; onClose: () => void; onSave: (body: Record<string, unknown>) => void }) {
  const [startOn, setStartOn] = useState(task?.start_on?.slice(0,10) || localDay());
  const [endOn, setEndOn] = useState(task?.end_on?.slice(0,10) || '');
  const [time, setTime] = useState(task?.scheduled_time?.slice(0,5) || '09:00');
  const [category, setCategory] = useState(task?.category || 'custom');
  const [recurrence, setRecurrence] = useState(task?.recurrence || 'daily');
  const [days, setDays] = useState<number[]>(task?.weekdays ? task.weekdays.split(',').map(Number) : [new Date().getDay()]);
  const [validation,setValidation]=useState('');
  return <CareFormDialog open={open} title={task?.id ? 'Edit care task' : 'Add care task'} description="Plan a routine that works for your companion." pending={pending} error={validation||error} onClose={onClose} saveLabel={task?.id?'Save changes':'Create care task'} onSubmit={event=>{const form=new FormData(event.currentTarget);if(!String(form.get('title')||'').trim()){setValidation('Enter a task name.');return}if(!startOn||(endOn&&endOn<startOn)){setValidation('Choose a valid start and end date.');return}if(recurrence==='weekly'&&!days.length){setValidation('Choose at least one day of the week.');return}setValidation('');onSave({id:task?.id||undefined,title:form.get('title'),description:form.get('description'),notes:form.get('notes'),category,recurrence,scheduledTime:time,startOn,endOn:recurrence==='once'?null:endOn||null,intervalDays:form.get('intervalDays'),weekdays:days})}}>
    <section className="care-editor-section"><h3>Task details</h3><div className="care-editor-grid"><label className="care-editor-wide">Task name <input name="title" required maxLength={160} placeholder="e.g. Morning feeding" defaultValue={task?.title}/></label><div className="care-editor-wide care-editor-field"><span>Category</span><Select aria-label="Category" value={category} options={CATEGORIES.map(([value,label])=>({value,label}))} onChange={e=>setCategory(e.target.value)}/></div><label className="care-editor-wide">Description <span className="care-optional">Optional</span><textarea name="description" rows={2} maxLength={1000} placeholder="What needs to be done?" defaultValue={task?.description||''}/></label></div></section>
    <section className="care-editor-section"><h3>Schedule</h3><div className="care-editor-grid"><DateField label="Start date" value={startOn} onChange={setStartOn}/><TimeField value={time} onChange={setTime}/><div className="care-editor-field"><span>Repeat</span><Select aria-label="Repeats" value={recurrence} options={REPEATS.map(([value,label])=>({value,label}))} onChange={e=>{setRecurrence(e.target.value);setValidation('')}}/></div>{recurrence!=='once'&&<DateField label="End date (optional)" value={endOn} onChange={setEndOn}/>}
    {recurrence==='weekly'&&<div className="care-editor-wide care-editor-field"><span>Repeat on</span><div className="care-weekdays">{WEEKDAYS.map((day,index)=><button key={day} type="button" aria-pressed={days.includes(index)} onClick={()=>setDays(current=>current.includes(index)?current.filter(d=>d!==index):[...current,index])}>{day}</button>)}</div></div>}{recurrence==='custom'&&<label className="care-editor-wide">Repeat every (days)<input name="intervalDays" type="number" min="1" max="365" required defaultValue={task?.interval_days||2}/></label>}</div></section>
    <section className="care-editor-section"><h3>Additional notes <span className="care-optional">Optional</span></h3><textarea name="notes" aria-label="Notes" rows={2} maxLength={1000} placeholder="Add any instructions or details to remember." defaultValue={task?.notes||''}/></section>
  </CareFormDialog>;
}
function localDay(){const now=new Date();return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-')}
function HealthDialog({ open, entry, pending, error, onClose, onSave }: { open: boolean; entry: HealthEntry | null; pending: boolean; error?:string; onClose: () => void; onSave: (body: Record<string, unknown>) => void }) {
  const [kind, setKind] = useState(entry?.kind || 'observation');
  const [recordedOn, setRecordedOn] = useState(entry?.recorded_on || localDay());
  const [followUpOn, setFollowUpOn] = useState(entry?.follow_up_on || '');
  const [source, setSource] = useState(entry?.source || 'owner');
  return <CareFormDialog open={open} title={entry ? 'Edit health record' : 'Add health record'} description="Keep important health information together." pending={pending} error={error} saveLabel="Save record" onClose={onClose} onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); onSave({ id: entry?.id, kind, summary: form.get('summary'), details: form.get('details'), recordedOn, followUpOn, vetName: form.get('vetName'), vetContact: form.get('vetContact'), source }); }}><Select aria-label="Record type" value={kind} options={HEALTH.filter((item) => item[0] !== 'vaccination').map(([value, label]) => ({ value, label }))} onChange={(event) => setKind(event.target.value)} /><label>Summary<input name="summary" required defaultValue={entry?.summary} /></label><label>Details<textarea name="details" defaultValue={entry?.details || ''} /></label><DateField label="Date" value={recordedOn} onChange={setRecordedOn} /><DateField label="Follow-up" value={followUpOn} onChange={setFollowUpOn} /><label>Veterinary name<input name="vetName" defaultValue={entry?.vet_name || ''} /></label><label>Veterinary contact<input name="vetContact" defaultValue={entry?.vet_contact || ''} /></label><Select aria-label="Source" value={source} options={[{ value: 'owner', label: 'Recorded by me' }, { value: 'veterinarian', label: 'From a veterinarian, not verified' }]} onChange={(event) => setSource(event.target.value)} /></CareFormDialog>;
}

function VaccineDialog({ open, entry, pending, error, onClose, onSave }: { open: boolean; entry: Vaccine | null; pending: boolean; error?:string; onClose: () => void; onSave: (body: Record<string, unknown>) => void }) {
  const [administeredOn, setAdministeredOn] = useState(entry?.administered_on || localDay());
  const [nextDueOn, setNextDueOn] = useState(entry?.next_due_on || '');
  const [source, setSource] = useState(entry?.source || 'owner');
  return <CareFormDialog open={open} title={entry ? 'Edit vaccination' : 'Add vaccination'} description="Record a vaccination and its next due date." pending={pending} error={error} saveLabel="Save vaccination" onClose={onClose} onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); onSave({ id: entry?.id, vaccineName: form.get('vaccineName'), notes: form.get('notes'), administeredOn, nextDueOn, source }); }}><label>Vaccine<input name="vaccineName" required defaultValue={entry?.vaccine_name} /></label><DateField label="Given" value={administeredOn} onChange={setAdministeredOn} /><DateField label="Next due" value={nextDueOn} onChange={setNextDueOn} /><label>Notes<textarea name="notes" defaultValue={entry?.notes || ''} /></label><Select aria-label="Source" value={source} options={[{ value: 'owner', label: 'Recorded by me' }, { value: 'veterinarian', label: 'From a veterinarian, not verified' }]} onChange={(event) => setSource(event.target.value)} /></CareFormDialog>;
}
