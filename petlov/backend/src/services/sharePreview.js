const { env } = require('../config/env');
const { getByPublicId } = require('./listingService');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function absoluteUrl(pathOrUrl) {
  if (!pathOrUrl) return `${env.appUrl}/media/catalogue/golden-retriever-1.jpg`;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return new URL(pathOrUrl, env.appUrl).href;
}

function truncate(text, max = 180) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trim()}…`;
}

async function animalPage(publicId) {
  const { listing } = await getByPublicId(publicId);
  const photo = (listing.media || []).find((item) => item.kind === 'photo') || listing.media?.[0];
  const pageUrl = absoluteUrl(`/animals/${listing.id}`);
  const imageUrl = absoluteUrl(photo?.url || '/media/catalogue/golden-retriever-1.jpg');
  const title = `${listing.animal?.name || listing.title} · Loving Hearts Pet`;
  const description = truncate(
    listing.summary
      || listing.description
      || `${listing.animal?.name || 'An animal'} listed on Loving Hearts Pet${listing.location?.city ? ` in ${listing.location.city}` : ''}.`,
  );
  const imageType = photo?.mimeType || 'image/jpeg';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}"/>
  <link rel="canonical" href="${escapeHtml(pageUrl)}"/>
  <meta property="og:type" content="website"/>
  <meta property="og:site_name" content="Loving Hearts Pet"/>
  <meta property="og:title" content="${escapeHtml(title)}"/>
  <meta property="og:description" content="${escapeHtml(description)}"/>
  <meta property="og:url" content="${escapeHtml(pageUrl)}"/>
  <meta property="og:image" content="${escapeHtml(imageUrl)}"/>
  <meta property="og:image:alt" content="${escapeHtml(listing.animal?.name || listing.title)}"/>
  <meta property="og:image:type" content="${escapeHtml(imageType)}"/>
  <meta name="twitter:card" content="summary_large_image"/>
  <meta name="twitter:title" content="${escapeHtml(title)}"/>
  <meta name="twitter:description" content="${escapeHtml(description)}"/>
  <meta name="twitter:image" content="${escapeHtml(imageUrl)}"/>
  <meta http-equiv="refresh" content="0;url=${escapeHtml(pageUrl)}"/>
</head>
<body>
  <p><a href="${escapeHtml(pageUrl)}">View ${escapeHtml(listing.animal?.name || 'this animal')} on Loving Hearts Pet</a></p>
</body>
</html>`;
}

module.exports = { animalPage };
