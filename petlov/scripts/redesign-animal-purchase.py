from pathlib import Path
p=Path("/Users/mahjesty/Projects/petlov/frontend/src/pages/CatalogPages.tsx")
s=p.read_text()
s=s.replace("  const [viewer, setViewer] = useState(false);", "  const [viewer, setViewer] = useState(false);\n  const [activePhoto, setActivePhoto] = useState(0);", 1)
s=s.replace("  const photo = photos[0];", "  const photo = photos[Math.min(activePhoto, Math.max(photos.length - 1, 0))];", 1)
start=s.index("  return (", s.index("export function AnimalPage() {", s.index("export function AnimalsPage")))
end=s.index("\n  );\n}\n\nfunction ContactSeller", start)+len("\n  );")
new=r'''  return (
    <div className="animal-profile-page">
      <nav className="animal-profile-breadcrumb" aria-label="Breadcrumb">
        <Link to="/animals">Animals</Link><span>/</span><Link to={"/species/" + (animal.animal.species.slug || '')}>{animal.animal.species.name}</Link><span>/</span><span>{animal.animal.name}</span>
      </nav>
      <article className="animal-profile-layout">
        <section className="animal-profile-main">
          <div className="animal-profile-gallery">
            <div className="animal-profile-thumbs" aria-label="Animal photographs">
              {photos.map((item, index) => <button type="button" key={item.url} className={index === activePhoto ? 'is-active' : ''} onClick={() => setActivePhoto(index)} aria-label={"Show photograph " + (index + 1)}><img src={item.url} alt="" /></button>)}
            </div>
            <button className="animal-profile-hero-photo" type="button" onClick={() => photo && setViewer(true)} disabled={!photo} aria-label="View animal photograph">
              {photo ? <img src={photo.url} alt={animal.animal.name + ", " + (animal.animal.breed?.name || animal.animal.species.name)} /> : <span className="animal-profile-no-photo"><span>♡</span><strong>Photographs coming soon</strong><small>The seller has not uploaded photographs of this animal yet.</small></span>}
              {photos.length > 1 ? <span className="animal-photo-counter">{activePhoto + 1} / {photos.length}</span> : null}
            </button>
          </div>
          <div className="animal-profile-title-row">
            <div><span className="animal-profile-eyebrow">{animal.animal.species.name}{animal.animal.breed?.name ? " · " + animal.animal.breed.name : ''}</span><h1>{animal.animal.name}</h1><p>{animal.location.city}, {animal.location.countryCode}</p></div>
            <SaveControl type="animal" id={animal.id} />
          </div>
          <div className="animal-profile-facts">
            <div><span>Breed</span><strong>{animal.animal.breed?.name || 'Not specified'}</strong></div>
            <div><span>Age</span><strong>{ageLabel(animal.animal.dateOfBirth)}</strong></div>
            <div><span>Sex</span><strong>{animal.animal.sex || 'Not recorded'}</strong></div>
            <div><span>Species</span><strong>{animal.animal.species.name}</strong></div>
          </div>
          <section className="animal-profile-section"><span className="animal-profile-eyebrow">ABOUT THIS ANIMAL</span><h2>Getting to know {animal.animal.name}</h2><p className="animal-profile-description">{animal.description || animal.summary}</p></section>
          <section className="animal-profile-section animal-seller-panel">
            <div className="animal-seller-avatar">{(animal.seller.name || 'P').slice(0, 1).toUpperCase()}</div>
            <div><span className="animal-profile-eyebrow">LISTED BY</span><h3>{animal.seller.name}</h3><p>{animal.seller.verified ? 'Verified seller' : 'Seller'}{animal.seller.city ? " · " + animal.seller.city : ''}</p></div>
            {animal.seller.verified ? <span className="animal-verified">✓ Verified</span> : null}
          </section>
          {(animal.healthSummary || animal.vaccinationSummary || animal.collectionNotes) ? <section className="animal-profile-section"><span className="animal-profile-eyebrow">CARE & COLLECTION</span><h2>Important details</h2>{animal.healthSummary ? <p><strong>Health:</strong> {animal.healthSummary}</p> : null}{animal.vaccinationSummary ? <p><strong>Vaccination:</strong> {animal.vaccinationSummary}</p> : null}{animal.collectionNotes ? <p><strong>Collection:</strong> {animal.collectionNotes}</p> : null}</section> : null}
          {account && animal.seller.userId ? <ContactSeller userId={animal.seller.userId} name={animal.animal.name} /> : null}
        </section>
        <aside className="animal-purchase-column">
          <section className="animal-purchase-card">
            <span className="animal-profile-eyebrow">{animal.purpose === 'sale' ? 'AVAILABLE FOR PURCHASE' : 'ADOPTION & REHOMING'}</span>
            <h2>{animal.animal.name}</h2>
            <div className="animal-purchase-price">{animal.purpose === 'sale' ? <Price amount={fee} currency={animal.currency} /> : fee ? <><span>Adoption fee</span><Price amount={fee} currency={animal.currency} /></> : <strong>No adoption fee</strong>}</div>
            <p className="animal-purchase-location">{animal.location.city}, {animal.location.countryCode}</p>
            {animal.purpose !== 'sale' ? <AdoptionForm id={animal.id} /> : !purchasable ? <div className="animal-purchase-notice">This animal is not currently available to purchase.</div> : account ? (
              <form id="purchase" className="animal-checkout-form" onSubmit={(event) => { event.preventDefault(); setError(''); checkout.mutate(new FormData(event.currentTarget)); }}>
                <div className="animal-checkout-step"><span>01</span><div><h3>Prepare for their arrival</h3><p>Confirm the essential care items before making a reservation.</p></div></div>
                {care.isLoading ? <SectionLoader label="Checking care requirements" /> : null}
                {care.isError ? <p className="error">Care requirements could not be loaded. Please try again.</p> : null}
                {(care.data?.groups.essential || []).map((item) => <fieldset className="animal-care-item" key={item.code}>
                  <legend>{item.title}<span>Essential</span></legend><p>{item.description}</p>
                  <label className="animal-care-option"><input type="radio" name={item.code + '-decision'} value="already_owned" defaultChecked /><span><strong>I already have this</strong><small>I will provide it for this animal.</small></span></label>
                  {item.options[0] ? <label className="animal-care-option"><input type="radio" name={item.code + '-decision'} value="purchase" /><span><strong>Include a compatible product</strong><small>{item.options[0].productName} · <Price amount={item.options[0].price} currency={item.options[0].currency} /></small></span></label> : null}
                  <input type="hidden" name={item.code + '-sku'} value={item.options[0]?.sku || ''} />
                  {item.evidenceRequired ? <label className="field animal-evidence-field"><span>Describe what you already have</span><textarea name={item.code + '-evidence'} placeholder="Add a short note…" /></label> : null}
                </fieldset>)}
                {care.isSuccess && !(care.data?.groups.essential || []).length ? <p className="animal-care-empty">No additional essential products are required for this listing.</p> : null}
                <div className="animal-checkout-step"><span>02</span><div><h3>Choose how to pay</h3><p>Payment methods depend on your account region.</p></div></div>
                {methods.isLoading ? <SectionLoader label="Checking payment availability" /> : null}
                {methods.isError ? <p className="error">Payment methods could not be loaded. Please try again.</p> : null}
                {(methods.data || []).map((method) => <label className={"animal-payment-method " + (method.availability !== 'available' ? 'is-disabled ' : '') + (activePaymentMethod === method.code ? 'is-selected' : '')} key={method.code}>
                  <input type="radio" name="method" value={method.code} disabled={method.availability !== 'available'} checked={activePaymentMethod === method.code} onChange={() => setActivePaymentMethod(method.code)} />
                  <span><strong>{method.name}</strong><small>{method.availability === 'available' ? 'Available for this purchase' : method.message || 'Not available in your region'}</small></span><i>{activePaymentMethod === method.code ? '✓' : ''}</i>
                </label>)}
                {(() => { const selected = (methods.data || []).find((method) => method.code === activePaymentMethod); return selected?.kind === 'crypto' ? <label className="field animal-asset-field"><span>Choose cryptocurrency</span><select name="asset" defaultValue="BTC"><option value="BTC">Bitcoin (BTC)</option><option value="ETH">Ethereum (ETH)</option><option value="USDC">USD Coin (USDC)</option></select></label> : null; })()}
                {error ? <p className="animal-checkout-error" role="alert">{error}</p> : null}
                <div className="animal-order-summary"><div><span>Animal price</span><strong><Price amount={fee} currency={animal.currency} /></strong></div><small>Applicable taxes, fees and any additional care products are calculated in your order.</small></div>
                <Button type="submit" pending={checkout.isPending} disabled={care.isLoading || care.isError || methods.isLoading || methods.isError || !activePaymentMethod}>Continue to secure checkout <span>↗</span></Button>
                <p className="animal-checkout-footnote">Your reservation is time-limited. Payment confirmation and animal handover are separate steps.</p>
              </form>
            ) : <div className="animal-signin-panel"><p>Sign in to review the care requirements, reserve {animal.animal.name} and continue to secure checkout.</p><Button type="button" onClick={() => navigate('/login')}>Sign in to continue</Button><Link to="/register">Create an account</Link></div>}
          </section>
          <div className="animal-trust-note"><span>♡</span><p><strong>Care comes first.</strong> Essential welfare requirements are checked before a purchase can proceed.</p></div>
        </aside>
      </article>
      {related.data?.length ? <section className="section animal-related"><div className="section-head"><div><span className="animal-profile-eyebrow">MORE TO DISCOVER</span><h2 className="section-title">Other animals you may like</h2></div><Link to="/animals">Browse all animals ↗</Link></div><div className="cards">{related.data.map((item) => <AnimalCard key={item.id} listing={item} />)}</div></section> : null}
      <div className="animal-mobile-buybar"><div><small>{animal.animal.name}</small><strong>{animal.purpose === 'sale' ? <Price amount={fee} currency={animal.currency} /> : 'Adoption'}</strong></div><a href={animal.purpose === 'sale' ? (account ? '#purchase' : '/login') : '#purchase'}>{animal.purpose === 'sale' ? 'Continue' : 'Apply to adopt'} ↗</a></div>
      <Dialog open={viewer} title={animal.animal.name + ' · Photograph'} onClose={() => setViewer(false)}>{photo ? <img src={photo.url} alt={animal.animal.name} /> : null}</Dialog>
    </div>
  );'''
