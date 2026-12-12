import { Link } from 'react-router-dom';
export function Mark({ size = 42, tone = 'dark' }: { size?: number; tone?: 'dark' | 'light' }) {
 return <svg className="mark" width={size} height={size} viewBox="0 0 52 48" style={{color:tone==='light'?'#ffffff':'#203e53'}} aria-hidden="true"><path d="M26 42C18 36 5 27 5 17a11 11 0 0 1 21-5 11 11 0 0 1 21 5c0 10-13 19-21 25Z" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round"/><path d="M15 21c6-7 15-7 22 0M18 29c5-3 11-3 16 0" fill="none" stroke="#648fa8" strokeWidth="3.5" strokeLinecap="round"/></svg>;
}
export function PetlovLogo({ tone = 'dark' }: { tone?: 'dark' | 'light' }) {
 return <Link className={'lockup '+tone} to="/" aria-label="Petlov home"><Mark tone={tone}/><span className="wordmark">petlov<span>.</span></span></Link>;
}
