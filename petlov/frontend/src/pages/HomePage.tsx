import { useState, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { AnimalCard, ProductCard, type ListingCardData } from '../components/cards';
import { Skeleton, SectionLoader, ArrowIcon } from '../components/ui';
import { discovery, serviceLinks } from '../data/imagery';
import { useSession } from '../providers/AppProviders';

type Product = { slug: string; name: string; category: string; price: string | null; currency: string };

export function HomePage() {
  const { country, setCountry } = useSession();
  const [active, setActive] = useState(0);
  const [visible, setVisible] = useState(!document.hidden);
  const [inViewport, setInViewport] = useState(true);
  const heroRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', update);
    const observer = new IntersectionObserver(([entry]) => setInViewport(entry.isIntersecting), { threshold: .1 });
    if (heroRef.current) observer.observe(heroRef.current);
    return () => { document.removeEventListener('visibilitychange', update); observer.disconnect(); };
  }, []);
  const homeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el=homeRef.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
      if(entry.isIntersecting){entry.target.classList.add('in-view');observer.unobserve(entry.target);}
    }),{threshold:.08});
    el.querySelectorAll('.section').forEach(section=>observer.observe(section));
    return ()=>observer.disconnect();
  },[]);
  const slides = [
    {label:'Find a companion', title:'Find a companion. Make a connection.', description:'Discover animals, shop their essentials and find the care they need, all in one place.', image:'/media/catalogue/golden-retriever-1.jpg', href:'/animals', action:'Explore animals'},
    {label:'Meet cats', title:'Find a friend for life.', description:'Explore cats and discover the care and essentials they need.', image:'/media/catalogue/cat-1.jpg', href:'/species/cats', action:'Explore cats'},
    {label:'Small companions', title:'Small companions. Big personalities.', description:'Discover rabbits and other small animals, and prepare a home where they can thrive.', image:'/media/catalogue/rabbit-1.jpg', href:'/species/rabbits', action:'Explore small animals'},
    {label:'Shop essentials', title:'Everyday essentials, thoughtfully chosen.', description:'Find food, comfort and everyday supplies for the animals you love.', image:'/media/catalogue/golden-retriever-2.jpg', href:'/shop', action:'Explore the shop'},
    {label:'Care & services', title:'Care for every stage of life.', description:'Explore veterinary care, grooming, training and more.', image:'/media/services/unsplash/veterinary.jpg', href:'/services', action:'Find care'}
  ];
  const slide=slides[active];
  const slideCount=slides.length;
  useEffect(() => {
    if(!visible || !inViewport) return;
    const timer=window.setTimeout(()=>setActive(i=>(i+1)%slideCount),6000);
    return ()=>window.clearTimeout(timer);
  },[active,visible,inViewport,slideCount]);
  const listings = useQuery({
    queryKey: ['listings', 'home', country],
    queryFn: async () => {
      const rows = await api<ListingCardData[]>(`/listings?limit=6${country ? `&country=${encodeURIComponent(country)}` : ''}`);
      if (!Array.isArray(rows)) throw new Error('Listings response was invalid.');
      return rows;
    },
  });
  const products = useQuery({
    queryKey: ['products', 'home'],
    queryFn: async () => {
      const rows = await api<Product[]>('/products?limit=4');
      if (!Array.isArray(rows)) throw new Error('Products response was invalid.');
      return rows;
    },
  });
  const listingRows = Array.isArray(listings.data) ? listings.data : [];
  const productRows = Array.isArray(products.data) ? products.data : [];

  return (
    <div className="home-editorial" ref={homeRef}>
      <section className="petlov-hero immersive-hero" ref={heroRef} aria-label="Featured Loving Hearts Pet collections" aria-roledescription="carousel">
        <div className="immersive-background" aria-hidden="true">{slides.map((item,i)=><div key={item.label} className={i===active?'immersive-frame active':'immersive-frame'} style={{backgroundImage: `url("${item.image}")`}}><img src={item.image} alt="" fetchPriority={i===0?'high':'low'} /></div>)}</div>
        <div className="immersive-shade" aria-hidden="true"/>
        <div className="immersive-copy" key={slide.title}>
          <h1>{slide.title}</h1><p>{slide.description}</p>
          <div className="actions"><Link className="btn" to={slide.href}>{slide.action} <ArrowIcon /></Link><Link className="btn ghost" to="/species">Browse species</Link></div>
        </div>
        <div className="immersive-controls" aria-label="Slideshow controls">
          <button type="button" aria-label="Previous collection" onClick={()=>setActive(i=>(i+slideCount-1)%slideCount)}>&#8592;</button>
          <div className="immersive-dots">{slides.map((item,i)=><button type="button" key={item.label} aria-label={item.label} aria-pressed={i===active} onClick={()=>setActive(i)}><span/></button>)}</div>
          <button type="button" aria-label="Next collection" onClick={()=>setActive(i=>(i+1)%slideCount)}>&#8594;</button>
        </div>
      </section>
      <nav className="home-paths" aria-label="Explore Loving Hearts Pet">
        {[
          ['01','Find a companion','Explore species','/species'],
          ['02','Everyday essentials','Browse the shop','/shop'],
          ['03','Care for life','Discover services','/services'],
          ['04','A second chance','Explore adoption','/adoption']
        ].map(([number,title,description,url])=><Link key={url} to={url}><small>{number}</small><div><strong>{title}</strong><span>{description}</span></div><b aria-hidden="true"><ArrowIcon /></b></Link>)}
      </nav>

      <section className="section discovery-section">
        <div className="section-head">
          <div><span className="editorial-label">THE ANIMAL KINGDOM</span><h2 className="section-title">Find a kind of companion</h2><p>Big, small, feathered or furry. Discover the animal that fits your life.</p></div>
          <Link to="/species">All species</Link>
        </div>
        <div className="discover">
          {discovery.map((item) => (
            <Link className={item.lead ? 'tile lead' : 'tile'} key={item.name} to={item.href}>
              <img src={item.image} alt={item.alt} width={1200} height={900} loading="eager" />
              <span>{item.name}<b aria-hidden="true"><ArrowIcon /></b></span>
            </Link>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2 className="section-title">Companions</h2>
          <Link to="/animals">Browse animals</Link>
        </div>
        {listings.isLoading ? <div className="cards" role="status" aria-label="Loading animals"><SectionLoader label="Finding companions"/>{Array.from({length:6},(_,i)=><Skeleton key={i} kind="card" />)}</div> : null}
        {listings.isError ? <p className="empty">Animals are temporarily unavailable. <button onClick={()=>void listings.refetch()}>Try again</button></p> : null}
        {!listings.isLoading && !listings.isError && listingRows.length === 0 ? (
          <p className="empty">{country
            ? <>No companions are listed for this country yet. <button type="button" className="clear-search" onClick={() => setCountry('')}>Show all countries</button> or explore the species directory.</>
            : <>New companions will appear here as their listings become available. In the meantime, explore the species directory.</>}</p>
        ) : null}
        <div className="cards">
          {listingRows.map((listing) => <AnimalCard key={listing.id} listing={listing} />)}
        </div>
      </section>

      <section className="section split signature-care">
        <img src="/media/catalogue/golden-retriever-2.jpg" alt="A golden retriever photographed outdoors" width={1600} height={900} loading="eager" />
        <div>
          <span className="editorial-label">THE LOVING HEARTS PET CARE EXPERIENCE</span><h2 className="section-title">Bring them home prepared.</h2>
          <p className="lede">When you choose an animal, Loving Hearts Pet builds a care package from that species, age, and the rules for their welfare. Essentials stay in place unless you already have them.</p>
          <p><Link className="btn" to="/animals">Discover personalized care <ArrowIcon /></Link></p><div className="care-mini"><span>01 / Find</span><span>02 / Prepare</span><span>03 / Welcome home</span></div>
        </div>
      </section>

      <section className="section shop-editorial"><div className="section-head"><div><span className="editorial-label">THE EVERYDAY COLLECTION</span><h2 className="section-title">Shop by department.</h2></div><Link to="/shop">Explore the shop <ArrowIcon /></Link></div><div className="shop-paths">{[['Food & nutrition','food','Thoughtful nourishment','/media/catalogue/guinea-pig-1.jpg'],['Housing','enclosures','A place of their own','/media/catalogue/rabbit-1.jpg'],['Comfort','bedding','Rest and relaxation','/media/catalogue/cat-1.jpg'],['Grooming','grooming','Look and feel good','/media/services/unsplash/grooming.jpg'],['Travel','transport','Ready for adventure','/media/services/unsplash/transport-real.jpg'],['Aquariums','aquariums','Life beneath the surface','/media/catalogue/clownfish-1.jpg']].map(([title,slug,desc,image],i)=><Link to={'/shop?category='+slug} key={slug}><img src={image} alt="" loading="lazy"/><small>0{i+1}</small><strong>{title}</strong><span>{desc}</span><b aria-hidden="true"><ArrowIcon /></b></Link>)}</div></section>
      <section className="section">
        <div className="section-head">
          <h2 className="section-title">Everyday supplies</h2>
          <Link to="/shop">Shop</Link>
        </div>
        {products.isLoading ? <div className="cards" role="status" aria-label="Loading supplies"><SectionLoader label="Finding essentials"/>{Array.from({length:3},(_,i)=><Skeleton key={i} kind="card" />)}</div> : null}
        {products.isError ? <p className="empty">Supplies are temporarily unavailable. <button onClick={()=>void products.refetch()}>Try again</button></p> : null}
        {!products.isLoading && !products.isError && productRows.length === 0 ? <p className="empty">Our catalogue is being prepared. Explore the departments to find essentials for your animal.</p> : null}
        <div className="cards">
          {productRows.map((product) => <ProductCard key={product.slug} product={product} />)}
        </div>
      </section>

      <section className="section service-editorial">
        <div className="split">
          <img src="/media/services/unsplash/veterinary.jpg" alt="A veterinary professional examining a dog" width={1600} height={900} loading="eager" />
          <div>
            <h2 className="section-title">Care that continues</h2>
            <p className="lede">From routine check-ups to a fresh trim and a place to stay, find the right support for every companion.</p>
            <Link to="/services">See services</Link>
          </div>
        </div>
        <div className="trio" style={{ marginTop: '0.8rem' }}>
          {serviceLinks.slice(1, 4).map(([key, label, image, alt]) => (
            <Link key={key} to={`/services/${key}`}>
              <img src={image} alt={alt} width={1200} height={675} loading="eager" />
              <strong>{label}</strong>
            </Link>
          ))}
        </div>
      </section>

      <section className="section split home-stories">
        <Link to="/adoption">
          <img src="/media/services/unsplash/adoption-real.jpg" alt="A rescue dog meeting a potential adopter at a shelter" width={1600} height={900} loading="eager" />
          <strong>Adoption and rehoming</strong>
        </Link>
        <Link to="/services/transport">
          <img src="/media/services/unsplash/transport-real.jpg" alt="A dog travelling safely in a secured car crate" width={1600} height={900} loading="eager" />
          <strong>Transportation</strong>
        </Link>
      </section>
      <section className="section home-final"><div><span className="editorial-label">A LIFETIME OF LITTLE MOMENTS</span><h2>Already part of the family?</h2><p>Give your companion a place of their own on Loving Hearts Pet. Keep their care, records and everyday essentials together.</p><Link className="btn" to="/account/animals/new">Register your animal <ArrowIcon /></Link><Link className="home-final-link" to="/guides">Explore care guides</Link></div><img src="/media/services/unsplash/boarding.jpg" alt="Companion resting comfortably" loading="eager"/></section>
      <section className="home-commitment"><Link to="/welfare">Animal welfare first <ArrowIcon /></Link><Link to="/trust">Responsible marketplace <ArrowIcon /></Link><Link to="/help">Here to help <ArrowIcon /></Link><Link to="/sell">Grow with Loving Hearts Pet <ArrowIcon /></Link></section>
    </div>
  );
}
