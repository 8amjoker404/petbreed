const { toMinor, formatMinor } = require('../../utils/money');
const { assetByCode, tokenFor } = require('./assets');

function baseUnits(text, scale) {
  const [whole, fraction = ''] = String(text).split('.');
  return `${whole}${fraction.padEnd(scale, '0').slice(0, scale)}`.replace(/^0+(?=\d)/, '');
}

function paymentUri(quote) {
  const amount = String(quote.crypto_amount);
  const token = tokenFor(quote.asset_code, quote.network_code);
  if (quote.network_code === 'bitcoin') return `bitcoin:${quote.pay_address}?amount=${amount}`;
  if (quote.asset_code === 'ETH') return `ethereum:${quote.pay_address}?value=${baseUnits(amount, 18)}`;
  if (quote.asset_code === 'BNB') return `ethereum:${quote.pay_address}@56?value=${baseUnits(amount, 18)}`;
  if (token && token.standard === 'erc20') {
    return `ethereum:${token.contract}/transfer?address=${quote.pay_address}&uint256=${baseUnits(amount, token.scale)}`;
  }
  if (quote.network_code === 'solana') {
    return `solana:${quote.pay_address}?amount=${amount}${token ? `&spl-token=${token.contract}` : ''}`;
  }
  return quote.pay_address;
}

function quoteMinor(fiatMinor, fiatScale, rateText, assetScale) {
  const rateMinor = toMinor(rateText, 8);
  if (rateMinor <= 0n) throw new Error('rate');
  const exponent = BigInt(assetScale + 8 - Number(fiatScale));
  const numerator = BigInt(fiatMinor) * (10n ** exponent);
  const quotient = numerator / rateMinor;
  return numerator % rateMinor === 0n ? quotient : quotient + 1n;
}

function formatQuote(fiatMinor, fiatScale, rateText, assetCode) {
  const asset = assetByCode(assetCode);
  const minor = quoteMinor(fiatMinor, fiatScale, rateText, asset.scale);
  return { minor, text: formatMinor(minor, asset.scale), scale: asset.scale };
}

function attribute(quotes, transfer) {
  const amount = formatMinor(toMinor(transfer.amount, transfer.scale), transfer.scale);
  const matches = quotes.filter((quote) => {
    const expected = formatMinor(toMinor(quote.crypto_amount, transfer.scale), transfer.scale);
    const sameAddress = String(quote.pay_address).toLowerCase() === String(transfer.to).toLowerCase();
    const sameContract = !transfer.contract || !quote.contract || String(quote.contract).toLowerCase() === String(transfer.contract).toLowerCase();
    return sameAddress && expected === amount && sameContract;
  });
  if (matches.length === 1) return { quote: matches[0], review: false };
  if (matches.length > 1) return { quote: null, review: true };
  return { quote: null, review: false };
}

module.exports = { quoteMinor, formatQuote, attribute, paymentUri };
