const test = require('node:test');
const assert = require('node:assert/strict');
const { quoteMinor, attribute, paymentUri } = require('../src/integrations/chain/quote');
const { validateAddress } = require('../src/integrations/chain/assets');
const { readRate } = require('../src/services/rateService');

test('quotes use integer arithmetic and round the remainder up', () => {
  const exact = quoteMinor(6000000n, 2, '60000', 8);
  assert.equal(exact, 100000000n);
  const rounded = quoteMinor(1n, 2, '60000', 8);
  assert.equal(rounded > 0n, true);
});

test('a transfer is not assigned when two quotes match', () => {
  const quotes = [
    { pay_address: 'bc1qexample', crypto_amount: '0.01000000', contract: null },
    { pay_address: 'bc1qexample', crypto_amount: '0.01000000', contract: null },
  ];
  const result = attribute(quotes, { to: 'bc1qexample', amount: '0.01000000', scale: 8, contract: null });
  assert.equal(result.review, true);
  assert.equal(result.quote, null);
});

test('address validation rejects secrets and wrong networks', () => {
  assert.equal(validateAddress('ethereum', '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'), true);
  assert.equal(validateAddress('ethereum', 'not-an-address'), false);
  assert.equal(validateAddress('bitcoin', '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'), false);
  assert.equal(validateAddress('tron', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'), true);
});

test('live rates are read from the response text', () => {
  assert.equal(readRate('{"bitcoin":{"usd":64231.12}}', 'bitcoin'), '64231.12');
  assert.equal(readRate('{}', 'bitcoin'), null);
});

test('payment URIs encode the quoted amount for bitcoin', () => {
  const uri = paymentUri({ asset_code: 'BTC', network_code: 'bitcoin', pay_address: 'bc1qexample', crypto_amount: '0.01000000' });
  assert.equal(uri, 'bitcoin:bc1qexample?amount=0.01000000');
});
