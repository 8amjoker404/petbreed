import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useNavigationType, useParams, useSearchParams } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api/client';
import { AnimalCard, ageLabel, type ListingCardData } from '../components/cards';
import { Button, Dialog, EmptyState, Price, SaveControl, SectionLoader, Skeleton, ArrowIcon } from '../components/ui';
import { SupplyPhoto } from '../components/SupplyPhoto';
import { Select } from '../components/Select';
import { useSession } from '../providers/AppProviders';
import { SellerMessage } from '../components/SellerMessage';

// Bump when the locally hosted catalogue photo set changes; avoids stale PWA/browser images.
const CATALOGUE_PHOTO_VERSION = '20261205-2';
const cataloguePhotoUrl = (src: string) => `${src}?v=${CATALOGUE_PHOTO_VERSION}`;

const SKIPPED_CATALOGUE_FILES = new Set([
  'chinese-hamster-2.png',
  'jacob-sheep-3.jpg',
  'rabbit-lop-2.jpg',
  'rabbit-lop-3.jpg',
  'budgerigar-wild-type-3.jpg',
  'dachshund-2.jpg',
  'dog-mixed-breed-dog-1.jpg',
  'dog-mixed-breed-dog-3.jpg',
  'molly-2.jpg',
  'pony-mixed-pony-1.jpg',
  'pony-mixed-pony-2.jpg',
  'pony-mixed-pony-3.jpg',
  'rabbit-mixed-breed-rabbit-3.jpg',
]);

const DUPLICATE_CATALOGUE_FILES = new Map([
  ['cat-bengal-01.jpg', 'bengal-cat-1.jpg'],
  ['cat-bengal-2.jpg', 'bengal-cat-1.jpg'],
  ['bengal-cat-6.jpg', 'cat-bengal-3.jpg'],
  ['cat-bengal-02.jpg', 'cat-bengal-1.jpg'],
]);

function catalogueFile(src: string) {
  return src.split('/').pop() || src;
}

function categoryCoverPhotos(entries: { images?: { src: string; alt: string }[] }[]) {
  const chosen: { src: string; alt: string }[] = [];
  const seen = new Set<string>();
  const usable = (image: { src: string }) => {
    const file = catalogueFile(image.src);
    if (SKIPPED_CATALOGUE_FILES.has(file)) return false;
    const canonical = DUPLICATE_CATALOGUE_FILES.get(file) || file;
    return !seen.has(canonical);
  };
  const take = (image: { src: string; alt: string }) => {
    const file = catalogueFile(image.src);
    seen.add(DUPLICATE_CATALOGUE_FILES.get(file) || file);
    chosen.push(image);
  };
  for (const entry of entries) {
    const photo = (entry.images || []).find(usable);
    if (!photo) continue;
    take(photo);
    if (chosen.length === 3) return chosen;
  }
  for (const entry of entries) {
    for (const photo of entry.images || []) {
      if (!usable(photo)) continue;
      take(photo);
      if (chosen.length === 3) return chosen;
    }
  }
  return chosen;
}

type CareItem = {
  code: string;
  title: string;
  description: string;
  tier: string;
  evidenceRequired: boolean;
  options: { sku: string; productName: string; productSlug?: string; price: string; currency: string }[];
};

export function AnimalsPage() {
  const location = useLocation();
  const adoption = location.pathname.startsWith('/adoption');
  const { country, setCountry } = useSession();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const species = params.get('species') || '';
  const breed = params.get('breed') || '';
  const sex = params.get('sex') || '';
  const city = params.get('city') || '';
  const minPrice = params.get('minPrice') || '';
  const maxPrice = params.get('maxPrice') || '';
  const sort = params.get('sort') || 'newest';
  const intendedUse = params.get('intendedUse') || '';
  const offset = params.get('offset') || '0';
  const [advanced, setAdvanced] = useState(Boolean(breed || sex || city || minPrice || maxPrice || intendedUse));
  const filtered = Boolean(q || species || breed || sex || city || minPrice || maxPrice || intendedUse);
  const listings = useQuery({
    queryKey: ['listings', q, species, breed, sex, city, minPrice, maxPrice, sort, intendedUse, offset, adoption, country],
    queryFn: async () => {
      const search = new URLSearchParams({
        purpose: adoption ? 'adoption' : '',
        q, species, breed, sex, city, minPrice, maxPrice, sort, intendedUse,
        limit: '48',
        offset,
      });
      if (country) search.set('country', country);
      const rows = await api<ListingCardData[]>(`/listings?${search.toString()}`);
      if (!Array.isArray(rows)) throw new Error('Listings response was invalid.');
      return rows;
    },
  });
  const listingRows = Array.isArray(listings.data) ? listings.data : [];
  const resultsRef = useRef<HTMLElement | null>(null);
  const hasSearched = useRef(false);
  useEffect(() => {
    if (!hasSearched.current || !listings.isSuccess) return;
    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    hasSearched.current = false;
  }, [q, species, breed, listings.isSuccess]);
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api<{ slug: string; name: string; description: string; species_count: number }[]>('/taxonomy/categories'),
  });
  const speciesList = useQuery({
    queryKey: ['all-permitted-species'],
    queryFn: () => api<{ slug: string; common_name: string; category_slug: string; category_name: string }[]>('/taxonomy/species'),
  });
  const featuredGroups = ['dogs', 'cats', 'birds', 'rabbits']
    .map((slug) => (categories.data || []).find((category) => category.slug === slug))
    .filter((category): category is NonNullable<typeof category> => Boolean(category));

  return (
    <div className="animal-catalogue">
      <header className="catalogue-heading">
        <div>
          <span className="catalogue-eyebrow">THE LOVING HEARTS PET ANIMAL DIRECTORY</span>
          <h1 className="page-title">{adoption ? 'Find a new friend' : 'Meet your next companion'}</h1>
          <p className="lede">{adoption ? 'Thoughtful introductions for animals looking for a home.' : 'Browse animals by species, breed and location. Find the right companion for you.'}</p>
        </div>
      </header>

      <section className="catalogue-search" aria-label="Find animals">
        <form className="animal-search-form" key={params.toString()} onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          hasSearched.current = true;
          const next = new URLSearchParams();
          for (const key of ['q', 'species', 'breed', 'sex', 'city', 'minPrice', 'maxPrice', 'sort', 'intendedUse']) {
            const value = String(data.get(key) || '').trim();
            if (value) next.set(key, value);
          }
          setParams(next);
        }}>
          <label className="field animal-query-field">
            <span>Search animals</span>
            <input name="q" defaultValue={q} placeholder="Name, breed or location" />
          </label>
          <div className="catalogue-advanced" hidden={!advanced}><label className="field"><span>Breed</span><input name="breed" defaultValue={breed} placeholder="Breed" /></label>
          <label className="field"><span>Sex</span>
            <Select name="sex" defaultValue={sex} options={[{ value: '', label: 'Any' }, { value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }]} />
          </label>
          <label className="field"><span>City</span><input name="city" defaultValue={city} /></label>
          <label className="field"><span>Minimum price</span><input name="minPrice" defaultValue={minPrice} inputMode="decimal" /></label>
          <label className="field"><span>Maximum price</span><input name="maxPrice" defaultValue={maxPrice} inputMode="decimal" /></label>
          <label className="field"><span>Offered for</span>
            <Select name="intendedUse" defaultValue={intendedUse} options={[{ value: '', label: 'Any purpose' }, { value: 'companion', label: 'Companion' }, { value: 'breeding', label: 'Breeding' }, { value: 'dairy', label: 'Dairy' }, { value: 'meat', label: 'Meat' }, { value: 'poultry', label: 'Poultry' }, { value: 'working', label: 'Working' }, { value: 'other', label: 'Other' }]} />
          </label>
          </div><label className="field"><span>Sort</span>
            <Select name="sort" defaultValue={sort} options={[{ value: 'newest', label: 'Newest' }, { value: 'price_asc', label: 'Price, low to high' }, { value: 'price_desc', label: 'Price, high to low' }]} />
          </label>
          <label className="field animal-species-field">
            <span>All species</span>
            <Select
              name="species"
              key={speciesList.isSuccess ? 'species-ready' : 'species-loading'}
              defaultValue={species}
              loading={speciesList.isLoading}
              searchable
              options={[{ value: '', label: 'Every species' }]}
              groups={(categories.data || []).map((category) => ({
                label: category.name,
                options: (speciesList.data || []).filter((item) => item.category_slug === category.slug).map((item) => ({ value: item.slug, label: item.common_name })),
              })).filter((group) => group.options.length)}
            />
          </label>
          <div className="animal-search-actions">
            <Button type="submit" pending={listings.isFetching}>Search</Button><button className="catalogue-filter-toggle" type="button" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>{advanced ? "Hide filters" : "More filters"}</button>
            {filtered ? <button className="clear-search" type="button" onClick={() => setParams({})}>Reset</button> : null}
          </div>
        </form>

        <nav className="catalogue-quick-links" aria-label="Popular animal groups">
          <span>Species</span>
          {(featuredGroups.length ? featuredGroups : (categories.data || []).slice(0, 4)).map((category) => (
            <Link key={category.slug} to={`/species/${category.slug}`}><img src={`/media/hero/photography/${({dogs:"dog",cats:"cat",rabbits:"rabbit"} as Record<string,string>)[category.slug] || "companions"}.jpg`} alt="" />{category.name}</Link>
          ))}
          <Link className="all-species-link" to="/species">All species <ArrowIcon /></Link>
        </nav>
      </section>

      <section ref={resultsRef} id="animal-search-results" className="catalogue-results" aria-label="Animal listings">
        <div className="catalogue-results-head">
          <div><h2>{filtered ? 'Matching animals' : 'Available animals'}</h2><p>{listings.isSuccess ? `${listingRows.length} on this page` : 'Animals currently offered'}</p></div>
          {(q || species || breed) ? <button className="clear-search" type="button" onClick={() => setParams({})}>Clear search</button> : null}
        </div>
        <div className="catalogue-listings">
          {listings.isLoading ? <div className="cards">{Array.from({length: 6}, (_, i) => <Skeleton key={i} kind="card" />)}</div> : null}
          {listings.isError ? <EmptyState title="Listings are unavailable right now"><button type="button" className="clear-search" onClick={() => listings.refetch()}>Try again</button></EmptyState> : null}
          {!listings.isLoading && !listings.isError && listingRows.length === 0 ? (
            <div className="catalogue-empty">
              <h3>{filtered ? 'No matching animals yet' : country ? 'No animals in this country yet' : 'No animals listed just yet'}</h3>
              <p>{filtered
                ? 'Try another search or choose a different species.'
                : country
                  ? 'Listings may be available in other countries. Clear the country filter to see the full marketplace.'
                  : 'Explore the species directory while new listings are being added.'}</p>
              {country && !filtered ? <button className="clear-search" type="button" onClick={() => setCountry('')}>Show all countries</button> : null}
              <Link to="/species">Browse all species <ArrowIcon /></Link>
            </div>
          ) : null}
          <div className="cards">{listingRows.map((listing) => <AnimalCard key={listing.id} listing={listing} />)}</div>
          {Number(offset) > 0 ? <button className="clear-search" type="button" onClick={() => { const next = new URLSearchParams(params); next.set("offset", String(Math.max(0, Number(offset)-48))); setParams(next); }}>← Previous page</button> : null}{listingRows.length === 48 ? <button className="clear-search" type="button" onClick={() => { const next = new URLSearchParams(params); next.set('offset', String(Number(offset) + 48)); setParams(next); }}>Next page →</button> : null}
        </div>
      </section>
    </div>
  );
}

