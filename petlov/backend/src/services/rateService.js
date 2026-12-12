const { query } = require('../config/db');
const { AppError } = require('../utils/errors');
const { assetByCode } = require('../integrations/chain/assets');
const { fetchJson } = require('../integrations/chain/http');

const MAX_AGE_MS = Number(process.env.RATE_MAX_AGE_SECONDS || 120) * 1000;
const cache = new Map();

function readRate(raw, id) {
  const match = raw.match(new RegExp(`"${id}"\\s*:\\s*\\{[^}]*"usd"\\s*:\\s*("?)([0-9]+(?:\\.[0-9]+)?)\\1`));
  if (!match) return null;
  return match[2];
}

async function liveRate(assetCode) {
  const asset = assetByCode(assetCode);
  if (!asset) throw new AppError(400, 'asset_unavailable', 'That asset is not available.');
  const cached = cache.get(assetCode);
  if (cached && Date.now() - cached.at < MAX_AGE_MS) return cached;
  const url = `https://api.coingecko.com/api/v3/simple/price?ids=${asset.coingecko}&vs_currencies=usd&precision=8`;
  let raw;
  try {
    const response = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'PetlovPaymentMonitor/1.0' } });
    raw = await response.text();
    if (!response.ok) throw new Error('rate');
  } catch (error) {
    throw new AppError(503, 'rate_unavailable', 'A current exchange rate is not available. Payment cannot be started.');
  }
  const rate = readRate(raw, asset.coingecko);
  if (!rate || !/^\d+(\.\d+)?$/.test(rate) || Number(rate) <= 0) {
    throw new AppError(503, 'rate_unavailable', 'A current exchange rate is not available. Payment cannot be started.');
  }
  const observed = { rate, source: 'coingecko', at: Date.now() };
  cache.set(assetCode, observed);
  await query(
    'INSERT INTO rate_observations (asset_code, currency_code, rate_text, source) VALUES (?, ?, ?, ?)',
    [assetCode, 'USD', rate, 'coingecko'],
  ).catch(() => {});
  return observed;
}

async function fiatToUsdMinor(amountMinor, currency, scale) {
  if (currency === 'USD') return { amountMinor, rate: '1' };
  let payload;
  try {
    payload = await fetchJson(`https://api.frankfurter.app/latest?from=${encodeURIComponent(currency)}&to=USD`);
  } catch (error) {
    throw new AppError(503, 'rate_unavailable', 'A current exchange rate is not available. Payment cannot be started.');
  }
  const rate = payload && payload.rates && payload.rates.USD;
  const text = String(rate || '');
  if (!/^\d+(\.\d+)?$/.test(text)) {
    throw new AppError(503, 'rate_unavailable', 'A current exchange rate is not available. Payment cannot be started.');
  }
  const [whole, fraction = ''] = text.split('.');
  const rateScale = 8;
  const rateMinor = BigInt(whole) * (10n ** BigInt(rateScale)) + BigInt((fraction + '0'.repeat(rateScale)).slice(0, rateScale));
  const usd = (BigInt(amountMinor) * rateMinor) / (10n ** BigInt(Number(scale) + 8 - 2));
  return { amountMinor: usd, rate: text };
}

function health() {
  const ages = [...cache.values()].map((item) => Date.now() - item.at);
  return {
    source: 'coingecko',
    cached: cache.size,
    oldestSeconds: ages.length ? Math.round(Math.max(...ages) / 1000) : null,
    maxAgeSeconds: MAX_AGE_MS / 1000,
  };
}

module.exports = { liveRate, fiatToUsdMinor, health, readRate };
