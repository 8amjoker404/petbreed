import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { useSession } from '../providers/AppProviders';
import { Mark } from './PetlovLogo';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  pending?: boolean;
  tone?: 'primary' | 'ghost' | 'quiet';
  children: ReactNode;
};

export function Button({ pending, tone = 'primary', children, disabled, className = '', ...props }: ButtonProps) {
  const toneClass = tone === 'primary' ? '' : tone;
  return (
    <button className={`btn ${toneClass} ${className}`} disabled={disabled || pending} aria-busy={pending || undefined} {...props}>
      <span className={pending ? 'btn-label is-pending' : 'btn-label'}>{children}</span>
      {pending ? <span className="seeds" aria-hidden="true"><i /><i /><i /></span> : null}
    </button>
  );
}

/** Stroke arrow-up-right — never the Unicode NE arrow (iOS paints that as a blue emoji badge). */
export function ArrowIcon({ size = 14, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      className={className ? `arrow-icon ${className}` : 'arrow-icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7 17 17 7" />
      <path d="M9 7h8v8" />
    </svg>
  );
}

export function BrandPreloader() {
  return <div className="boot glacier-boot" role="status" aria-label="Opening Loving Hearts Pet">
    <div className="boot-identity"><img src="/brand/petlov-loader.svg" width={160} height={160} alt="" /><div className="word wordmark">Loving Hearts <span>Pet</span></div></div>
  </div>;
}

export function SectionLoader({ label }: { label: string }) {
  return (
    <div className="section-loader" role="status">
      <span className="petlov-steps" aria-hidden="true"><i/><i/><i/><i/></span>
      <span>{label}</span>
    </div>
  );
}

export function Skeleton({ kind = 'line' }: { kind?: 'line' | 'card' }) {
  return kind === "card" ? <div className="petlov-card-skeleton" aria-hidden="true"><div className="skeleton sk-image"><span className="skeleton-brand"><Mark size={42}/></span></div><div className="skeleton sk-line"/><div className="skeleton sk-line short"/></div> : <div className="skeleton sk-line" aria-hidden="true"/>;
}

export function Price({ amount, currency }: { amount: string | null | undefined; currency?: string }) {
  if (amount == null || amount === '') return null;
  const text = String(amount);
  const negative = text.startsWith('-');
  const digits = (negative ? text.slice(1) : text).padStart(3, '0');
  return <span className="price">{negative ? '-' : ''}{currency || 'USD'} {digits.slice(0, -2)}.{digits.slice(-2)}</span>;
}

export function Status({ value }: { value: string }) {
  const tone = /paid|approved|published|confirmed|active/.test(value) ? 'ok' : /reject|suspend|expired|fail/.test(value) ? 'stop' : 'wait';
  return <span className={`status ${tone}`}>{value.replaceAll('_', ' ')}</span>;
}

export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="empty">
      <h2 className="section-title">{title}</h2>
      <p>{children}</p>
    </div>
  );
}

export function Dialog({ open, title, onClose, children, className }: { open: boolean; title: string; onClose: () => void; children: ReactNode; className?:string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog ref={ref} className={className} aria-labelledby={titleId} onCancel={e=>{e.preventDefault();onClose()}}>
      <h2 id={titleId}>{title}</h2>
      {children}
      <Button type="button" tone="ghost" onClick={onClose}>Close</Button>
    </dialog>
  );
}

export type SavedEntry = {type:string;listing_id:string|null;listing_title:string|null;product_slug:string|null;product_name:string|null};
export function SaveControl({type,id}:{type:'animal'|'product';id:string}) {
 const {account}=useSession();const location=useLocation();const client=useQueryClient();
 const saved=useQuery({queryKey:['saved',account?.id],enabled:!!account,queryFn:()=>api<SavedEntry[]>('/me/saved')});
 const selected=!!saved.data?.some(i=>i.type===type&&(type==='animal'?i.listing_id:i.product_slug)===id);
 const change=useMutation({mutationFn:()=>api<{saved:boolean}>('/me/saved',{method:'POST',body:JSON.stringify({type,id,saved:!selected})}),onSuccess:async()=>{await client.invalidateQueries({queryKey:['saved',account?.id]});}});
 const label=selected?'Remove from saved':'Save';
 const heart=<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill={selected?'currentColor':'none'} stroke="currentColor" strokeWidth="1.7"><path d="M12 20S3 15 3 8a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 7-9 12-9 12Z"/></svg>;
 if(!account)return <Link className="save-heart" title="Save" aria-label="Save" to={'/login?returnTo='+encodeURIComponent(location.pathname+location.search)}>{heart}</Link>;
 return <span className="save-control"><Button className="save-heart" tone="quiet" type="button" title={label} aria-label={label} aria-pressed={selected} disabled={saved.isPending||saved.isError} pending={change.isPending} onClick={()=>change.mutate()}>{heart}</Button>{(change.isError||saved.isError)&&<small role="alert">Save unavailable. <button type="button" onClick={()=>saved.refetch()}>Retry</button></small>}</span>;
}