type ArrivalDraft = {
  choices: Record<string,string>;
  skus: Record<string,string>;
  evidence: Record<string,string>;
  open: boolean;
  resume?: { key:string; y:number; row:string|null; top:number|null };
};
function readArrivalDraft(key:string):ArrivalDraft {
  const empty={choices:{},skus:{},evidence:{},open:false};
  try {
    const saved=JSON.parse(sessionStorage.getItem(key)||'null');
    return saved&&typeof saved==='object'?{...empty,...saved}:empty;
  } catch { return empty; }
}
export function AnimalPage() {
  const { id='' }=useParams();
  const {account}=useSession();
  return <AnimalPurchasePage key={id+':'+(account?.id||'guest')}/>;
}
function AnimalPurchasePage() {
  const { id = '' } = useParams();
  const { account } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const navigationType=useNavigationType();
  const draftKey='petlov-arrival-v2-'+(account?.id||'guest')+'-'+id;
  const [draft,setDraft]=useState(()=>{const saved=readArrivalDraft(draftKey);return {...saved,open:saved.open||new URLSearchParams(location.search).get('checkout')==='1'}});
  const [error, setError] = useState('');
  const [viewer, setViewer] = useState(false);
  const queryParams=new URLSearchParams(location.search);
  const resumeRequested=queryParams.get('resume')==='1'||(navigationType==='POP'&&draft.resume?.key===location.key);
  const purchaseOpen=draft.open;
  const setPurchaseOpen=(value:boolean|((previous:boolean)=>boolean))=>setDraft(old=>({...old,open:typeof value==='function'?value(purchaseOpen):value}));
  // Read once synchronously, then write the same atomic state. Never overwrite a saved draft with empty mount defaults.
  useEffect(()=>{try{sessionStorage.setItem(draftKey,JSON.stringify(draft))}catch{}},[draftKey,draft]);
  const careChoices=draft.choices,careSkus=draft.skus;
  const resumeRef=useRef<string|null>(null);
  const rememberArrival=(row:string|null)=>{
    const element=row?document.getElementById('arrival-'+row):null;
    const saved={...draft,open:true,resume:{key:location.key,y:window.scrollY,row,top:element?.getBoundingClientRect().top??null}};
    try{sessionStorage.setItem(draftKey,JSON.stringify(saved))}catch{}
    setDraft(saved);
  };
  const arrivalReturn='/animals/'+id+'?checkout=1&resume=1';
  const client=useQueryClient();
  const listing = useQuery({ queryKey: ['listing', id], queryFn: () => api<ListingCardData & { summary: string; description: string; healthSummary: string | null; vaccinationSummary: string | null; collectionNotes: string | null; seller: { userId: string | null; name: string; verified: boolean; city: string | null; isPlatformListing: boolean; displayLabel: string; profileTitle?: string; profileDescription?: string | null; profileSlug?: string | null }; priceBasis: 'seller_asking' | 'platform_asking' | 'market_reference'; marketReference: { price: string | null; priceMin: string | null; priceMax: string | null; currency: string; unit: string; sourceName: string; sourceUrl: string; observedOn: string; notes?: string | null; minorScale: number } | null; pricingNote?: string | null; animal: ListingCardData['animal'] & { sex: string } }>(`/listings/${id}`) });
  const related = useQuery({ queryKey: ['related', id], queryFn: () => api<ListingCardData[]>(`/listings/${id}/related`) });
  const reservations = useQuery({
    queryKey: ['my-reservations', account?.id],
    enabled: Boolean(account),
    queryFn: () => api<{ listingId: string; status: string }[]>('/me/reservations'),
  });
  const care = useQuery({
    queryKey: ['care', id],
    enabled: Boolean(listing.data) && listing.data?.purpose === 'sale',
    queryFn: () => api<{ groups: { essential: CareItem[]; recommended: CareItem[]; optional: CareItem[] } }>(`/care/preview/${id}`),
  });
  useEffect(()=>{
    if(!account||!listing.data||!care.isSuccess||(!resumeRequested&&queryParams.get('checkout')!=='1')||resumeRef.current===location.key)return;
    if(!purchaseOpen){setPurchaseOpen(true);return;}
    resumeRef.current=location.key;
    let second=0,third=0;
    const first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>{third=requestAnimationFrame(()=>{
      if(resumeRequested&&draft.resume){
        const row=draft.resume.row?document.getElementById('arrival-'+draft.resume.row):null;
        const target=row&&draft.resume.top!=null?window.scrollY+row.getBoundingClientRect().top-draft.resume.top:draft.resume.y;
        window.scrollTo({top:Math.max(0,target),behavior:'instant'});
      }else document.getElementById('purchase')?.scrollIntoView({behavior:'instant',block:'center'});
    })})});
    return()=>{cancelAnimationFrame(first);cancelAnimationFrame(second);cancelAnimationFrame(third);resumeRef.current=null;};
  },[account?.id,listing.isSuccess,care.isSuccess,location.key,purchaseOpen]);
  const essentials = care.data?.groups.essential || [];
  const selectedCare = (item: CareItem) => careChoices[item.code] === 'already_owned' ? 'owned' : careChoices[item.code] === 'purchase' && item.options.some(option=>option.sku===careSkus[item.code]) ? 'sku:'+careSkus[item.code] : 'separate';
  const confirmedCount = essentials.filter(item => selectedCare(item)!=='separate').length;
  const chooseCare = (code:string, value:string) => {
    setDraft(old=>({...old,choices:{...old.choices,[code]:value==='owned'?'already_owned':value.startsWith('sku:')?'purchase':''},skus:{...old.skus,[code]:value.startsWith('sku:')?value.slice(4):''}}));
    setError('');
  };
  const checkout = useMutation({
    mutationFn: async (form: FormData) => {
      const items = (care.data?.groups.essential || []).map((item) => ({
        code: item.code,
        decision: String(form.get(`${item.code}-decision`) || 'unmet'),
        sku: String(form.get(`${item.code}-sku`) || ''),
        evidenceNote: String(form.get(`${item.code}-evidence`) || ''),
      }));
      for (const item of care.data?.groups.essential || []) {
        const choice = items.find((entry) => entry.code === item.code);
        if (item.evidenceRequired && choice?.decision === 'already_owned' && !choice.evidenceNote.trim()) {
          throw new Error(`Please describe the ${item.title.toLowerCase()} you already have.`);
        }
      }
      const pack = await api<{ id: string }>('/care/packages', { method: 'POST', body: JSON.stringify({ listingId: id, items }) });
      await api(`/listings/${id}/reserve`, { method: 'POST' });
      return pack;
    },
    onSuccess: (pack) => {try{sessionStorage.removeItem(draftKey)}catch{};client.invalidateQueries({queryKey:['my-reservations']});client.invalidateQueries({queryKey:['dashboard']});client.invalidateQueries({queryKey:['reservations']});client.invalidateQueries({queryKey:['listing',id]});navigate(`/checkout/animal/${pack.id}`);},
    onError: (reason) => setError(reason instanceof Error ? reason.message : 'Checkout could not start.'),
  });
  useEffect(() => {
    if (!listing.data) return undefined;
    const animal = listing.data;
    const photo = (animal.media || []).find((item) => item.kind === 'photo');
    const previousTitle = document.title;
    const title = `${animal.animal.name} · Loving Hearts Pet`;
    const description = (animal.summary || animal.description || `${animal.animal.name} listed on Loving Hearts Pet`).replace(/\s+/g, ' ').trim().slice(0, 180);
    const image = photo?.url
      ? new URL(photo.url, window.location.origin).href
      : `${window.location.origin}/media/catalogue/golden-retriever-1.jpg`;
    document.title = title;
    const tags: Array<[string, string, string]> = [
      ['property', 'og:title', title],
      ['property', 'og:description', description],
      ['property', 'og:url', window.location.href],
      ['property', 'og:image', image],
      ['name', 'twitter:title', title],
      ['name', 'twitter:description', description],
      ['name', 'twitter:image', image],
      ['name', 'description', description],
    ];
    const applied = tags.map(([attr, key, value]) => {
      let node = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
      const created = !node;
      if (!node) {
        node = document.createElement('meta');
        node.setAttribute(attr, key);
        document.head.appendChild(node);
      }
      const previous = node.getAttribute('content');
      node.setAttribute('content', value);
      return { node, created, previous };
    });
    return () => {
      document.title = previousTitle;
      applied.forEach(({ node, created, previous }) => {
        if (created) node.remove();
        else if (previous == null) node.removeAttribute('content');
        else node.setAttribute('content', previous);
      });
    };
  }, [listing.data]);
  if (listing.isLoading) return <Skeleton kind="card" />;
  if (!listing.data) return <p className="error">That listing is not available.</p>;
  const animal = listing.data;
  const photo = (animal.media || []).find((item) => item.kind === 'photo');
  const fee = animal.purpose === 'sale' ? animal.price : animal.adoptionFee;
  const reservedByMe = (reservations.data || []).some((reservation) => reservation.listingId === id && reservation.status === 'active');
  const purchasable = Boolean(animal.price) && animal.purpose === 'sale' && (animal.status === 'published' || (animal.status === 'reserved' && reservedByMe));
  return (
    <div className="animal-profile-page animal-glass-page">
      {photo && <div className="animal-glass-backdrop" aria-hidden="true"><img src={photo.url} alt="" /></div>}
      <nav className="animal-profile-breadcrumb" aria-label="Breadcrumb">
        <Link to="/animals">Animals</Link><span>/</span><Link to={"/species/" + (animal.animal.species.slug || '')}>{animal.animal.species.name}</Link><span>/</span><span>{animal.animal.name}</span>
      </nav>
      <article className="animal-profile-layout">
        <section className="animal-profile-main">
          <div className="animal-profile-gallery">
            <button className="animal-profile-hero-photo" type="button" onClick={() => photo && setViewer(true)} disabled={!photo} aria-label="View animal photograph">
              {photo ? <img src={photo.url} alt={animal.animal.name + ", " + (animal.animal.breed?.name || animal.animal.species.name)} /> : <span className="animal-profile-no-photo"><span>♡</span><strong>Photograph not added</strong><small>The seller has not added a photograph of this animal.</small></span>}
            </button>
          </div>
          <section className="animal-profile-section"><h2>About {animal.animal.name}</h2><p className="animal-profile-description">{animal.description || animal.summary}</p></section>
          {animal.purpose === 'sale' ? <details className="animal-profile-section animal-public-care"><summary>Care requirements</summary>{care.isLoading ? <SectionLoader label="Loading care information" /> : null}{care.isError ? <p className="error">Care information is temporarily unavailable.</p> : null}{(care.data?.groups.essential || []).map((item) => <article className="animal-public-care-item" key={item.code}><strong>{item.title}</strong><p>{item.description}</p><span>Essential care</span></article>)}{(care.data?.groups.recommended || []).map((item) => <article className="animal-public-care-item" key={item.code}><strong>{item.title}</strong><p>{item.description}</p><span>Recommended</span></article>)}{care.isSuccess && !(care.data?.groups.essential || []).length && !(care.data?.groups.recommended || []).length ? <p>No additional care guidance has been published for this listing.</p> : null}</details> : null}
          <section className="animal-profile-section animal-seller-panel">
            <div className="animal-seller-avatar">{(animal.seller.name || 'P').slice(0, 1).toUpperCase()}</div>
            <div><span className="animal-profile-eyebrow">LISTED BY</span><h3>{animal.seller.profileSlug ? <Link to={'/sellers/'+animal.seller.profileSlug}>{animal.seller.name}</Link> : animal.seller.name}</h3><p>{animal.seller.isPlatformListing ? 'Loving Hearts Pet' : animal.seller.profileSlug ? 'Example seller profile' : animal.seller.verified ? 'Verified seller' : 'Independent seller'} · {animal.seller.city || animal.location.city}</p></div>
            {animal.seller.isPlatformListing ? <span className="animal-platform-label">Loving Hearts Pet listing</span> : animal.seller.verified ? <span className="animal-verified">✓ Verified</span> : null}
          </section>
          {(animal.healthSummary || animal.vaccinationSummary || animal.collectionNotes) ? <section className="animal-profile-section"><span className="animal-profile-eyebrow">CARE & COLLECTION</span><h2>Important details</h2>{animal.healthSummary ? <p><strong>Health:</strong> {animal.healthSummary}</p> : null}{animal.vaccinationSummary ? <p><strong>Vaccination:</strong> {animal.vaccinationSummary}</p> : null}{animal.collectionNotes ? <p><strong>Collection:</strong> {animal.collectionNotes}</p> : null}</section> : null}
          <SellerMessage contextType="listing" contextId={id || ''} note="Optional. Ask about this animal before you pay." />
        </section>
        <aside className="animal-purchase-column">
          <div className="animal-glass-identity">          <div className="animal-profile-title-row">
            <div><span className="animal-profile-eyebrow">{animal.animal.species.name}{animal.animal.breed?.name ? " · " + animal.animal.breed.name : ''}</span><h1>{animal.animal.name}</h1><p>{animal.location.city}, {animal.location.countryCode}</p></div>
            <SaveControl type="animal" id={animal.id} />
          </div>
          <div className="animal-profile-facts">
            {animal.animal.breed?.name ? <div><span>Breed</span><strong>{animal.animal.breed.name}</strong></div> : null}
            <div><span>Age</span><strong>{ageLabel(animal.animal.dateOfBirth)}</strong></div>
            <div><span>Sex</span><strong>{animal.animal.sex === 'female' ? 'Female' : animal.animal.sex === 'male' ? 'Male' : 'Not specified'}</strong></div>
            
            <div><span>Offered for</span><strong>{{ companion: 'Companion', breeding: 'Breeding', dairy: 'Dairy', meat: 'Meat', poultry: 'Poultry', working: 'Working', other: 'Other' }[animal.intendedUse || ''] || 'Companion'}</strong></div>
            {animal.quantity && animal.quantity > 1 ? <div><span>Quantity</span><strong>{animal.quantity}</strong></div> : null}
          </div>
</div>
          <section className="animal-purchase-card">
            <span className="animal-profile-eyebrow">{animal.purpose === 'sale' ? purchasable ? 'Available' : 'Currently unavailable' : 'ADOPTION & REHOMING'}</span>
            <div className="animal-purchase-price">{animal.purpose === 'sale' ? <div className="animal-platform-detail-row"><span>Asking price</span><Price amount={fee} currency={animal.currency} /></div> : fee ? <><span>Adoption fee</span><Price amount={fee} currency={animal.currency} /></> : <strong>No adoption fee</strong>}</div>
            {animal.pricingNote && <p className="animal-pricing-note">{animal.pricingNote}</p>}
            {animal.purpose !== 'sale' ? <AdoptionForm id={animal.id} /> : !purchasable ? <div className="animal-purchase-notice">This animal is not currently available to purchase.</div> : account ? (
              <><button className="btn animal-start-purchase" type="button" aria-expanded={purchaseOpen} onClick={()=>setPurchaseOpen(v=>!v)}>{purchaseOpen?'Hide purchase details':'Prepare for purchase'} <span aria-hidden="true">{purchaseOpen?'−':<ArrowIcon />}</span></button><form hidden={!purchaseOpen} id="purchase" className="animal-checkout-form" onSubmit={(event) => { event.preventDefault(); setError(''); checkout.mutate(new FormData(event.currentTarget)); }}>
                <div className="animal-checkout-step"><span>01</span><div><h3>Prepare for their arrival</h3><p>Select what you already own or want to include. You can arrange the rest separately.</p></div></div>
                <Link className="btn ghost arrival-essentials" onClick={()=>rememberArrival(null)} to={'/shop?species='+encodeURIComponent(animal.animal.species.slug || '')+'&returnTo='+encodeURIComponent(arrivalReturn)}>Shop arrival essentials</Link>
                {care.isLoading ? <SectionLoader label="Checking care requirements" /> : null}
                {care.isError ? <p className="error">Care requirements could not be loaded. Please try again.</p> : null}
                {care.isSuccess && essentials.length > 0 && <div className="arrival-compact-summary"><strong>Arrival essentials</strong><span>{confirmedCount} of {essentials.length} arranged</span></div>}
                <div className="arrival-compact-list">{essentials.map(item=>{
                  const selection=selectedCare(item);
                  const option=item.options.find(o=>'sku:'+o.sku===selection);
                  const choices=[{value:'separate',label:'Arrange separately'},{value:'owned',label:'I already have this'}];
                  return <div className="arrival-compact-row" id={'arrival-'+item.code} key={item.code}>
                    <div className="arrival-compact-label"><strong>{item.title}</strong><small>{item.description}</small></div>
                    <Select menuTheme="warm-glass" className="arrival-picker" aria-label={item.title+' arrangement'} searchable={item.options.length>3} disabled={checkout.isPending} value={selection} onChange={e=>chooseCare(item.code,e.target.value)} options={choices} groups={item.options.length?[{label:'Include in your purchase',options:item.options.map(o=>({value:'sku:'+o.sku,label:o.productName+' · '+new Intl.NumberFormat('en-US',{style:'currency',currency:o.currency}).format(Number(o.price)/100)}))}]:undefined}/>
                    <input type="hidden" name={item.code+'-decision'} value={selection==='owned'?'already_owned':option?'purchase':'unmet'}/>
                    <input type="hidden" name={item.code+'-sku'} value={option?.sku||''}/>
                    {option?.productSlug&&<Link className="arrival-compact-view" onClick={()=>rememberArrival(item.code)} to={'/shop/'+option.productSlug+'?returnTo='+encodeURIComponent(arrivalReturn)}>View selected product <ArrowIcon /></Link>}
                    {item.evidenceRequired&&selection==='owned'&&<label className="field animal-evidence-field"><span>Describe what you already have</span><textarea name={item.code+'-evidence'} value={draft.evidence[item.code]||''} onChange={e=>{const value=e.target.value;setDraft(old=>({...old,evidence:{...old.evidence,[item.code]:value}}))}} required maxLength={1000} placeholder="Add a short note…"/></label>}
                  </div>;
                })}</div>
                {care.isSuccess && !(care.data?.groups.essential || []).length ? <p className="animal-care-empty">No additional essential products are required for this listing.</p> : null}
                {error ? <p className="animal-checkout-error" role="alert">{error}</p> : null}
                <Button type="submit" pending={checkout.isPending} disabled={care.isLoading || care.isError || !care.isSuccess}>Continue to payment <ArrowIcon /></Button>
                <p className="animal-checkout-footnote">Supplies are optional at checkout. Arrange remaining essentials before handover.</p>
              </form></>
            ) : <div className="animal-signin-panel"><p>Ready to bring this animal home? Continue to checkout to review your purchase.</p><Link className="btn ghost arrival-essentials" to={'/shop?species='+encodeURIComponent(animal.animal.species.slug || '')+'&returnTo='+encodeURIComponent('/animals/'+id+'?checkout=1')}>Shop arrival essentials</Link><Button type="button" onClick={() => navigate(`/login?returnTo=${encodeURIComponent(`/animals/${id}?checkout=1`)}`)}>Continue to checkout</Button><Link to={`/register?returnTo=${encodeURIComponent(`/animals/${id}?checkout=1`)}`}>Create an account</Link></div>}
          </section>
          <div className="animal-trust-note"><span>♡</span><p><strong>Care comes first.</strong> Prepare the essentials before your animal arrives.</p></div>
        </aside>
      </article>
      {related.data?.length ? <section className="section animal-related"><div className="section-head"><div><span className="animal-profile-eyebrow">MORE TO DISCOVER</span><h2 className="section-title">Other animals you may like</h2></div><Link to="/animals">Browse all animals <ArrowIcon /></Link></div><div className="cards">{related.data.map((item) => <AnimalCard key={item.id} listing={item} />)}</div></section> : null}
      <div className="animal-mobile-buybar"><div><small>{animal.animal.name}</small><strong>{animal.purpose === 'sale' ? <Price amount={fee} currency={animal.currency} /> : 'Adoption'}</strong></div>{animal.purpose === 'sale' && !account ? <Link to={`/login?returnTo=${encodeURIComponent(`/animals/${id}?checkout=1`)}`}>Continue to checkout <ArrowIcon /></Link> : <a href="#purchase" onClick={()=>setPurchaseOpen(true)}>{animal.purpose === 'sale' ? 'Continue' : 'Apply to adopt'} <ArrowIcon /></a>}</div>
      <Dialog open={viewer} title={animal.animal.name + ' · Photograph'} onClose={() => setViewer(false)}>{photo ? <img src={photo.url} alt={animal.animal.name} /> : null}</Dialog>
    </div>
  );
}

