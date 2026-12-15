import { useState, useEffect } from 'react';
import { Link, NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { PetlovLogo } from '../components/PetlovLogo';
import { SectionLoader, ArrowIcon } from '../components/ui';
import { Select } from '../components/Select';
import { shopLinks, serviceLinks } from '../data/imagery';
import { Suspense } from 'react';
import { useSession } from '../providers/AppProviders';

export function SiteLayout() {
  const { account, ready, country, setCountry } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [menu, setMenu] = useState<'explore' | 'care' | 'mobile' | null>(null);
  useEffect(() => { setMenu(null); }, [location.pathname, location.search]);
  useEffect(() => { const close = (e: KeyboardEvent) => { if(e.key === 'Escape') setMenu(null); }; window.addEventListener('keydown',close); return () => window.removeEventListener('keydown',close); }, []);
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api<{ slug: string; name: string }[]>('/taxonomy/categories') });
  const countries = useQuery({ queryKey: ['countries'], queryFn: () => api<{ code: string; name: string }[]>('/countries') });
  const cart = useQuery({
    queryKey: ['cart',account?.id],
    enabled: Boolean(account),
    queryFn: () => api<{ items: { quantity: number }[] }>('/cart'),
  });

  const saved = useQuery({ queryKey: ['saved', account?.id], enabled: Boolean(account), queryFn: () => api<unknown[]>('/me/saved') });
  const savedCount = account ? saved.data?.length : undefined;
  const basketCount = account ? cart.data?.items.reduce((total, item) => total + Number(item.quantity || 0), 0) : undefined;

  if (['/login','/register','/forgot','/reset','/verify','/verify-email','/reset-password'].includes(location.pathname)) {
    return <main id="content" className="auth-shell"><Suspense fallback={<SectionLoader label="Opening your account" />}><Outlet /></Suspense></main>;
  }
  return (
    <div className="shell">
      <a className="skip" href="#content">Skip to content</a>
      <header className="site-header">
        <div className="brand-strip"><span>For the love of every animal</span><Link to="/trust">Our commitment to care <ArrowIcon /></Link></div><div className="header-bar">
          <button className="menu-toggle" type="button" aria-expanded={menu === 'mobile'} onClick={() => setMenu(menu === 'mobile' ? null : 'mobile')} aria-label="Toggle navigation"><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 7h18M3 12h18M3 17h18"/></svg></button>
          <PetlovLogo />
          <nav className="primary" aria-label="Primary">
            <button type="button" aria-expanded={menu === 'explore'} onClick={() => setMenu(menu === 'explore' ? null : 'explore')}>Explore animals</button>
            <NavLink to="/shop" onClick={() => setMenu(null)}>Shop</NavLink>
            <NavLink to="/donate" onClick={() => setMenu(null)}>Donate</NavLink>
            <button type="button" aria-expanded={menu === 'care'} onClick={() => setMenu(menu === 'care' ? null : 'care')}>Care & services</button>
            <NavLink to="/adoption" onClick={() => setMenu(null)}>Adoption</NavLink>
          </nav>
          <form className="header-search" role="search" onSubmit={(event) => { event.preventDefault(); navigate(`/search?q=${encodeURIComponent(String(new FormData(event.currentTarget).get('q') || ''))}`); }}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input id="q" name="q" aria-label="Search" placeholder="Find something..." />
          </form>
          <Select
            className="header-country"
            aria-label="Country for browsing"
            flags
            searchable
            loading={countries.isLoading}
            value={country}
            onChange={(event) => setCountry(event.target.value)}
            options={[{ value: '', label: 'All countries' }, ...(countries.data || []).map((item) => ({ value: item.code, label: item.name }))]}
          />
          <Link className="header-icon" to="/saved" aria-label={savedCount === undefined ? "Saved items" : `Saved items, ${savedCount}`}><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M12 20S3 15 3 8a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 7-9 12-9 12Z"/></svg>{savedCount !== undefined && <span key={savedCount} className="header-count" aria-hidden="true">{savedCount > 99 ? "99+" : savedCount}</span>}</Link>
          {ready ? (account ? <Link to="/account">Account</Link> : <Link to="/login">Sign in</Link>) : <span>Account</span>}
          <Link className="bag" aria-label={basketCount === undefined ? "Basket" : `Basket, ${basketCount} items`} to="/account/cart"><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 4h2l3 12h11l2-9H6M9 21h.01M18 21h.01"/></svg>{basketCount !== undefined && <span key={basketCount} className="header-count" aria-hidden="true">{basketCount > 99 ? "99+" : basketCount}</span>}</Link>
        </div>
        {menu === 'explore' ? (
          <div className="mega">
            <div className="mega-inner">
              {(categories.data || []).map((category) => <Link key={category.slug} to={`/species/${category.slug}`} onClick={() => setMenu(null)}>{category.name}</Link>)}
              {categories.isLoading ? <SectionLoader label="Loading species" /> : null}
            </div>
          </div>
        ) : null}
        {menu === 'care' ? (
          <div className="mega">
            <div className="mega-inner">
              {serviceLinks.map(([key, label]) => <Link key={key} to={`/services/${key}`} onClick={() => setMenu(null)}>{label}</Link>)}
              {shopLinks.map(([slug, label]) => <Link key={slug} to={`/shop?category=${slug}`} onClick={() => setMenu(null)}>{label}</Link>)}
              <Link to="/guides" onClick={() => setMenu(null)}>Care guides</Link>
            </div>
          </div>
        ) : null}
        <div className={menu === 'mobile' ? 'nav-sheet open' : 'nav-sheet'}>
          <div className="nav-sheet-inner">
            <Link to="/animals" onClick={() => setMenu(null)}>Explore animals</Link>
            <Link to="/shop" onClick={() => setMenu(null)}>Shop</Link>
            <Link to="/donate" onClick={() => setMenu(null)}>Donate</Link>
            <Link to="/services" onClick={() => setMenu(null)}>Care and services</Link>
            <Link to="/adoption" onClick={() => setMenu(null)}>Adoption</Link>
            <Link to="/search" onClick={() => setMenu(null)}>Search</Link>
            <Link to="/saved" onClick={() => setMenu(null)}>Saved</Link>
            <Link to={account ? '/account' : '/login'} onClick={() => setMenu(null)}>{account ? 'Account' : 'Sign in'}</Link>
          </div>
        </div>
      </header>
      <main id="content" className={location.pathname === "/" ? "page home-page" : "page"}>
        <Suspense fallback={<SectionLoader label="Opening this page" />}>
          <div className="route-stage" key={location.pathname}><Outlet /></div>
        </Suspense>
      </main>
      <footer className="footer">
        <div className="footer-inner">
          <div className="footer-brand">
            <PetlovLogo tone="light" />
            <p>Find a companion. Care for them well.</p>
          </div>
          <nav className="footer-links" aria-label="Footer">
            <Link to="/animals">Animals</Link>
            <Link to="/shop">Shop</Link>
            <Link to="/donate">Donate</Link>
            <Link to="/services">Services</Link>
            <Link to="/adoption">Adoption</Link>
            <Link to="/help">Help</Link>
            <Link to="/sell">Sell on Loving Hearts Pet</Link>
          </nav>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Loving Hearts Pet</span>
          <nav aria-label="Legal">
            <Link to="/terms">Terms</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/cookies">Cookies</Link>
            <Link to="/trust">Trust & safety</Link>
            <Link to="/refunds">Returns</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
