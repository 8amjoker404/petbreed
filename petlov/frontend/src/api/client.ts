export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;

  constructor(status: number, code: string, message: string, details: unknown = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const portal = /^\/admin(?:\/|$)/.test(window.location.pathname) ? 'admin' : 'customer';
let accessToken = '';
let refreshing:Promise<boolean>|null=null;

export function setAccessToken(token: string) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

const base = import.meta.env.VITE_API_URL || '/api/v1';

async function request<T>(path: string, options: RequestInit = {}, retry = true, binary = false): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('x-petlov-client', 'web');
  headers.set('x-petlov-portal',portal);
  if (options.body && !(options.body instanceof FormData)) headers.set('content-type', 'application/json');
  const independentAuth = (options.method || 'GET').toUpperCase() === 'POST' && ['/auth/login','/auth/mfa','/auth/refresh'].includes(path);
  if (independentAuth) headers.delete('authorization');
  else if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);
  const response = await fetch(`${base}${path}`, { ...options, headers, credentials: 'include', signal: options.signal || AbortSignal.timeout(15000) });
  if (response.status === 401 && retry && !path.startsWith('/auth/') && (await response.clone().json().catch(()=>({}))).error?.code !== 'reauthentication_required') {
    if(!refreshing)refreshing=(async()=>{
      const refreshed=await fetch(`${base}/auth/refresh`,{method:'POST',headers:{'x-petlov-client':'web','x-petlov-portal':portal},credentials:'include',signal:AbortSignal.timeout(15000)});
      if(!refreshed.ok || refreshed.status===204)return false;
      const data=await refreshed.json();
      accessToken=data.accessToken;
      return true;
    })().finally(()=>{refreshing=null});
    if(await refreshing)return request<T>(path,options,false,binary);
  }
  if (response.status === 204) return null as T;
  if (binary && response.ok) return await response.blob() as T;
  const raw = await response.text();
  let data: any = null;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      if (response.ok) {
        throw new ApiError(502, 'invalid_response', 'The server returned an unexpected response.');
      }
      data = {};
    }
  } else {
    data = {};
  }
  if (!response.ok) {
    const error = data.error || {};
    throw new ApiError(response.status, error.code || 'request_failed', error.message || 'The request could not be completed.', error.details ?? null);
  }
  return data as T;
}

export function api<T>(path:string,options:RequestInit={},retry=true){return request<T>(path,options,retry)}
export function apiBlob(path:string,options:RequestInit={}){return request<Blob>(path,{...options,cache:"no-store"},true,true)}