function AdoptionForm({ id }: { id: string }) {
  const { account } = useSession();
  const [done, setDone] = useState('');
  const [error, setError] = useState('');
  const apply = useMutation({
    mutationFn: (body: string) => api(`/listings/${id}/adoption-applications`, { method: 'POST', body: JSON.stringify({ questionnaire: { home: body } }) }),
    onSuccess: () => setDone('Your application was sent. This is not a purchase.'),
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : 'The application was not sent.'),
  });
  if (!account) return <p><Link to="/login">Sign in</Link> to apply. Adoption is reviewed.</p>;
  if (done) return <p>{done}</p>;
  return (
    <form className="form" onSubmit={(event) => { event.preventDefault(); apply.mutate(String(new FormData(event.currentTarget).get('home') || '')); }}>
      <h2 className="section-title">Apply to adopt</h2>
      <label className="field"><span>Your home and experience</span><textarea name="home" required /></label>
      {error ? <p className="error">{error}</p> : null}
      <Button type="submit" pending={apply.isPending}>Send application</Button>
    </form>
  );
}

export function ShopPage() {
 const [params,setParams]=useSearchParams();
 const category=params.get('category')||'';
 const species=params.get('species')||'';
 const q=params.get('q')||'';
 const kind=params.get('kind')||'';
 const seller=params.get('seller')||'';
 const availability=params.get('availability')||'';
 const sort=params.get('sort')||'discover';
 const [initialSeed]=useState(()=>Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>b.toString(16).padStart(2,'0')).join(''));
 const visitSeed=/^[a-f0-9]{16}$/.test(params.get('seed')||'')?params.get('seed')!:initialSeed;
 const min=params.get('min')||'';
 const max=params.get('max')||'';
 const offset=Number(params.get('offset')||0);
 const returnTo=params.get('returnTo')||'';
 const [search,setSearch]=useState(q);
 const [minPrice,setMinPrice]=useState(min);
 const [maxPrice,setMaxPrice]=useState(max);
 useEffect(()=>setSearch(q),[q]);
 const taxonomy=useQuery({queryKey:['species-all'],queryFn:()=>api<{slug:string;common_name:string}[]>('/taxonomy/species')});
 const sellers=useQuery({queryKey:['demo-sellers'],queryFn:()=>api<{slug:string;name:string}[]>('/demonstration-sellers')});
 const query=new URLSearchParams({category,species,q,kind,seller,availability,sort,seed:visitSeed,min,max,offset:String(offset),limit:'24',envelope:'1'});
 const products=useQuery({queryKey:['products',category,species,q,kind,seller,availability,sort,visitSeed,min,max,offset],queryFn:()=>api<{items:ShopItem[];total:number}>('/products?'+query)});
 const change=(key:string,value:string)=>{const next=new URLSearchParams(params);if(value)next.set(key,value);else next.delete(key);next.delete('offset');setParams(next)};
 const speciesName=taxonomy.data?.find(s=>s.slug===species)?.common_name;
 const items=products.data?.items||[];
 const total=products.data?.total||0;
 const categories=[{value:'',label:'All categories'},['food','Food'],['feeding','Feeding'],['bedding','Bedding'],['enclosures','Housing'],['aquariums','Aquariums'],['terrariums','Terrariums'],['grooming','Grooming'],['hygiene','Hygiene'],['collars','Collars and leads'],['toys','Toys'],['transport','Transport'],['farm','Farm equipment'],['equestrian','Equestrian']].map(item=>Array.isArray(item)?{value:item[0],label:item[1]}:item);
 return <div className="care-shop"><header><span className="customer-kicker">LOVING HEARTS PET CARE SHOP</span><h1>{speciesName?speciesName+' supplies':'Care supplies'}</h1><p>Find food, equipment and everyday essentials for your animal.</p></header>{returnTo?<p className="shop-return"><Link to={returnTo}>Back to your animal purchase</Link></p>:null}<div className="care-shop-filters"><form onSubmit={e=>{e.preventDefault();change('q',search.trim())}}><input aria-label="Search supplies" placeholder="Search supplies" value={search} onChange={e=>setSearch(e.target.value)}/><Button type="submit">Search</Button></form><Select searchable aria-label="Animal" value={species} onChange={event=>change('species',event.target.value)} options={[{value:'',label:'All animals'},...(taxonomy.data||[]).map(s=>({value:s.slug,label:s.common_name}))]}/><Select aria-label="Category" value={category} onChange={event=>change('category',event.target.value)} options={categories}/><Select aria-label="Products or kits" value={kind} onChange={event=>change('kind',event.target.value)} options={[{value:'',label:'Products and kits'},{value:'product',label:'Individual products'},{value:'kit',label:'Starter kits'}]}/><Select searchable aria-label="Seller" value={seller} onChange={event=>change('seller',event.target.value)} options={[{value:'',label:'All sellers'},...(sellers.data||[]).map(s=>({value:s.slug,label:s.name}))]}/><Select aria-label="Availability" value={availability} onChange={event=>change('availability',event.target.value)} options={[{value:'',label:'Any availability'},{value:'in_stock',label:'In stock'}]}/><Select aria-label="Sort" value={sort} onChange={event=>change('sort',event.target.value)} options={[{value:'discover',label:'Discover'},{value:'name',label:'Name'},{value:'price_asc',label:'Price, low to high'},{value:'price_desc',label:'Price, high to low'}]}/><form className="shop-price" onSubmit={e=>{e.preventDefault();const next=new URLSearchParams(params);if(minPrice)next.set('min',minPrice);else next.delete('min');if(maxPrice)next.set('max',maxPrice);else next.delete('max');next.delete('offset');setParams(next)}}><input aria-label="Minimum price in dollars" inputMode="decimal" placeholder="Min $" value={minPrice} onChange={e=>setMinPrice(e.target.value)}/><input aria-label="Maximum price in dollars" inputMode="decimal" placeholder="Max $" value={maxPrice} onChange={e=>setMaxPrice(e.target.value)}/><Button type="submit" tone="ghost">Apply</Button></form>{(q||species||category||kind||seller||availability||min||max)&&<button type="button" onClick={()=>{setSearch('');setMinPrice('');setMaxPrice('');setParams(returnTo?{returnTo}:{});}}>Clear</button>}</div>{products.isLoading?<div className="care-shop-grid" aria-busy="true">{Array.from({length:8},(_,i)=><div className="shop-skeleton" key={i}/>)}</div>:products.isError?<p role="alert">Unable to load supplies. <button onClick={()=>products.refetch()}>Retry</button></p>:<><p className="caption">{total} {total===1?'listing':'listings'}</p><div className="care-shop-grid">{items.map(p=><article className="care-shop-card" key={p.slug}><Link to={'/shop/'+p.slug+(returnTo?'?returnTo='+encodeURIComponent(returnTo):'')} className="supply-card-link"><SupplyPhoto slug={p.slug} name={p.name} photo={p.photo?{src:p.photo}:null}/><div className="supply-card-body"><span className="supply-category">{p.isKit?'Starter kit':p.category}</span><h3>{p.name}</h3><div className="supply-card-bottom"><Price amount={p.price} currency={p.currency}/>{p.seller?<span>{p.seller.name}</span>:null}</div></div></Link><div className="supply-save"><SaveControl type="product" id={p.slug}/></div></article>)}</div>{!items.length&&<EmptyState title="No matching supplies">Try another animal, category, or search.</EmptyState>}<div className="care-shop-pagination">{offset>0&&<Button onClick={()=>{const next=new URLSearchParams(params);next.set('offset',String(Math.max(0,offset-24)));if(sort==='discover')next.set('seed',visitSeed);setParams(next)}}>Previous</Button>}<span>{total?`${offset+1}–${Math.min(offset+items.length,total)} of ${total}`:''}</span>{offset+items.length<total&&<Button onClick={()=>{const next=new URLSearchParams(params);next.set('offset',String(offset+24));if(sort==='discover')next.set('seed',visitSeed);setParams(next)}}>Next</Button>}</div></>}</div>
}

