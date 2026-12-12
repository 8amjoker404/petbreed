import {createContext,useCallback,useContext,useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
type Options={title:string;description?:string;confirmLabel:string;cancelLabel?:string;tone?:'neutral'|'danger';field?:{label:string;placeholder?:string;maxLength?:number;multiline?:boolean}};
type Props=Options&{open:boolean;pending?:boolean;error?:string;disabled?:boolean;children?:ReactNode;onCancel:()=>void;onConfirm:()=>void};
export function ConfirmModal({open,title,description,confirmLabel,cancelLabel='Cancel',tone='neutral',pending=false,error,disabled,children,onCancel,onConfirm}:Props){
 const ref=useRef<HTMLDialogElement>(null),cancel=useRef<HTMLButtonElement>(null),lock=useRef(false);
 const titleId=useId(),descId=useId();
 useEffect(()=>{const el=ref.current;if(!el)return;const prior=document.activeElement instanceof HTMLElement?document.activeElement:null;if(open&&!el.open){lock.current=false;el.showModal();cancel.current?.focus()}return()=>{if(el.open)el.close();if(open&&prior?.isConnected)prior.focus()}},[open]);
 useEffect(()=>{if(!pending)lock.current=false},[pending,error]);
 function submit(){if(lock.current||pending||disabled)return;lock.current=true;onConfirm()}
 return createPortal(<dialog ref={ref} className={'petlov-confirm-modal '+(tone==='danger'?'is-danger':'')} aria-labelledby={titleId} aria-describedby={description?descId:undefined} onCancel={e=>{e.preventDefault();if(!pending&&!lock.current)onCancel()}}>
 <header className="petlov-confirm-header"><span className="petlov-confirm-symbol"><svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{tone==='danger'?<><path d="M10.3 4.4 2.8 18a1.6 1.6 0 0 0 1.4 2.4h15.6a1.6 1.6 0 0 0 1.4-2.4L13.7 4.4a1.9 1.9 0 0 0-3.4 0Z"/><path d="M12 9v4m0 3h.01"/></>:<><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></>}</svg></span><button type="button" className="petlov-confirm-close" aria-label="Close confirmation" disabled={pending} onClick={onCancel}>×</button></header>
 <div className="petlov-confirm-body"><h2 id={titleId}>{title}</h2>{description&&<p id={descId}>{description}</p>}{children}{error&&<p className="petlov-confirm-error" role="alert">{error}</p>}</div>
 <footer className="petlov-confirm-footer"><button ref={cancel} type="button" className="btn ghost" disabled={pending} onClick={onCancel}>{cancelLabel}</button><button type="button" className="btn petlov-confirm-action" disabled={pending||disabled} aria-busy={pending||undefined} onClick={submit}>{pending?<><span className="petlov-confirm-spinner" aria-hidden="true"/>Processing…</>:confirmLabel}</button></footer>
 </dialog>,document.body)
}
type Request=Options&{run:(value:string)=>unknown|Promise<unknown>};
type OpenConfirmation=(options:Options,run:Request['run'])=>void;
const Context=createContext<OpenConfirmation|null>(null);
export function ConfirmationProvider({children}:{children:ReactNode}){
 const [request,setRequest]=useState<Request|null>(null),[value,setValue]=useState(''),[pending,setPending]=useState(false),[error,setError]=useState('');
 const active=useRef<Request|null>(null),running=useRef(false);
 const open=useCallback<OpenConfirmation>((options,run)=>{if(active.current)return;const next={...options,run};active.current=next;setRequest(next);setValue('');setError('')},[]);
 function close(){if(running.current)return;active.current=null;setRequest(null);setError('')}
 async function perform(){const current=active.current;if(!current||running.current||current.field&&!value.trim())return;running.current=true;setPending(true);setError('');try{await current.run(value.trim());active.current=null;setRequest(null)}catch(e){setError(e instanceof Error?e.message:'That action could not be completed. Try again.')}finally{running.current=false;setPending(false)}}
 return <Context.Provider value={open}>{children}{request&&<ConfirmModal {...request} open pending={pending} error={error} disabled={!!request.field&&!value.trim()} onCancel={close} onConfirm={()=>void perform()}>{request.field&&<label className="petlov-confirm-field"><span>{request.field.label}</span>{request.field.multiline?<textarea rows={4} maxLength={request.field.maxLength||2000} placeholder={request.field.placeholder} disabled={pending} value={value} onChange={e=>setValue(e.target.value)}/>:<input maxLength={request.field.maxLength||2000} placeholder={request.field.placeholder} disabled={pending} value={value} onChange={e=>setValue(e.target.value)}/>}</label>}</ConfirmModal>}</Context.Provider>
}
export function useConfirmation(){const open=useContext(Context);if(!open)throw Error('Confirmation provider is unavailable.');return open}
