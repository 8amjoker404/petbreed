import { Link } from 'react-router-dom';
import { Price, SaveControl, Status, ArrowIcon } from './ui';

export type ListingCardData = {
  id: string;
  title: string;
  purpose: string;
  intendedUse?: string;
  quantity?: number;
  conditionNotes?: string | null;
  viewCount?: number;
  enquiryCount?: number;
  status?: string;
  price: string | null;
  adoptionFee?: string | null;
  currency: string;
  location: { city: string; countryCode: string };
  animal: { name: string; dateOfBirth?: string | null; species: { name: string; slug?: string }; breed?: { name: string } | null };
  seller?: { name: string; verified: boolean; isPlatformListing?: boolean; displayLabel?: string; city?: string | null; profileSlug?: string | null };
  priceBasis?: 'seller_asking' | 'platform_asking' | 'market_reference';
  pricingNote?: string | null;
  marketReference?: { price: string | null; priceMin: string | null; priceMax: string | null; currency: string; unit: string; sourceName: string; sourceUrl: string; observedOn: string; notes?: string | null } | null;
  media?: { url: string; kind: string }[];
};

export function ageLabel(iso?: string | null) {
  if (!iso) return 'Age not recorded';
  const born = new Date(iso);
  if (Number.isNaN(born.getTime())) return 'Age not recorded';
  const days = Math.floor((Date.now() - born.getTime()) / 86400000);
  if (days < 0) return 'Age not recorded';
  if (days < 60) return days === 1 ? '1 day' : `${days} days`;
  const wholeMonths = Math.floor(days / 30);
  if (days < 365) return wholeMonths === 1 ? '1 month' : `${wholeMonths} months`;
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  return months ? `${years} yr ${months} mo` : `${years} yr`;
}

export function AnimalCard({ listing }: { listing: ListingCardData }) {
  const photo = listing.media?.find((item) => item.kind === 'photo');
  const fee = listing.purpose === 'sale' ? listing.price : listing.adoptionFee;
  return (
    <article className="card">
      <Link to={`/animals/${listing.id}`} className="card-primary">
        <div className="card-media">
          {photo ? <img src={photo.url} alt={listing.animal.name} width={800} height={600} /> : (
            <div className="placeholder"><small>Seller photograph has not been added. This panel is not a picture of {listing.animal.name}.</small></div>
          )}
        </div>
        <div className="card-body">
          <h3>{listing.animal.name}</h3>
          <p>{listing.animal.breed?.name || listing.animal.species.name} · {ageLabel(listing.animal.dateOfBirth)}</p>
          <p>{listing.location.city}, {listing.location.countryCode}</p>
        </div>
      </Link>
      {listing.seller?.name ? (
        listing.seller.profileSlug
          ? <Link className="animal-card-origin" to={'/sellers/' + listing.seller.profileSlug}>Listed by {listing.seller.name}</Link>
          : <span className="animal-card-origin">Listed by {listing.seller.name}</span>
      ) : null}
      <div className="card-actions animal-card-actions">
        <div className="animal-card-price-block"><span className="animal-card-price">{listing.purpose === 'sale' ? (fee ? <Price amount={fee} currency={listing.currency} /> : 'No asking price') : 'Adoption'}</span><small>Asking price</small></div>
        {listing.seller?.verified ? <Status value="verified seller" /> : null}
        <SaveControl type="animal" id={listing.id} />
        <Link className="animal-card-cta" to={`/animals/${listing.id}`}>View animal <ArrowIcon /></Link>
      </div>
    </article>
  );
}

export function ProductCard({ product }: { product: { slug: string; name: string; category?: string; price: string | null; currency: string; photo?: string | null } }) {
  return (
    <article className="card">
      <Link to={`/shop/${product.slug}`}>
        <div className="card-media">{product.photo ? <img src={product.photo} alt={product.name} width={800} height={600} /> : <div className="placeholder"><small>Photograph not available.</small></div>}</div>
        <div className="card-body">
          <h3>{product.name}</h3>
          <p>{product.category}</p>
          <Price amount={product.price} currency={product.currency} />
        </div>
      </Link>
      <div className="card-actions"><SaveControl type="product" id={product.slug} /></div>
    </article>
  );
}

export function ServiceCard({ service }: { service: { id: string; title: string; city: string; capability: string; price_minor: string; currency_code: string; provider_name?: string } }) {
  return (
    <Link className="row" to={`/services/${service.capability}`}>
      <strong>{service.title}</strong>
      <em>{service.provider_name ? `${service.provider_name} · ` : ''}{service.city}</em>
      <Price amount={service.price_minor} currency={service.currency_code} />
    </Link>
  );
}