type ShopItem={slug:string;name:string;category:string;price:string|null;currency:string;isKit:boolean;photo:string|null;available:number;seller:{slug:string;name:string}|null};

export function ProductPage() {
  const { slug = '' } = useParams();
  const [params]=useSearchParams();
  const candidate=params.get('returnTo')||'';
  const returnTo=/^\/animals\/[a-zA-Z0-9-]+(?:[?#].*)?$/.test(candidate)?candidate:'';
  const product = useQuery({
    queryKey: ['product', slug],
    queryFn: () => api<ProductDetail>(`/products/${slug}`),
  });
  const { account } = useSession();
  const client=useQueryClient();
  const [message, setMessage] = useState('');
  const [qty,setQty]=useState(1);
  const [photoIndex,setPhotoIndex]=useState(0);
  const [expandedSpecies,setExpandedSpecies]=useState(false);
  useEffect(()=>{setQty(1);setPhotoIndex(0);setExpandedSpecies(false);setMessage('')},[slug]);
  const add = useMutation({
    mutationFn: (sku: string) => api('/cart/items', { method: 'POST', body: JSON.stringify({ sku, quantity: qty }) }),
    onSuccess: () => {client.invalidateQueries({queryKey:['cart',account?.id]});setMessage('Added to your basket.');},
    onError: (reason) => setMessage(reason instanceof ApiError ? reason.message : 'That item was not added.'),
  });
  if (product.isLoading) return <div className="supply-detail"><div className="shop-skeleton detail"/></div>;
  if (product.isError || !product.data) return <p role="alert">That product is not available. <Link to="/shop">Back to the shop</Link></p>;
  const data=product.data;
  const photo=data.photos[photoIndex]||data.photos[0];
  const variant=data.variants[0];
  const detailLink=(item:string)=>'/shop/'+item+(returnTo?'?returnTo='+encodeURIComponent(returnTo):'');
  const known=(value:string|null)=>value?.trim()&&!/^(not recorded|not stated|unknown|included items, photographed together)\.?$/i.test(value.trim())?value.trim():null;
  const specs=[['Material',data.materials_text],['Dimensions',data.dimensions_text],['Capacity',data.capacity_text],['Package contents',data.isKit?null:data.package_contents],['Fit & suitability',data.age_size_note]].filter(([,v])=>known(v));
  const maxQty=Math.min(20,Math.max(1,variant?.available||1));
  return <article className="supply-detail product-editorial">
    <nav className="product-crumb" aria-label="Breadcrumb"><Link to="/shop">Shop</Link><span>/</span><Link to={'/shop?category='+encodeURIComponent(data.category_slug)}>{data.category_name}</Link><span>/</span><span>{data.name}</span></nav>
    {returnTo&&<Link className="product-return" to={returnTo}>← Back to your animal purchase</Link>}
    <div className="supply-detail-grid product-hero">
      <div className="product-media"><SupplyPhoto key={photo?.src||slug} slug={slug} name={data.name} detail photo={photo||null}/>{data.photos.length>1&&<div className="supply-thumbs">{data.photos.map((item,index)=><button type="button" key={index} aria-pressed={index===photoIndex} aria-label={'Photograph '+(index+1)} onClick={()=>setPhotoIndex(index)}><img src={item.src} alt=""/></button>)}</div>}</div>
      <section className="supply-detail-info product-purchase">
        <div className="product-eyebrow"><span>{data.isKit?'CARE BUNDLE':data.category_name}</span>{data.is_sample&&<span className="product-demo">Catalogue preview</span>}</div>
        <div className="supply-title"><h1>{data.name}</h1><SaveControl type="product" id={slug}/></div>
        {data.brand&&<div className="product-brand">{data.brand}</div>}
        <p className="product-summary">{data.description}</p>
        {variant&&<><div className="product-price-line"><Price amount={variant.price} currency={data.currency_code}/><span className={'product-stock '+(variant.available>0?'available':'')}>{variant.available>0?(data.is_sample?'Availability preview':'In stock'):'Out of stock'}</span></div><div className="product-quantity-label">Quantity</div><div className="product-actions"><div className="product-stepper"><button type="button" aria-label="Decrease quantity" disabled={qty<=1} onClick={()=>setQty(n=>Math.max(1,n-1))}>−</button><input aria-label="Quantity" type="number" min={1} max={maxQty} value={qty} onChange={e=>setQty(Math.max(1,Math.min(maxQty,Number(e.target.value)||1)))}/><button type="button" aria-label="Increase quantity" disabled={qty>=maxQty} onClick={()=>setQty(n=>Math.min(maxQty,n+1))}>+</button></div>{account?<Button type="button" disabled={variant.available<=0} pending={add.isPending} onClick={()=>add.mutate(variant.sku)}>Add to basket</Button>:<Link className="btn" to={'/login?returnTo='+encodeURIComponent(detailLink(slug))}>Sign in to buy</Link>}</div></>}
        {message&&<p className="product-feedback" role="status">{message} <Link to="/account/cart">View basket →</Link></p>}
        {data.seller&&<Link className="product-seller-card" to={'/sellers/'+data.seller.slug}><span className="product-seller-avatar">{data.seller.name.slice(0,1)}</span><span><small>Listed by</small><strong>{data.seller.name}</strong><small>{data.seller.city}</small></span><span className="product-seller-arrow"><ArrowIcon /></span></Link>}
        {!data.is_sample&&<SellerMessage contextType="product" contextId={slug} note="Optional. Ask about this supply before you add it or pay." />}
        {data.is_sample?<p className="product-disclosure">Prices and availability are illustrative. Live orders are not available.</p>:data.delivery_note&&<p className="product-disclosure">{data.delivery_note}</p>}
      </section>
    </div>
    <div className="product-information">
      <section className="product-info-section"><span className="customer-kicker">THE DETAILS</span><h2>Product information</h2>{specs.length>0&&<dl className="product-spec-list">{specs.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{known(value)}</dd></div>)}</dl>}{data.usage_note&&<div className="product-usage"><h3>Care & usage</h3><p>{data.usage_note}</p></div>}{data.isKit&&<div className="product-kit"><h3>What's included</h3>{data.kitItems.map(item=><Link key={item.sku} to={detailLink(item.slug)}><span>{item.name}</span><strong>× {item.quantity}</strong></Link>)}<small>Individual components are included in the bundle price. Additional care essentials may be needed.</small></div>}</section>
      <section className="product-info-section product-compatibility"><span className="customer-kicker">COMPATIBILITY</span><h2>Suitable for</h2><p>Check the individual animal's size, age and care needs before selecting supplies.</p><div className="product-species-chips">{data.species.slice(0,expandedSpecies?undefined:8).map(item=><span key={item.common_name}>{item.common_name}</span>)}</div>{data.species.length>8&&<button type="button" className="product-expand" aria-expanded={expandedSpecies} onClick={()=>setExpandedSpecies(v=>!v)}>{expandedSpecies?'Show less':'+ '+(data.species.length-8)+' more'}</button>}</section>
    </div>
    {data.related.length>0&&<section className="product-related-section"><div className="product-related-heading"><div><span className="customer-kicker">COMPLETE THEIR CARE</span><h2>Related supplies</h2></div><Link to="/shop">Explore the shop →</Link></div><div className="product-related-grid">{data.related.map(item=><article className="care-shop-card" key={item.slug}><Link to={detailLink(item.slug)} className="supply-card-link"><SupplyPhoto slug={item.slug} name={item.name} photo={item.photo?{src:item.photo}:null}/><div className="supply-card-body"><h3>{item.name}</h3><div className="supply-card-bottom"><Price amount={item.price} currency={item.currency}/><span className="product-view-arrow"><ArrowIcon /></span></div></div></Link><div className="supply-save"><SaveControl type="product" id={item.slug}/></div></article>)}</div></section>}
  </article>;
}

type ProductDetail={name:string;description:string;brand:string|null;model_name:string|null;is_sample?:boolean;isKit:boolean;currency_code:string;category_name:string;category_slug:string;dimensions_text:string|null;capacity_text:string|null;materials_text:string|null;package_contents:string|null;age_size_note:string|null;delivery_note:string|null;usage_note:string|null;variants:{sku:string;name:string;price:string;available:number}[];species:{common_name:string}[];photos:{src:string;source:string|null;license:string|null;licenseUrl:string|null;author:string|null}[];kitItems:{slug:string;name:string;sku:string;quantity:number}[];seller:{slug:string;name:string;city:string;note:string}|null;related:{slug:string;name:string;price:string;currency:string;photo:string|null}[]};

export function DemonstrationSellerPage() {
  const { slug = '' } = useParams();
  const seller = useQuery({ queryKey: ['demo-seller', slug], queryFn: () => api<{ name: string; kind: string; specialty: string; city: string; platform: boolean; note: string; products: ShopItem[]; animals: { id: string; name: string; species: string; city: string }[] }>(`/demonstration-sellers/${slug}`) });
  if (seller.isLoading) return <SectionLoader label="Opening seller profile" />;
  if (seller.isError || !seller.data) return <p role="alert">That seller profile is not available.</p>;
  const data = seller.data;
  return <article className="care-shop"><header><span className="customer-kicker">{data.platform ? 'LOVING HEARTS PET' : 'SELLER PROFILE'}</span><h1>{data.name}</h1><p>{data.kind} · {data.specialty} · {data.city}</p></header><h2>Supplies</h2><div className="care-shop-grid">{data.products.map(p=><article className="care-shop-card" key={p.slug}><Link to={'/shop/'+p.slug} className="supply-card-link"><SupplyPhoto slug={p.slug} name={p.name} photo={p.photo?{src:p.photo}:null}/><div className="supply-card-body"><h3>{p.name}</h3><Price amount={p.price} currency={p.currency}/></div></Link></article>)}{!data.products.length&&<p>No supplies are listed for this profile.</p>}</div><h2>Animals</h2><div className="care-shop-grid">{data.animals.map(animal=><Link key={animal.id} className="care-shop-card" to={'/animals/'+animal.id}><strong>{animal.name}</strong><span>{animal.species} · {animal.city}</span></Link>)}{!data.animals.length&&<p>No animals are listed for this profile.</p>}</div></article>;
}

export function SpeciesIndexPage() {
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api<{ slug: string; name: string; description: string; species_count: number }[]>('/taxonomy/categories') });
  const photos = useQuery({
    queryKey: ['catalogue-photos-v2'],
    queryFn: async () => api<{ categories: Record<string, { slug: string; name: string; images: { src: string; alt: string }[] }[]> }>('/catalogue/media', { cache: 'no-store' }),
    staleTime: 0, refetchOnMount: 'always',
  });
  if (categories.isLoading) return <SectionLoader label="Loading species" />;
  return (
    <div className="species-index-page">
      <header className="catalogue-heading"><div><span className="catalogue-eyebrow">THE LOVING HEARTS PET ANIMAL DIRECTORY</span><h1 className="page-title">Explore every kind of animal</h1><p className="lede">From familiar companions to less common species, discover their varieties and the care they need.</p></div></header>
      <div className="species-directory-grid species-category-grid">
        {(categories.data || []).map((category) => {
          const entries = photos.data?.categories?.[category.slug] || [];
          const pictures = categoryCoverPhotos(entries);
          return <Link className="species-directory-card species-category-card" key={category.slug} to={`/species/${category.slug}`}>
            <div className="species-category-photos">{pictures.map(photo => <img key={photo.src} src={photo.src} alt={photo.alt || category.name} loading="lazy"/>)}{!pictures.length ? <span>{category.name}</span> : null}</div>
            <div><span>{category.species_count} species and varieties</span><h2>{category.name}</h2><p>{category.description}</p><b>Explore collection <ArrowIcon /></b></div>
          </Link>;
        })}
      </div>
    </div>
  );
}

