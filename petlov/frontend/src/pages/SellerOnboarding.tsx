import {useState} from 'react';
import {Link} from 'react-router-dom';
import {Select} from '../components/Select';
import {Button} from '../components/ui';
import {AccountIcon} from '../layouts/CustomerAccountLayout';
type Country={code:string;name:string};
const types=[
 {value:'seller',name:'Individual',description:'Find a new home for an animal you own.',icon:'animals'},
 {value:'breeder',name:'Breeder',description:'List animals from your breeding business.',icon:'overview'},
 {value:'shelter',name:'Shelter or rescue',description:'Help animals find suitable homes.',icon:'saved'}
];
export function SellerOnboarding({displayName,country,countries,loading,failed,pending,error,onRetry,onCreate}:{displayName:string;country:string;countries:Country[];loading:boolean;failed:boolean;pending:boolean;error:string;onRetry:()=>void;onCreate:(f:FormData)=>void}){
 const [kind,setKind]=useState('seller');
 const [name,setName]=useState(displayName);
 const [businessName,setBusinessName]=useState('');
 const [location,setLocation]=useState(country);
 const [city,setCity]=useState('');
 const [agreed,setAgreed]=useState(false);
 return <div className="seller-onboard">
  <section className="pet-panel seller-onboard-main">
   <div className="seller-onboard-heading"><span className="seller-onboard-icon"><AccountIcon name="animals"/></span><div><h2>Set up your seller profile</h2><p>Start with a few details about yourself. Your existing account stays the same.</p></div></div>
   <form onSubmit={e=>{e.preventDefault();if(pending||!agreed||!location)return;onCreate(new FormData(e.currentTarget))}}>
    <fieldset disabled={pending}>
     <legend>How are you selling?</legend>
     <div className="seller-type-options">{types.map(t=><label className={'seller-type-option '+(kind===t.value?'selected':'')} key={t.value}><input type="radio" name="kind" value={t.value} checked={kind===t.value} onChange={()=>setKind(t.value)}/><AccountIcon name={t.icon}/><strong>{t.name}</strong><span>{t.description}</span></label>)}</div>
     <div className="seller-onboard-fields">
      <label className="seller-field"><span>{kind==='seller'?'Public seller name':kind==='breeder'?'Breeding business name':'Shelter or rescue name'}</span><input name="name" autoComplete="off" required minLength={2} maxLength={160} value={kind==='seller'?name:businessName} onChange={e=>kind==='seller'?setName(e.target.value):setBusinessName(e.target.value)}/><small>This name will appear on your published listings.</small></label>
      <div className="seller-form-grid"><div className="seller-field"><span>Country</span><Select aria-label="Country" name="countryCode" value={location} onChange={e=>{setLocation(e.target.value);setCity('')}} required searchable flags loading={loading} disabled={pending||failed} placeholder="Choose country" options={countries.map(c=>({value:c.code,label:c.name}))}/>{failed&&<button type="button" className="support-link" onClick={onRetry}>Reload countries</button>}</div><label className="seller-field"><span>City</span><input name="city" autoComplete="address-level2" required maxLength={120} placeholder="Where the animal is located" value={city} onChange={e=>setCity(e.target.value)}/></label></div>
      {kind!=='seller'&&<label className="seller-field"><span>About your organization <small>(optional)</small></span><textarea name="description" maxLength={2000} rows={3} placeholder="Tell buyers a little about your organization."/></label>}
     </div>
     <label className="seller-onboard-consent"><input type="checkbox" required checked={agreed} onChange={e=>setAgreed(e.target.checked)}/><span>I agree to Loving Hearts Pet's <Link to="/terms" target="_blank">terms</Link> and <Link to="/welfare" target="_blank">animal welfare guidelines</Link>.</span></label>
    </fieldset>
    {error&&<p role="alert" className="seller-onboard-error">{error}</p>}
    <div className="seller-onboard-footer"><small>You can keep shopping and managing your animals as usual.</small><Button type="submit" pending={pending} disabled={!agreed||!location||loading||failed}>Create seller profile →</Button></div>
   </form>
  </section>
  <aside className="pet-panel seller-onboard-guide"><h2>What happens next</h2><div className="seller-onboard-steps">{[['Create your profile','Choose how you sell and where you are based.'],['Prepare your listing','Add accurate animal details, a photograph and asking price.'],['Submit for review','Once approved, publish your listing on the marketplace.']].map(([title,desc],i)=><div key={title}><span>{i+1}</span><div><strong>{title}</strong><p>{desc}</p></div></div>)}</div><div className="seller-onboard-help"><AccountIcon name="help"/><div><strong>Need assistance?</strong><p><Link to="/account/help">Browse the Help Centre</Link> or <Link to="/account/support">contact support</Link>.</p></div></div></aside>
 </div>
}
