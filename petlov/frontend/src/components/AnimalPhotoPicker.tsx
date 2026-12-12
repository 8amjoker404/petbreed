import {useEffect,useId,useRef,useState} from 'react';
import {Button} from './ui';

const types=['image/jpeg','image/png','image/webp'];
const maxBytes=8*1024*1024;
function PhotoIcon({upload=false}:{upload?:boolean}){
 return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{upload?<><path d="M12 16V4m-5 5 5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></>:<><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 17 5-5 4 4 4-5 5 6"/></>}</svg>;
}
export function AnimalPhotoPicker({file,onChange,disabled=false,allowPdf=false}:{file:File|null;onChange:(file:File|null)=>void;disabled?:boolean;allowPdf?:boolean}){
 const input=useRef<HTMLInputElement>(null);const accepted=allowPdf?[...types,'application/pdf']:types;const noun=allowPdf?'document':'photograph';
 const [preview,setPreview]=useState('');const [error,setError]=useState('');const [dragging,setDragging]=useState(false);const [checking,setChecking]=useState(false);
 const token=useRef(0);const help=useId();
 useEffect(()=>{if(!file){setPreview('');return;}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file]);
 useEffect(()=>()=>{token.current++},[]);
 async function choose(candidate?:File){
  if(!candidate||disabled)return;
  const request=++token.current;setError('');setChecking(false);
  if(!accepted.includes(candidate.type)){setError(allowPdf?'Choose a PDF, JPEG, PNG or WebP file.':'Choose a JPEG, PNG or WebP image.');return;}
  if(!candidate.size||candidate.size>maxBytes){setError('Choose a file no larger than 8 MB.');return;}
  setChecking(true);const url=URL.createObjectURL(candidate);
  try{if(candidate.type==='application/pdf'){const signature=await candidate.slice(0,5).text();if(signature!=='%PDF-')throw new Error('invalid PDF')}else{const image=new Image();image.src=url;await image.decode();}if(request===token.current)onChange(candidate);}
  catch{if(request===token.current)setError('This file could not be opened. Choose another '+noun+'.');}
  finally{URL.revokeObjectURL(url);if(request===token.current)setChecking(false);}
 }
 return <div className="animal-photo-picker" aria-busy={checking}>
  <input ref={input} type="file" accept={accepted.join(',')} aria-label={allowPdf?'Choose medical document':'Choose animal photograph'} className="animal-photo-input" tabIndex={-1} disabled={disabled} onChange={e=>{void choose(e.currentTarget.files?.[0]);e.currentTarget.value=''}}/>
  {file&&preview?<div className="animal-photo-selection">{file.type==='application/pdf'?<div className="care-pdf-preview"><span>PDF</span><strong>Document selected</strong></div>:<div className="animal-photo-preview"><img src={preview} alt="Selected image preview"/><span className="animal-photo-preview-label">Preview</span></div>}<div className="animal-photo-file"><span className="animal-photo-file-icon"><PhotoIcon/></span><div className="animal-photo-file-info"><strong>{file.name}</strong><small>{file.size>=1024*1024?(file.size/(1024*1024)).toFixed(1)+' MB':Math.ceil(file.size/1024)+' KB'} · Ready to upload</small></div><button type="button" aria-label={'Remove selected '+noun} className="animal-photo-icon-button" disabled={disabled||checking} onClick={()=>{token.current++;setError('');onChange(null)}}>×</button></div><button className="animal-photo-change" type="button" disabled={disabled||checking} onClick={()=>input.current?.click()}>Choose another {allowPdf?'file':'photo'}</button></div>:<button type="button" disabled={disabled||checking} className={'animal-photo-dropzone'+(dragging?' is-dragging':'')} aria-describedby={help} onClick={()=>input.current?.click()} onDragOver={e=>{e.preventDefault();if(!disabled)setDragging(true)}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);if(!disabled)void choose(e.dataTransfer.files[0])}}><span className="animal-photo-upload-icon"><PhotoIcon upload/></span><strong>{checking?'Checking file…':allowPdf?'Drop a document here':'Click to browse or drop a photo'}</strong><span>{allowPdf?'Medical records, receipts or veterinary documents.':'Choose a clear photograph of your companion.'}</span><span className="animal-photo-browse">Browse files</span></button>}
  <p id={help} className="animal-photo-help">{allowPdf?'PDF, JPEG, PNG or WebP':'JPEG, PNG or WebP'} · Up to 8 MB</p>
  {error&&<p className="animal-photo-error" role="alert">{error}</p>}
 </div>;
}
export function AnimalPhotoDialog({open,name,file,onChange,onClose,onSave,pending,error}:{open:boolean;name:string;file:File|null;onChange:(file:File|null)=>void;onClose:()=>void;onSave:()=>void;pending:boolean;error?:string}){
 const dialog=useRef<HTMLDialogElement>(null);const title=useId();
 useEffect(()=>{const el=dialog.current;if(!el)return;if(open&&!el.open)el.showModal();if(!open&&el.open)el.close()},[open]);
 return <dialog ref={dialog} className="animal-photo-dialog" aria-labelledby={title} onCancel={e=>{e.preventDefault();if(!pending)onClose()}}><header className="animal-photo-dialog-head"><span className="animal-photo-header-icon"><PhotoIcon/></span><button type="button" className="animal-photo-icon-button" aria-label="Close photo editor" disabled={pending} onClick={onClose}>×</button><div><h2 id={title}>Profile photograph</h2><p>Add a personal touch to {name}'s care profile.</p></div></header>{open&&<form className="animal-photo-form" onSubmit={e=>{e.preventDefault();if(file&&!pending)onSave()}}><AnimalPhotoPicker file={file} onChange={onChange} disabled={pending}/>{error&&<p role="alert" className="animal-photo-error">{error}</p>}<footer className="animal-photo-dialog-footer"><Button type="button" tone="ghost" disabled={pending} onClick={onClose}>Cancel</Button><Button type="submit" disabled={!file} pending={pending}>{pending?'Uploading photograph…':'Save photograph'}</Button></footer></form>}</dialog>;
}