export function SpeciesPage() {
  const { slug = '' } = useParams();
  const cataloguePhotos = useQuery({
    queryKey: ['catalogue-photos-v2'],
    queryFn: async () => api<{ categories: Record<string, { slug: string; name: string; images: { src: string; alt: string; artist: string; license: string; licenseUrl: string; source: string }[] }[]>; species: Record<string, { src: string; alt: string; artist: string; license: string; licenseUrl: string; source: string }[]>; breeds: Record<string, { src: string; alt: string; artist: string; license: string; licenseUrl: string; source: string }[]> }>('/catalogue/media', { cache: 'no-store' }),
    staleTime: 0, refetchOnMount: 'always', retry: 1,
  });
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api<{ slug: string; name: string }[]>('/taxonomy/categories') });
  const category = (categories.data || []).find((item) => item.slug === slug);
  const species = useQuery({
    queryKey: ['species', slug],
    enabled: Boolean(category),
    queryFn: () => api<{ slug: string; common_name: string; care_summary: string }[]>(`/taxonomy/species?category=${encodeURIComponent(slug)}`),
  });
  const categoryListings = useQuery({
    queryKey: ['listings-by-category', slug],
    enabled: Boolean(category),
    queryFn: () => api<ListingCardData[]>(`/listings?category=${encodeURIComponent(slug)}&limit=24`),
  });
  const detail = useQuery({
    queryKey: ['species-one', slug],
    enabled: categories.isSuccess && !category,
    queryFn: () => api<{ common_name: string; scientific_name: string | null; care_summary: string; housing_summary: string; min_transfer_age_days: number; breeds: { slug: string; name: string; description?: string | null; adult_size?: string | null }[] }>(`/taxonomy/species/${slug}`),
    retry: false,
  });
  const speciesListings = useQuery({
    queryKey: ['listings-by-species', slug],
    enabled: Boolean(detail.data),
    queryFn: () => api<ListingCardData[]>(`/listings?species=${encodeURIComponent(slug)}&limit=24`),
  });

  const breedDetail = useQuery({
    queryKey: ['breed-one', slug],
    enabled: categories.isSuccess && !category && detail.isError,
    queryFn: () => api<{ slug: string; name: string; description: string | null; adult_size: string; species_slug: string; species_name: string; category_slug: string; category_name: string }>('/taxonomy/breeds/' + encodeURIComponent(slug)),
    retry: false,
  });
  const breedListings = useQuery({
    queryKey: ['listings-by-breed', breedDetail.data?.species_slug, slug],
    enabled: Boolean(breedDetail.data),
    queryFn: () => api<ListingCardData[]>('/listings?species=' + encodeURIComponent(breedDetail.data!.species_slug) + '&breed=' + encodeURIComponent(slug) + '&limit=24'),
  });
  if (categories.isLoading || species.isLoading || detail.isLoading || breedDetail.isLoading) return <SectionLoader label="Opening the animal directory" />;
  if (category) {
    return (
      <>
        <h1 className="page-title">{category.name}</h1>
        <p className="lede">Browse available animals from sellers, breeders and approved rehoming organisations. Browse available listings or narrow your search by species.</p>
        <section className="section">
          <div className="section-head"><div><span className="editorial-label">FROM OUR SELLERS</span><h2 className="section-title">Animals available</h2><p></p></div></div>
          {categoryListings.isLoading ? <SectionLoader label="Finding available animals" /> : null}
          {categoryListings.data?.length ? <div className="cards">{categoryListings.data.map((listing) => <AnimalCard key={listing.id} listing={listing} />)}</div> : null}
          {!categoryListings.isLoading && !categoryListings.isError && !categoryListings.data?.length ? <EmptyState title="No animals listed here just yet">Check back soon as sellers add their animals and photographs.</EmptyState> : null}
        </section>
        <h2 className="section-title">Explore {category.name.toLowerCase()}</h2>
        <div className="species-directory-grid">
          {(species.data || []).map((item) => {
            // Never borrow another species' cover photo. A missing image must stay visibly missing.
            const photos = cataloguePhotos.data?.species[item.slug] || [];
            return (
              <Link className="species-directory-card" key={item.slug} to={`/species/${item.slug}`}>
                {photos.length ? <div className="species-directory-image"><img src={cataloguePhotoUrl(photos[0].src)} alt={photos[0].alt || item.common_name} loading="lazy" /></div> : <div className="species-directory-image species-directory-image-placeholder" aria-hidden="true" />}
                <div><span>{category.name}</span><h2>{item.common_name}</h2><p>{item.care_summary}</p><b>View animals and breeds <ArrowIcon /></b></div>
              </Link>
            );
          })}
        </div>

      </>
    );
  }

  if (!detail.data && breedDetail.data) {
    const breed = breedDetail.data;
    return (
      <div className="species-detail-page breed-marketplace-page">
        <header className="species-detail-heading">
          <div><span className="catalogue-eyebrow">{breed.category_name.toUpperCase()} · {breed.species_name.toUpperCase()} BREED</span><h1 className="page-title">{breed.name}</h1><p className="lede">Explore individual {breed.name} listings from Loving Hearts Pet sellers. Every card represents one animal, with its own details, seller photographs and price.</p></div>
          <Link className="species-shop-cta" to={"/animals?species=" + encodeURIComponent(breed.species_slug) + "&breed=" + encodeURIComponent(breed.slug)}>Browse all {breed.name} <ArrowIcon /></Link>
        </header>
        <section className="section species-available-section" id="available-animals">
          <div className="section-head"><div><span className="editorial-label">AVAILABLE FROM SELLERS</span><h2>Available {breed.name}</h2><p>Choose an individual animal to view its profile and purchase options.</p></div></div>
          {breedListings.isLoading ? <SectionLoader label={'Finding available ' + breed.name} /> : null}
          {breedListings.data?.length ? <div className="cards">{breedListings.data.map((listing) => <AnimalCard key={listing.id} listing={listing} />)}</div> : null}
          {!breedListings.isLoading && !breedListings.isError && !breedListings.data?.length ? <EmptyState title={'No ' + breed.name + ' listings just yet'}>There are no published seller listings for this breed at the moment. When a seller publishes one, its photograph, price and animal profile will appear here.</EmptyState> : null}
          {breedListings.isError ? <EmptyState title="Listings are unavailable right now">Please try again shortly.</EmptyState> : null}
        </section>
        <p><Link to={'/species/' + encodeURIComponent(breed.species_slug)}>Back to all {breed.species_name.toLowerCase()} breeds</Link></p>
      </div>
    );
  }
  if (!detail.data) return <p>That species or breed is not available.</p>;
  return (
    <div className="species-detail-page">
      <header className="species-detail-heading">
        <div><span className="catalogue-eyebrow">LOVING HEARTS PET SPECIES GUIDE</span><h1 className="page-title">{detail.data.common_name}</h1>{detail.data.scientific_name ? <p className="species-scientific-name"><em>{detail.data.scientific_name}</em></p> : null}</div>
        <Link className="species-shop-cta" to={`/animals?species=${encodeURIComponent(slug)}`}>See available {detail.data.common_name.toLowerCase()} <ArrowIcon /></Link>
      </header>
      <section className="section species-available-section" id="available-animals">
        <div className="section-head"><div><span className="editorial-label">AVAILABLE ANIMALS</span><h2>Available {detail.data.common_name.toLowerCase()}</h2><p>Compare individual listings, prices and locations.</p></div><Link to={`/animals?species=${encodeURIComponent(slug)}`}>Browse all listings <ArrowIcon /></Link></div>
        
        {speciesListings.isLoading ? <SectionLoader label="Finding available animals" /> : null}
        {speciesListings.data?.length ? <div className="cards">{speciesListings.data.map((listing) => <AnimalCard key={listing.id} listing={listing} />)}</div> : null}
        {!speciesListings.isLoading && !speciesListings.isError && !speciesListings.data?.length ? <EmptyState title={`No ${detail.data.common_name.toLowerCase()} listed just yet`}>There are no published seller listings at the moment. Please check again later.</EmptyState> : null}
      </section>
      <section className="breed-directory-section" aria-labelledby="breed-directory-title">
        <div className="section-head"><div><span className="editorial-label">BREEDS & VARIETIES</span><h2 id="breed-directory-title">Find the right {detail.data.common_name.toLowerCase()}</h2><p>Choose a breed to see individual animals currently offered by sellers.</p></div></div>
        <div className="breed-directory-grid">{detail.data.breeds.map((breed) => (
          <Link className="breed-directory-card breed-marketplace-card" key={breed.slug} to={"/species/" + encodeURIComponent(breed.slug)}>
            {(() => { const image = cataloguePhotos.data?.breeds[`${slug}/${breed.slug}`]?.[0]; return image ? <div className="breed-marketplace-image"><img src={cataloguePhotoUrl(image.src)} alt={image.alt || breed.name} loading="lazy" /></div> : <div className="breed-marketplace-image breed-marketplace-image-empty" aria-hidden="true" />; })()}
            <div className="breed-directory-copy"><h3>{breed.name}</h3>{breed.description ? <p>{breed.description}</p> : null}{breed.adult_size ? <small>{breed.adult_size}</small> : null}<span>View available {breed.name} <b aria-hidden="true"><ArrowIcon /></b></span></div>
          </Link>
        ))}</div>
      </section>

    </div>
  );
}
