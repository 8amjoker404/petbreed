import { Link } from 'react-router-dom';
export function Mark({ size = 42, tone = 'dark' }: { size?: number; tone?: 'dark' | 'light' }) {
 return <svg className="mark" width={size} height={size} viewBox="0 0 52 48" style={{color:tone==='light'?'#ffffff':'#203e53'}} aria-hidden="true"><path d="M26 42C18 36 5 27 5 17a11 11 0 0 1 21-5 11 11 0 0 1 21 5c0 10-13 19-21 25Z" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round"/><path d="M26 20c-3 0-4 4-7 7-3 4 1 7 4 6l3-1 3 1c3 1 7-2 4-6-3-3-4-7-7-7M16 17a2.5 3 0 1 0 .01 0M22 12a2.5 3 0 1 0 .01 0M30 12a2.5 3 0 1 0 .01 0M36 17a2.5 3 0 1 0 .01 0" fill="#648fa8"/></svg>;
}
export function PetlovLogo({ tone = 'dark' }: { tone?: 'dark' | 'light' }) {
 return <Link className={'lockup '+tone} to="/" aria-label="Loving Hearts Pet home"><Mark tone={tone}/><span className="wordmark">Loving<br/>Hearts <span>Pet</span></span></Link>;
}
