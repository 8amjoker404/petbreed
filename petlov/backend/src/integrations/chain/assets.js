const ASSETS = [
  { code: 'BTC', name: 'Bitcoin', scale: 8, networks: ['bitcoin'], coingecko: 'bitcoin' },
  { code: 'ETH', name: 'Ether', scale: 18, networks: ['ethereum'], coingecko: 'ethereum' },
  { code: 'USDT', name: 'Tether', scale: 6, networks: ['ethereum', 'tron'], coingecko: 'tether' },
  { code: 'USDC', name: 'USD Coin', scale: 6, networks: ['ethereum', 'solana'], coingecko: 'usd-coin' },
  { code: 'SOL', name: 'Solana', scale: 9, networks: ['solana'], coingecko: 'solana' },
  { code: 'BNB', name: 'BNB', scale: 18, networks: ['bnb'], coingecko: 'binancecoin' },
];

const CONFIRMATIONS = { bitcoin: 3, ethereum: 12, tron: 20, solana: 32, bnb: 15 };

const TOKENS = {
  'USDT:ethereum': { standard: 'erc20', contract: '0xdac17f958d2ee523a2206206994597c13d831ec7', scale: 6 },
  'USDC:ethereum': { standard: 'erc20', contract: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', scale: 6 },
  'USDT:tron': { standard: 'trc20', contract: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', scale: 6 },
  'USDC:solana': { standard: 'spl', contract: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', scale: 6 },
};

function assetByCode(code) {
  return ASSETS.find((item) => item.code === code) || null;
}

function tokenFor(assetCode, networkCode) {
  return TOKENS[`${assetCode}:${networkCode}`] || null;
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/;

function validateAddress(networkCode, address) {
  const value = String(address || '').trim();
  if (!value || /[\s]/.test(value)) return false;
  if (networkCode === 'bitcoin') {
    if (/^bc1[02-9ac-hj-np-z]{11,71}$/.test(value)) return true;
    return /^[13][1-9A-HJ-NP-Za-km-z]{24,33}$/.test(value);
  }
  if (networkCode === 'ethereum' || networkCode === 'bnb') {
    return /^0x[a-fA-F0-9]{40}$/.test(value) && value.toLowerCase() !== `0x${'0'.repeat(40)}`;
  }
  if (networkCode === 'tron') return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(value);
  if (networkCode === 'solana') return BASE58.test(value) && value.length >= 32 && value.length <= 44;
  return false;
}

module.exports = { ASSETS, CONFIRMATIONS, TOKENS, assetByCode, tokenFor, validateAddress };
