const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

// Opt in with a disposable, migrated sandbox database containing the regional payment fixtures.
test('donation checkout, retry, settlement, privacy and closure', {skip: !process.env.DONATION_TEST_DATABASE_URL}, async t => {
  process.env.DATABASE_URL = process.env.DONATION_TEST_DATABASE_URL;
  const {env} = require('../src/config/env');
  assert.equal(env.paymentMode, 'sandbox');
  const {query,pool} = require('../src/config/db');
  t.after(() => pool.end());
  const funds = require('../src/services/donationService');
  const payments = require('../src/services/paymentService');
  const user = {country_code:'US'};
  user.id = (await query("INSERT INTO users(public_id,email,password_hash,status,country_code) VALUES (?,?,?,'active','US')",
    [randomUUID(), randomUUID()+'@example.invalid','disabled'])).insertId;
  const data = {name:'Test pup',title:'Care',story:'Recovery',goal:'200',photo:'/media/catalogue/beagle-1.jpg',status:'active'};
  const {id} = await funds.save(null,data);
  const body = {amount:'25.50',donor:'Test',message:'Get well',methodCode:'crypto',assetCode:'BTC',networkCode:'bitcoin',requestId:randomUUID()};
  const current = async () => (await funds.campaigns()).rows.find(f => f.id===id);
  await assert.rejects(funds.donate(user,id,{...body,amount:'-1'}),/amount/);
  await assert.rejects(funds.donate(user,id,{...body,networkCode:'bad'}),/network/);
  const result = await funds.donate(user,id,body);
  await assert.rejects(payments.paymentView({id:0},result.paymentId),/not be found/);
  assert.deepEqual(await funds.donate(user,id,body),result);
  assert.equal(Number((await current()).raised),0);
  const view = await payments.paymentView(user,result.paymentId);
  assert.equal(view.donation,data.name);
  const event = {intentId:result.paymentId,cryptoAmount:view.quote.crypto_amount,confirmations:10,id:randomUUID()};
  assert.equal((await payments.applyVerifiedEvent(event)).status,'confirmed');
  assert.equal((await payments.applyVerifiedEvent(event)).ignored,true);
  assert.equal(Number((await current()).raised),2550);
  assert.equal(Number((await query("SELECT COUNT(*) n FROM ledger_accounts WHERE code=?",['donations:'+id]))[0].n),1);
  assert.equal((await funds.history(user))[0].message,undefined);
  assert.equal((await funds.history())[0].message,'Get well');
  await funds.save(id,{...data,status:'closed'});
  assert.equal(await current(),undefined);
  await assert.rejects(funds.donate(user,id,{...body,requestId:randomUUID()}),/unavailable/);
});
