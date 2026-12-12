import {useState} from 'react';
import credits from '../../public/media/supplies/credits.json';
type Credit={src:string;source:string;license:string;licenseUrl:string;author:string};
type Photo={src:string;source?:string|null;license?:string|null;licenseUrl?:string|null;author?:string|null};
const photos=credits as Record<string,Credit>;
function reference(slug:string,name:string){
 if(!slug.startsWith('sample-care-'))return undefined;
 const n=name.toLowerCase();
 if(n.includes('litter'))return photos.litter;
 if(n.includes('carrier')||n.includes('travel restraint'))return photos.carrier;
 if(n.includes('collar')||n.includes('lead'))return photos.lead;
 if(n.includes('sleeping')||n.includes('resting bed'))return photos.bed;
 if(n.includes('filter'))return photos.filter;
 if(/rabbit/.test(n)&&/housing|shelter|enclosure/.test(n))return photos.hutch;
 if(/dog|beagle|collie|boxer|dachshund|retriever|shih tzu|bulldog/.test(n)&&n.includes('food'))return photos['dog-food'];
 return undefined;
}
export function SupplyPhoto({slug,name,detail=false,photo}:{slug:string;name:string;detail?:boolean;photo?:Photo|null}){
 const credit=photo?.src?photo:reference(slug,name);const [failed,setFailed]=useState(false);
 return <div className="supply-photo"><div className="supply-photo-frame">{credit?.src&&!failed?<img src={credit.src} alt={name} loading={detail?'eager':'lazy'} onError={()=>setFailed(true)}/>:<div className="supply-photo-empty"><svg viewBox="0 0 32 32" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="1.4"><rect x="5" y="6" width="22" height="20" rx="3"/><circle cx="12" cy="13" r="2"/><path d="m5 23 7-7 5 5 4-4 6 6"/></svg><small>Photograph not available</small></div>}</div>{detail&&credit?.src&&!failed&&credit.source?<small className="supply-credit">Photo: {credit.author||'Wikimedia Commons'} · <a href={credit.source} target="_blank" rel="noreferrer">Source</a>{credit.license?<> · <a href={credit.licenseUrl||credit.source} target="_blank" rel="noreferrer">{credit.license}</a></>:null}</small>:null}</div>
}
