import {useState} from 'react';
import {Navigate,useNavigate} from 'react-router-dom';
import {useMutation} from '@tanstack/react-query';
import {api,ApiError} from '../api/client';
import {useSession,type Account} from '../providers/AppProviders';
import {PetlovLogo} from '../components/PetlovLogo';
import {Button} from '../components/ui';
type Result={accessToken:string;user:Account;mfaRequired?:boolean;mfaToken?:string};
export function AdminLogin(){
 const {account,setAccount}=useSession();const navigate=useNavigate();const [mfa,setMfa]=useState('');const [error,setError]=useState('');
 const login=useMutation({mutationFn:(body:Record<string,string>)=>api<Result>(mfa?'/auth/mfa':'/auth/login',{method:'POST',body:JSON.stringify(body)}),onSuccess:r=>{if(r.mfaRequired&&r.mfaToken){setMfa(r.mfaToken);return}if(!r.user||!r.accessToken){setError('Unable to sign in.');return}setAccount(r.user,r.accessToken);navigate('/admin',{replace:true})},onError:e=>setError(e instanceof ApiError?e.code==='wrong_portal'?'Your session belongs to a different portal. Reload this page and sign in again.':e.code==='invalid_credentials'?'The username or password is incorrect.':e.message:e instanceof Error?e.message:'Sign in failed.')});
 if(account&&(account.permissions.includes('*')||account.permissions.includes('admin.access')))return <Navigate to="/admin" replace/>;
 return <main className="admin-login"><section><PetlovLogo/><p className="admin-kicker">ADMINISTRATION</p><h1>{mfa?'Verify your identity':'Administrator sign in'}</h1><p>Access the Loving Hearts Pet operations dashboard.</p><form onSubmit={e=>{e.preventDefault();if(login.isPending)return;setError('');const f=new FormData(e.currentTarget);login.mutate(mfa?{mfaToken:mfa,totpCode:String(f.get('code'))}:{email:String(f.get('email')),password:String(f.get('password'))})}}>{mfa?<label>Authentication code<input name="code" autoComplete="one-time-code" inputMode="numeric" required/></label>:<><label>Administrator username<input name="email" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} disabled={login.isPending} required/></label><label>Password<input name="password" type="password" autoComplete="current-password" disabled={login.isPending} required/></label></>}{error&&<p className="admin-login-error" role="alert">{error}</p>}<Button type="submit" pending={login.isPending}>{login.isPending?(mfa?'Verifying…':'Signing in…'):(mfa?'Verify':'Sign in')}</Button></form>{mfa&&<button onClick={()=>{setMfa('');setError('')}}>Back to sign in</button>}<a href="/">Return to marketplace →</a></section></main>
}
