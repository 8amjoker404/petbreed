import {useEffect} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {policies} from './legalPolicies';
export function LegalCentre(){
 const {pathname,hash}=useLocation();const slug=pathname.slice(1);const policy=policies[slug];
 useEffect(()=>{if(hash){const id=hash.slice(1);requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:'start'}))}},[pathname,hash]);
 if(!policy)return null;
 return <div className="legal-centre"><header className="legal-head"><div><span>Loving Hearts Pet / Legal Centre</span><h1>{policy.title}</h1><p>{policy.intro}</p></div><button type="button" onClick={()=>window.print()}>Print policy</button></header><div className="legal-layout"><aside className="legal-sidebar"><nav aria-label="Legal policies"><h2>Legal policies</h2>{Object.entries(policies).map(([key,p])=><Link key={key} to={'/'+key} aria-current={key===slug?'page':undefined}>{p.title}</Link>)}</nav><nav className="legal-toc" aria-label="On this page"><h2>On this page</h2>{policy.sections.map(([heading],i)=><a key={heading} href={'#section-'+(i+1)}>{i+1}. {heading}</a>)}</nav></aside><article className="legal-document"><div className="legal-notice"><strong>Important information</strong><p>Applicable statutory rights and local legal requirements take precedence over these policies.</p></div>{policy.sections.map(([heading,body],i)=><section key={heading} id={'section-'+(i+1)}><h2><span>{String(i+1).padStart(2,'0')}</span>{heading}</h2><p>{body}</p></section>)}<footer><h2>Questions about this policy?</h2><p>Contact Loving Hearts Pet through your account for assistance.</p><Link to="/account/support">Contact support →</Link></footer></article></div></div>
}