p.write_text(s[:start]+new+s[end:])
css=r'''
/* Animal listing profile and purchase journey */
.animal-profile-page{max-width:1320px;margin:0 auto;padding:24px 0 96px;color:#203e53}
.animal-profile-breadcrumb{display:flex;align-items:center;gap:10px;margin:0 0 20px;color:#8295a2;font-size:12px}
.animal-profile-breadcrumb a{color:#52778e;text-decoration:none}
.animal-profile-layout{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(340px,.78fr);gap:clamp(24px,4vw,58px);align-items:start}
.animal-profile-main{min-width:0}
.animal-profile-gallery{display:grid;grid-template-columns:76px minmax(0,1fr);gap:12px}
.animal-profile-thumbs{display:flex;flex-direction:column;gap:9px}
.animal-profile-thumbs button{padding:0;border:2px solid transparent;border-radius:10px;overflow:hidden;background:#e7f0f5;height:76px;cursor:pointer}
.animal-profile-thumbs button.is-active{border-color:#365c73}
.animal-profile-thumbs img{width:100%;height:100%;object-fit:cover}
.animal-profile-hero-photo{position:relative;display:grid;place-items:center;min-width:0;min-height:430px;max-height:650px;padding:0;border:0;border-radius:16px;overflow:hidden;background:#e7f0f5;cursor:zoom-in}
.animal-profile-hero-photo:disabled{cursor:default}
.animal-profile-hero-photo>img{width:100%;height:100%;min-height:430px;max-height:650px;object-fit:cover}
.animal-profile-no-photo{display:flex;flex-direction:column;align-items:center;gap:10px;max-width:270px;padding:28px;text-align:center;color:#5e7889}
.animal-profile-no-photo>span{font-size:40px;color:#8ca9b8}
.animal-profile-no-photo strong{font-size:17px;color:#36566a}
.animal-profile-no-photo small{font-size:12px;line-height:1.6}
.animal-photo-counter{position:absolute;right:14px;bottom:14px;padding:6px 10px;border-radius:30px;background:#f8fcffe8;color:#203e53;font-size:11px;font-weight:750}
.animal-profile-title-row{display:flex;align-items:center;justify-content:space-between;gap:20px;margin:28px 0 20px}
.animal-profile-title-row h1{margin:5px 0 4px;font-size:clamp(34px,4vw,48px);line-height:1.06;letter-spacing:-.055em;color:#203e53}
.animal-profile-title-row p{margin:0;color:#708797;font-size:13px}
.animal-profile-eyebrow{display:block;color:#7391a3;font-size:10px;font-weight:800;letter-spacing:.14em;text-transform:uppercase}
.animal-profile-facts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-block:1px solid #dce7ee;padding:17px 0;margin:20px 0 30px;gap:12px}
.animal-profile-facts>div{display:flex;flex-direction:column;gap:5px;min-width:0}
.animal-profile-facts span{font-size:11px;color:#7d909d}
.animal-profile-facts strong{font-size:13px;color:#29495d;overflow-wrap:anywhere}
.animal-profile-section{margin:28px 0}
.animal-profile-section h2{margin:8px 0 12px;font-size:22px;letter-spacing:-.035em;color:#203e53}
.animal-profile-description,.animal-profile-section>p{max-width:68ch;color:#5e7484;font-size:14px;line-height:1.8;white-space:pre-wrap}
.animal-seller-panel{display:flex;align-items:center;gap:14px;padding:18px;border:1px solid #dce7ee;border-radius:13px;background:#ffffffa8}
.animal-seller-avatar{width:46px;height:46px;display:grid;place-items:center;flex:none;border-radius:50%;background:#e7f0f5;color:#365c73;font-size:18px;font-weight:750}
.animal-seller-panel h3{margin:4px 0;font-size:15px}
.animal-seller-panel p{margin:0;color:#758b99;font-size:12px}
.animal-verified{margin-left:auto;color:#2f7557;font-size:11px;font-weight:750;white-space:nowrap}
.animal-purchase-column{position:sticky;top:100px;min-width:0}
.animal-purchase-card{padding:clamp(20px,2.5vw,30px);border:1px solid #dce7ee;border-radius:16px;background:#fff;box-shadow:0 14px 40px #34556e0b}
.animal-purchase-card>h2{margin:8px 0 4px;font-size:25px;letter-spacing:-.04em}
.animal-purchase-price{display:flex;align-items:baseline;gap:9px;margin:10px 0;color:#203e53;font-size:25px;font-weight:750}
.animal-purchase-price>span{font-size:12px;color:#718797;font-weight:500}
.animal-purchase-location{margin:0 0 20px;color:#718797;font-size:12px}
.animal-signin-panel{padding-top:16px;border-top:1px solid #e4edf2}
.animal-signin-panel p{color:#61798a;font-size:13px;line-height:1.65}
.animal-signin-panel .btn{width:100%;min-height:50px}
.animal-signin-panel>a{display:block;margin-top:13px;text-align:center;color:#365c73;font-size:12px;font-weight:700;text-decoration:none}
.animal-checkout-form{display:grid;gap:14px}
.animal-checkout-step{display:flex;align-items:flex-start;gap:11px;padding-top:16px;border-top:1px solid #e5edf2}
.animal-checkout-step>span{display:grid;place-items:center;width:27px;height:27px;flex:none;border-radius:50%;background:#eaf2f7;color:#365c73;font-size:10px;font-weight:800}
.animal-checkout-step h3{margin:0 0 4px;font-size:14px;color:#29495d}
.animal-checkout-step p{margin:0;color:#7a8e9b;font-size:11px;line-height:1.55}
.animal-care-item{min-width:0;margin:0;padding:13px;border:1px solid #e0eaf0;border-radius:11px}
.animal-care-item legend{padding:0 4px;color:#29495d;font-size:13px;font-weight:750}
.animal-care-item legend span{margin-left:8px;color:#a56d42;font-size:9px;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
.animal-care-item>p{margin:0 0 9px;color:#728795;font-size:11px;line-height:1.55}
.animal-care-option{display:flex;align-items:flex-start;gap:9px;padding:9px 0;cursor:pointer}
.animal-care-option input{margin-top:3px;accent-color:#365c73}
.animal-care-option>span{display:grid;gap:3px}
.animal-care-option strong{font-size:11px;color:#36566a}
.animal-care-option small{font-size:10px;color:#7b8f9d}
.animal-evidence-field{margin-top:8px}
.animal-evidence-field>span,.animal-asset-field>span{font-size:11px}
.animal-evidence-field textarea{min-height:65px;font-size:12px}
.animal-payment-method{display:flex;align-items:center;gap:10px;padding:12px;border:1px solid #dce7ee;border-radius:10px;cursor:pointer;transition:border-color .18s,background .18s}
.animal-payment-method.is-selected{border-color:#6d9ab2;background:#f2f8fb}
.animal-payment-method.is-disabled{opacity:.55;cursor:not-allowed}
.animal-payment-method input{accent-color:#365c73}
.animal-payment-method>span{display:grid;gap:3px;flex:1}
.animal-payment-method strong{font-size:12px}
.animal-payment-method small{font-size:10px;color:#788d9a;line-height:1.45}
.animal-payment-method>i{font-style:normal;color:#2d7557;font-weight:800}
.animal-asset-field select{width:100%}
.animal-order-summary{padding:14px 0;border-top:1px solid #e2ebf0;border-bottom:1px solid #e2ebf0}
.animal-order-summary>div{display:flex;justify-content:space-between;gap:12px;font-size:12px}
.animal-order-summary>div>span{color:#718797}
.animal-order-summary small{display:block;margin-top:8px;color:#8496a2;font-size:10px;line-height:1.5}
.animal-checkout-form>.btn{width:100%;min-height:52px}
.animal-checkout-footnote{margin:0;color:#8798a3;font-size:10px;line-height:1.55;text-align:center}
.animal-checkout-error{margin:0;padding:10px 12px;border-radius:8px;background:#fff2ef;color:#a33f35;font-size:12px}
.animal-care-empty,.animal-purchase-notice{padding:12px;border-radius:9px;background:#f3f7f9;color:#607a8b;font-size:12px;line-height:1.55}
.animal-trust-note{display:flex;gap:11px;margin-top:14px;padding:15px;border-radius:11px;background:#eaf2f7;color:#526f81}
.animal-trust-note>span{font-size:22px}
.animal-trust-note p{margin:0;font-size:11px;line-height:1.6}
.animal-trust-note strong{display:block;color:#29495d}
.animal-related{margin-top:70px}
.animal-related .section-head a{font-size:12px;color:#365c73;text-decoration:none;font-weight:700}
.animal-mobile-buybar{display:none}
@media(max-width:900px){.animal-profile-page{width:calc(100% - 32px)}.animal-profile-layout{grid-template-columns:minmax(0,1.35fr) minmax(300px,.85fr);gap:20px}.animal-profile-gallery{grid-template-columns:58px minmax(0,1fr);gap:8px}.animal-profile-thumbs button{height:58px}.animal-profile-hero-photo,.animal-profile-hero-photo>img{min-height:340px}.animal-profile-facts{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:700px){.animal-profile-page{width:calc(100% - 28px);padding-top:15px;padding-bottom:100px}.animal-profile-layout{grid-template-columns:1fr;gap:18px}.animal-purchase-column{position:static;grid-row:1}.animal-profile-main{grid-row:2}.animal-purchase-card{padding:19px}.animal-profile-gallery{grid-template-columns:54px minmax(0,1fr)}.animal-profile-thumbs button{height:54px}.animal-profile-hero-photo,.animal-profile-hero-photo>img{min-height:290px;max-height:440px}.animal-profile-title-row{margin:20px 0 15px}.animal-profile-title-row h1{font-size:34px}.animal-profile-facts{padding:13px 0;margin:16px 0 22px}.animal-profile-section{margin:22px 0}.animal-mobile-buybar{position:fixed;z-index:7;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 16px calc(11px + env(safe-area-inset-bottom));border-top:1px solid #dce7ee;background:#ffffffed;backdrop-filter:blur(16px)}.animal-mobile-buybar>div{display:grid;gap:2px}.animal-mobile-buybar small{font-size:10px;color:#7a8e9b}.animal-mobile-buybar strong{font-size:13px;color:#203e53}.animal-mobile-buybar a{display:inline-flex;align-items:center;gap:8px;padding:11px 16px;border-radius:9px;background:#365c73;color:#fff;text-decoration:none;font-size:12px;font-weight:750}}
@media(max-width:420px){.animal-profile-breadcrumb{font-size:10px;gap:6px}.animal-profile-hero-photo,.animal-profile-hero-photo>img{min-height:245px}.animal-profile-facts{gap:12px 8px}.animal-profile-facts strong{font-size:12px}}
@media(prefers-reduced-motion:reduce){.animal-profile-thumbs button,.animal-payment-method{transition:none}}
'''
csspath=Path("frontend/src/styles/global.css")
csspath.write_text(csspath.read_text()+"\n"+css)
