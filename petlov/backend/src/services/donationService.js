const { randomUUID } = require('node:crypto');
const { env } = require('../config/env');
const { query, exec, withTransaction } = require('../config/db');
const { AppError } = require('../utils/errors');
const { toMinor } = require('../utils/money');
const payments = require('./paymentService');

const sandbox = env.paymentMode === 'sandbox';
function field(value, max, label, optional = false) {
  const text = typeof value === 'string' ? value.trim() : '';
  if ((!optional && !text) || text.length > max) {
    throw new AppError(400, 'invalid_field', 'Check the ' + label + '.');
  }
  return text;
}

function dollars(value, max) {
  const amount = toMinor(value, 2);
  if (amount < 100n || amount > BigInt(max) * 100n) {
    throw new AppError(400, 'invalid_amount', 'Enter an amount between $1 and $' + max + '.');
  }
  return amount.toString();
}

// Count each paid order once, even when a provider retries a confirmation.
async function campaigns(admin = false) {
  const rows = await query(
    `SELECT f.*, COALESCE(t.raised,0) raised, COALESCE(t.gifts,0) gifts
       FROM pet_fundraisers f LEFT JOIN (
         SELECT d.fundraiser_id, SUM(o.total_minor - COALESCE(r.returned,0)) raised, COUNT(*) gifts
         FROM pet_donations d JOIN orders o ON o.id=d.order_id
         LEFT JOIN (
           SELECT i.order_id, SUM(p.amount_minor) returned
           FROM payment_intents i JOIN payment_refunds p ON p.intent_id=i.id
           WHERE p.status <> 'failed' GROUP BY i.order_id
         ) r ON r.order_id=o.id
         WHERE d.sandbox=? AND o.status IN ('paid','partially_refunded','completed')
           AND EXISTS (SELECT 1 FROM payment_intents i WHERE i.order_id=o.id AND i.status IN ('confirmed','partially_refunded'))
         GROUP BY d.fundraiser_id
       ) t ON t.fundraiser_id=f.id
       WHERE ? OR (f.status='active' AND (f.demo=0 OR ?))
       ORDER BY f.created_at DESC, f.name`, [sandbox, admin, sandbox]);
  return { sandbox, rows };
}

async function save(id, body) {
  const photo = field(body.photo, 700, 'photo URL');
  if (!/^\/media\/[\w./-]+$/.test(photo) && !/^https:\/\/[^\s/]+\/.+/.test(photo)) {
    throw new AppError(400, 'invalid_photo', 'Use an HTTPS image URL or a /media/ path.');
  }
  if (!['draft','active','closed'].includes(body.status)) {
    throw new AppError(400, 'invalid_status', 'Choose a campaign status.');
  }
  const values = [field(body.name,80,'pet name'), field(body.title,150,'title'),
    field(body.story,4000,'story'), photo, dollars(body.goal,10000000), body.status];
  if (id) {
    const result = await query('UPDATE pet_fundraisers SET name=?,title=?,story=?,photo=?,goal_minor=?,status=? WHERE id=?', [...values,id]);
    if (!result.affectedRows) throw new AppError(404,'not_found','Campaign not found.');
  } else {
    id = randomUUID();
    await query('INSERT INTO pet_fundraisers (name,title,story,photo,goal_minor,status,id) VALUES (?,?,?,?,?,?,?)', [...values,id]);
  }
  return { id };
}

async function history(user) {
  return query(
    `SELECT f.name, o.created_at, o.total_minor, i.status, i.public_id paymentId, d.sandbox
       ${user ? '' : ', d.donor_name, d.message'}
     FROM pet_donations d JOIN orders o ON o.id=d.order_id
     JOIN pet_fundraisers f ON f.id=d.fundraiser_id JOIN payment_intents i ON i.order_id=o.id
     WHERE d.sandbox=? ${user ? 'AND o.user_id=?' : ''} ORDER BY o.id DESC LIMIT 100`,
    user ? [sandbox,user.id] : [sandbox]);
}

async function donate(user, id, body) {
  const amountMinor = dollars(body.amount,10000);
  const donor = field(body.donor,100,'donor name');
  const message = field(body.message,500,'message',true);
  const request = field(body.requestId,36,'request ID');
  if (!/^[a-f0-9-]{36}$/i.test(request)) throw new AppError(400,'invalid_request','Please reload the form.');
  const countryCode = user.country_code || 'US';
  const options = { countryCode, currency:'USD', category:'donation' };
  const methods = await payments.methodsFor(options);
  const method = methods.find(m => m.code === body.methodCode && m.kind === 'crypto' && m.availability === 'available');
  if (!method?.assets.some(a => a.code === body.assetCode && a.networks.includes(body.networkCode))) {
    throw new AppError(409,'unavailable','Choose an available asset and network.');
  }
  return withTransaction(async c => {
    const [fund] = await exec(c, 'SELECT * FROM pet_fundraisers WHERE id=? FOR UPDATE', [id]);
    const [existing] = await exec(c, `SELECT i.public_id FROM pet_donations d JOIN orders o ON o.id=d.order_id
      JOIN payment_intents i ON i.order_id=o.id WHERE d.request_id=? AND o.user_id=? AND d.fundraiser_id=? AND d.sandbox=?`,
      [request,user.id,id,sandbox]);
    if (existing) return { paymentId: existing.public_id };
    if (fund?.status !== 'active' || (fund.demo && !sandbox)) {
      throw new AppError(409,'closed','This campaign is unavailable.');
    }
    const order = await exec(c, `INSERT INTO orders (public_id,user_id,status,currency_code,country_code,subtotal_minor,total_minor)
      VALUES (?,?,'pending_payment','USD',?,?,?)`, [randomUUID(),user.id,countryCode,amountMinor,amountMinor]);
    await exec(c, `INSERT INTO pet_donations (order_id,fundraiser_id,request_id,donor_name,message,sandbox)
      VALUES (?,?,?,?,?,?)`, [order.insertId,id,request,donor,message,sandbox]);
    const intent = await payments.createIntent(c, {...options,orderId:order.insertId,methodCode:method.code,amountMinor});
    const [row] = await exec(c,'SELECT * FROM payment_intents WHERE id=?',[intent.id]);
    await payments.attachQuote(c,row,{assetCode:body.assetCode,networkCode:body.networkCode,fiatScale:2});
    return { paymentId:intent.publicId };
  });
}

module.exports = { campaigns, save, donate, history };
