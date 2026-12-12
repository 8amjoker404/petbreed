const test = require('node:test');
const assert = require('node:assert/strict');
const { requireReauthUnless } = require('../src/middleware/auth');
const { skipsPasswordConfirmation } = require('../src/services/refundWorkflow');

const gate = requireReauthUnless((req) => skipsPasswordConfirmation(req.body && req.body.action));

test('an administrator can edit a receiving address without confirming a password', () => {
  let continued = false;
  gate({ body: { action: 'edit_wallet' }, session: null }, {}, (error) => {
    assert.equal(error, undefined);
    continued = true;
  });
  assert.equal(continued, true);
});

test('an administrator can approve a refund without confirming a password', () => {
  let continued = false;
  gate({ body: { action: 'approve' }, session: null }, {}, (error) => {
    assert.equal(error, undefined);
    continued = true;
  });
  assert.equal(continued, true);
});

test('an administrator can mark a refund sent without confirming a password', () => {
  let continued = false;
  gate({ body: { action: 'sent' }, session: null }, {}, (error) => {
    assert.equal(error, undefined);
    continued = true;
  });
  assert.equal(continued, true);
});

test('requesting a new wallet still requires a password confirmation', () => {
  let error;
  gate({ body: { action: 'request_wallet' }, session: null }, {}, (err) => { error = err; });
  assert.equal(error && error.code, 'reauthentication_required');
});
