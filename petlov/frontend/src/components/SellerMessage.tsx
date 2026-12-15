import { useState, useEffect, useRef, useId } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../api/client';
import { useSession } from '../providers/AppProviders';
import { Button, ArrowIcon } from './ui';

export function SellerMessage({ contextType, contextId }: { contextType: 'listing' | 'product' | 'order'; contextId: string; note?: string }) {
  const { account } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [draft,setDraft]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);const title=useId();
  useEffect(()=>{const el=dialog.current;if(open&&!el?.open)el?.showModal();else if(!open&&el?.open)el.close()},[open]);
  const [error, setError] = useState('');
  const send = useMutation({
    mutationFn: (body: string) => api<{ id: string }>('/conversations', { method: 'POST', body: JSON.stringify({ contextType, contextId, body }) }),
    onSuccess: async (result) => {
      await client.invalidateQueries({ queryKey: ['conversations'] });
      setDraft('');setOpen(false);
      navigate('/account/messages/' + result.id);
    },
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : 'The message was not sent.'),
  });
  const returnTo = location.pathname + location.search;
  if (!account) return <Link className="seller-message-link" to={'/login?returnTo=' + encodeURIComponent(returnTo)}>Message the seller</Link>;
  return (
    <>
      <button type="button" className="seller-message-link" onClick={() => { setError(''); send.reset(); setOpen(true); }}>Message the seller</button>
      <dialog ref={dialog} className="seller-compose-dialog" aria-labelledby={title} onCancel={e=>{e.preventDefault();if(!send.isPending)setOpen(false)}}>
        <header className="seller-compose-head"><span className="seller-compose-icon"><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M4 4h16v13H9l-5 4V4Z"/><path d="M8 8h8m-8 4h5"/></svg></span><button type="button" className="seller-compose-close" aria-label="Close message" disabled={send.isPending} onClick={()=>setOpen(false)}>×</button><h2 id={title}>Message the seller</h2><p>Start a new conversation about this {contextType==='listing'?'animal':contextType==='product'?'product':'order'}.</p></header>
        <form onSubmit={e=>{e.preventDefault();if(!draft.trim()||send.isPending)return;setError('');send.mutate(draft.trim())}}>
          <div className="seller-compose-body"><div className="seller-compose-context"><span>{contextType==='order'?'Order enquiry':contextType==='listing'?'Animal enquiry':'Product enquiry'}</span><small>Linked to this {contextType==='listing'?'listing':contextType}</small></div><label className="seller-compose-field"><span>Your message</span><textarea autoFocus name="body" required maxLength={4000} rows={5} value={draft} disabled={send.isPending} placeholder="How can the seller help you?" onChange={e=>{setDraft(e.target.value);setError('')}}/></label><div className="seller-compose-meta"><span>Keep conversations on Loving Hearts Pet.</span><small>{draft.length}/4000</small></div>{error&&<p role="alert" className="care-editor-error">{error}</p>}</div>
          <footer className="seller-compose-footer"><Button type="button" tone="ghost" disabled={send.isPending} onClick={()=>setOpen(false)}>Cancel</Button><Button type="submit" pending={send.isPending} disabled={!draft.trim()}>Send message <ArrowIcon /></Button></footer>
        </form>
      </dialog>
    </>
  );
}
