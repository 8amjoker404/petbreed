import { useLayoutEffect } from 'react';
import {portal} from '../api/client';
import { Outlet, useLocation } from 'react-router-dom';

/**
 * A route transition starts at the destination's beginning, including search
 * parameter changes such as catalogue pagination. Local actions don't change
 * location.key, so saving, adding to basket and opening menus keep scroll.
 */
export function NavigationScroll() {
  const location = useLocation();
  useLayoutEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => { window.history.scrollRestoration = previous; };
  }, []);
  useLayoutEffect(() => {
    // Keep deliberate in-page navigation (care sections, skip links) intact.
    if (location.hash) return;
    const reset = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      document.querySelector<HTMLElement>('.customer-content')?.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    };
    reset();
    // A second frame handles focus scrolling and the browser's layout anchoring after the new route commits.
    let second = 0;
    const first = requestAnimationFrame(() => { reset(); second = requestAnimationFrame(reset); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [location.key, location.hash]);
  const nextPortal=/^\/admin(?:\/|$)/.test(location.pathname)?'admin':'customer';
  useLayoutEffect(()=>{if(nextPortal!==portal)window.location.reload()},[nextPortal]);
  return nextPortal===portal?<Outlet />:null;
}
