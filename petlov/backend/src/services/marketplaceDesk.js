const { query, withTransaction, exec } = require('../config/db');
const { AppError } = require('../utils/errors');
const { uuid } = require('../utils/cryptoBox');

const DISPUTE_KINDS = ['complaint', 'refund_request', 'order_dispute'];

async function orderForParticipant(user, orderPublicId) {
  const rows = await query(
    `SELECT o.*, 
            EXISTS(SELECT 1 FROM organization_members m
                    JOIN seller_orders s ON s.organization_id = m.organization_id
                    WHERE s.order_id = o.id AND m.user_id = ? AND m.status = 'active') AS is_seller
     FROM orders o WHERE o.public_id = ?`,
    [user.id, orderPublicId],
  );
  if (!rows.length) throw new AppError(404, 'not_found', 'That order could not be found.');
  const order = rows[0];
  const isBuyer = Number(order.user_id) === Number(user.id);
  if (!isBuyer && !Number(order.is_seller)) throw new AppError(403, 'forbidden', 'You are not part of this order.');
  return order;
}

async function openDispute(user, orderPublicId, input) {
  const kind = String(input.kind || '');
  const reason = String(input.reason || '').trim();
  if (!DISPUTE_KINDS.includes(kind)) throw new AppError(400, 'invalid_dispute', 'Choose a complaint, refund request, or order dispute.');
  if (reason.length < 8) throw new AppError(400, 'invalid_dispute', 'Describe what needs to be reviewed.');
  const order = await orderForParticipant(user, orderPublicId);
  const open = await query(
    `SELECT public_id FROM order_disputes WHERE order_id = ? AND kind = ? AND status = 'open'`,
    [order.id, kind],
  );
  if (open.length) return { id: open[0].public_id, status: 'open', duplicate: true };
  const publicId = uuid();
  await query(
    `INSERT INTO order_disputes (public_id, order_id, opened_by, kind, reason) VALUES (?, ?, ?, ?, ?)`,
    [publicId, order.id, user.id, kind, reason.slice(0, 1000)],
  );
  await require('./notificationService').notify(null,{userId:user.id,kind:'support',title:'Dispute received',body:'Your report has been received. Sign in to follow your case. This does not confirm a refund.',data:{orderId:orderPublicId},dedupeKey:'dispute-created:'+publicId});
  return { id: publicId, status: 'open' };
}

async function disputesForOrder(user, orderPublicId) {
  const order = await orderForParticipant(user, orderPublicId);
  return query(
    `SELECT public_id AS id, kind, status, reason, resolution, created_at AS createdAt
     FROM order_disputes WHERE order_id = ? ORDER BY id DESC`,
    [order.id],
  );
}

async function adminDisputes(filters={}) {
 const fields='d.public_id AS id,d.kind,d.status,d.reason,d.resolution,d.created_at AS createdAt,d.resolved_at AS resolvedAt,o.public_id AS orderId,o.status AS orderStatus,p.display_name AS openedBy';
 const from=' FROM order_disputes d JOIN orders o ON o.id=d.order_id LEFT JOIN user_profiles p ON p.user_id=d.opened_by';
 if(filters.paged!=='1')return query('SELECT '+fields+from+' ORDER BY d.id DESC LIMIT 50');
 const page=Math.max(1,Math.min(100000,parseInt(filters.page,10)||1)),pageSize=20,where=[],args=[];
 const status=String(filters.status||'all'),kind=String(filters.category||'all'),search=String(filters.search||'').trim().slice(0,120);
 if(status==='active')where.push("d.status='open'");
 else if(status==='past')where.push("d.status IN ('resolved','rejected')");
 else if(status!=='all'){where.push('d.status=?');args.push(status)}
 if(kind!=='all'){where.push('d.kind=?');args.push(kind)}
 if(search){where.push('(d.public_id LIKE ? OR d.reason LIKE ? OR p.display_name LIKE ? OR o.public_id LIKE ?)');args.push(...Array(4).fill('%'+search+'%'))}
 const condition=where.length?' WHERE '+where.join(' AND '):'';
 const [total]=await query('SELECT COUNT(*) n'+from+condition,args);
 const rows=await query('SELECT '+fields+from+condition+' ORDER BY d.id DESC LIMIT '+pageSize+' OFFSET '+((page-1)*pageSize),args);
 const counts=await query('SELECT status,COUNT(*) n FROM order_disputes GROUP BY status');
 return {rows,total:Number(total.n),pageSize,page,counts:Object.fromEntries(counts.map(r=>[r.status,Number(r.n)]))};
}

async function resolveDispute(actor, disputePublicId, input) {
  const status = input.status || 'resolved';
  if(!['resolved','rejected'].includes(status))throw new AppError(400,'invalid_status','Choose a valid outcome.');
  const resolution = String(input.resolution || '').trim();
  if (resolution.length < 8 || resolution.length > 1000) throw new AppError(400, 'invalid_resolution', 'Record the outcome in 8–1000 characters.');
  const result=await withTransaction(async c=>{
    const [row]=await exec(c,'SELECT id,status,opened_by FROM order_disputes WHERE public_id=? FOR UPDATE',[disputePublicId]);
    if(!row)throw new AppError(404,'not_found','That dispute could not be found.');
    if(row.status!=='open')throw new AppError(409,'dispute_closed','This dispute is already closed.');
    await exec(c,'UPDATE order_disputes SET status=?,resolution=?,resolved_at=CURRENT_TIMESTAMP(3) WHERE id=?',[status,resolution,row.id]);
    await require('./auditService').audit(c,{actorUserId:actor.id,action:'dispute.'+status,entityType:'order_dispute',entityId:disputePublicId,metadata:{status}});
    return {id:disputePublicId,status,owner:row.opened_by};
  });
  try{await require('./notificationService').notify(null,{userId:result.owner,kind:'support',title:'Dispute updated',body:'Loving Hearts Pet support has recorded a decision on your dispute.',data:{disputeId:disputePublicId}})}catch{}
  return {id:result.id,status:result.status};
}

async function scheduleCollection(user, orderPublicId, input, { admin = false } = {}) {
  const place = String(input.place || '').trim();
  if (place.length < 3) throw new AppError(400, 'invalid_collection', 'Enter where the animal will be collected.');
  const order = admin
    ? (await query('SELECT * FROM orders WHERE public_id = ?', [orderPublicId]))[0]
    : await orderForParticipant(user, orderPublicId);
  if (!order) throw new AppError(404, 'not_found', 'That order could not be found.');
  if (!admin && !Number(order.is_seller)) throw new AppError(403, 'forbidden', 'The seller arranges collection.');
  if (order.status !== 'paid') {
    throw new AppError(409, 'payment_required', 'Collection is arranged after payment is confirmed.');
  }
  const [hold]=await query("SELECT COUNT(*) n FROM seller_orders WHERE order_id=? AND status='refund_pending'",[order.id]);
  if(Number(hold.n))throw new AppError(409,'refund_pending','Collection is paused while the refund is under review.');
  const scheduled = input.scheduledAt ? String(input.scheduledAt).slice(0, 19).replace('T', ' ') : null;
  const status = ['scheduled', 'ready', 'collected', 'cancelled'].includes(input.status) ? input.status : 'scheduled';
  await query(
    `INSERT INTO order_collections (order_id, place, scheduled_at, status, note, updated_by)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE place = VALUES(place), scheduled_at = VALUES(scheduled_at), status = VALUES(status), note = VALUES(note), updated_by = VALUES(updated_by)`,
    [order.id, place.slice(0, 255), scheduled, status, input.note ? String(input.note).slice(0, 500) : null, user.id],
  );
  await require('./notificationService').notify(null,{userId:order.user_id,kind:'order_updated',title:'Collection '+status,body:'Your animal collection arrangements have been updated. Sign in to review the latest details.',data:{orderId:orderPublicId}});
  return collectionFor(user, orderPublicId, { admin });
}

async function collectionFor(user, orderPublicId, { admin = false } = {}) {
  const order = admin
    ? (await query('SELECT id, public_id FROM orders WHERE public_id = ?', [orderPublicId]))[0]
    : await orderForParticipant(user, orderPublicId);
  if (!order) throw new AppError(404, 'not_found', 'That order could not be found.');
  const rows = await query(
    `SELECT place, scheduled_at AS scheduledAt, status, note FROM order_collections WHERE order_id = ?`,
    [order.id],
  );
  return rows[0] || null;
}

async function adminCollections(filters={}) {
 if(filters.paged!=='1')return query(`SELECT o.public_id AS orderId,c.place,c.scheduled_at AS scheduledAt,c.status,c.note FROM order_collections c JOIN orders o ON o.id=c.order_id ORDER BY c.updated_at DESC LIMIT 50`);
 const base=`SELECT o.public_id AS orderId,o.status AS paymentStatus,p.display_name AS customer,c.place,DATE_FORMAT(c.scheduled_at,'%Y-%m-%d %H:%i') AS scheduledAt,c.note,
 (SELECT title FROM order_items WHERE order_id=o.id AND item_type='animal' ORDER BY id LIMIT 1) AS title,
 (SELECT status FROM animal_transfers WHERE order_id=o.id ORDER BY id DESC LIMIT 1) AS transferStatus,
 (SELECT buyer_confirmed_at IS NOT NULL FROM animal_transfers WHERE order_id=o.id ORDER BY id DESC LIMIT 1) AS buyerConfirmed,
 (SELECT seller_confirmed_at IS NOT NULL FROM animal_transfers WHERE order_id=o.id ORDER BY id DESC LIMIT 1) AS sellerConfirmed,
 CASE WHEN o.status IN ('cancelled','refunded','partially_refunded') OR EXISTS(SELECT 1 FROM seller_orders WHERE order_id=o.id AND status IN ('refund_pending','refunded','cancelled')) THEN 'on_hold'
 WHEN EXISTS(SELECT 1 FROM animal_transfers WHERE order_id=o.id AND status='completed') THEN 'completed'
 WHEN o.status<>'paid' THEN 'awaiting_payment'
 WHEN c.status='collected' THEN 'collected'
 WHEN c.status='cancelled' THEN 'cancelled'
 WHEN c.status='ready' THEN 'ready'
 WHEN c.scheduled_at IS NOT NULL THEN 'scheduled'
 ELSE 'awaiting_arrangement' END AS status
 FROM orders o LEFT JOIN order_collections c ON c.order_id=o.id LEFT JOIN user_profiles p ON p.user_id=o.user_id
 WHERE o.animal_delivery_mode='collection' AND EXISTS(SELECT 1 FROM order_items WHERE order_id=o.id AND item_type='animal') AND (o.status='paid' OR c.order_id IS NOT NULL OR EXISTS(SELECT 1 FROM animal_transfers WHERE order_id=o.id AND status='completed'))`;
 const page=Math.max(1,Math.min(100000,parseInt(filters.page,10)||1)),pageSize=20,where=[],args=[];
 const status=String(filters.status||'all'),search=String(filters.search||'').trim().slice(0,120);
 if(status!=='all'){where.push('x.status=?');args.push(status)}
 if(search){where.push('(x.orderId LIKE ? OR x.customer LIKE ? OR x.title LIKE ? OR x.place LIKE ?)');args.push(...Array(4).fill('%'+search+'%'))}
 const from=' FROM ('+base+') x',condition=where.length?' WHERE '+where.join(' AND '):'';
 const [total]=await query('SELECT COUNT(*) n'+from+condition,args);
 const counts=await query('SELECT status,COUNT(*) n'+from+' GROUP BY status');
 const rows=await query('SELECT *'+from+condition+' ORDER BY scheduledAt IS NULL,scheduledAt,orderId LIMIT '+pageSize+' OFFSET '+((page-1)*pageSize),args);
 return {rows,total:Number(total.n),pageSize,page,counts:Object.fromEntries(counts.map(r=>[r.status,Number(r.n)]))};
}

async function adminTickets() {
  return query(
    `SELECT t.public_id AS id, t.subject, t.status, t.priority, p.display_name AS customer,
            (SELECT body FROM support_messages m WHERE m.ticket_id = t.id ORDER BY m.id DESC LIMIT 1) AS latest
     FROM support_tickets t JOIN user_profiles p ON p.user_id = t.user_id
     ORDER BY t.id DESC LIMIT 50`,
  );
}

async function replyTicket(actor, ticketPublicId, input) {
  const body = String(input.body || '').trim();
  if (body.length < 2) throw new AppError(400, 'invalid_reply', 'Write a reply.');
  const status = ['open', 'pending', 'resolved', 'closed'].includes(input.status) ? input.status : 'pending';
  const tickets = await query('SELECT id FROM support_tickets WHERE public_id = ?', [ticketPublicId]);
  if (!tickets.length) throw new AppError(404, 'not_found', 'That support request could not be found.');
  await query(`INSERT INTO support_messages (ticket_id, author_id, body) VALUES (?, ?, ?)`, [
    tickets[0].id, actor.id, body.slice(0, 4000),
  ]);
  await query(`UPDATE support_tickets SET status = ? WHERE id = ?`, [status, tickets[0].id]);
  return { id: ticketPublicId, status };
}

async function recordSettlement(orderPublicId) {
  return withTransaction(async (connection) => {
    const orders = await exec(connection, 'SELECT * FROM orders WHERE public_id = ? FOR UPDATE', [orderPublicId]);
    if (!orders.length) throw new AppError(404, 'not_found', 'That order could not be found.');
    if (orders[0].status!=='paid') {
      throw new AppError(409, 'settlement_unavailable', 'A settlement is recorded after the provider confirms payment.');
    }
    const sellerOrders = await exec(connection, 'SELECT * FROM seller_orders WHERE order_id = ? FOR UPDATE', [orders[0].id]);
    if(sellerOrders.some(s=>['refund_pending','refunded','cancelled'].includes(s.status)))throw new AppError(409,'settlement_unavailable','A refund or cancellation must be reconciled before recording a settlement.');
    const [payment]=await exec(connection,"SELECT COUNT(*) n FROM payment_intents WHERE order_id=? AND status='confirmed'",[orders[0].id]);
    if(!Number(payment.n))throw new AppError(409,'settlement_unavailable','A confirmed payment is required.');

    const recorded = [];
    for (const sellerOrder of sellerOrders) {
      const existing = await exec(connection, 'SELECT id FROM settlement_items WHERE seller_order_id = ?', [sellerOrder.id]);
      if (existing.length) continue;
      const amount = BigInt(sellerOrder.total_minor) - BigInt(sellerOrder.fee_minor || 0);
      if (amount <= 0n) continue;
      const settlement = await exec(
        connection,
        `INSERT INTO seller_settlements (public_id, organization_id, currency_code, amount_minor, status)
         VALUES (?, ?, ?, ?, 'awaiting_provider')`,
        [uuid(), sellerOrder.organization_id, orders[0].currency_code, amount.toString()],
      );
      await exec(
        connection,
        `INSERT INTO settlement_items (settlement_id, seller_order_id, amount_minor) VALUES (?, ?, ?)`,
        [settlement.insertId, sellerOrder.id, amount.toString()],
      );
      recorded.push(settlement.insertId);
    }
    return { orderId: orderPublicId, recorded: recorded.length, status: 'awaiting_provider' };
  });
}

async function listSettlements() {
  return query(
    `SELECT s.public_id AS id, s.status, s.amount_minor, s.currency_code, o.name AS seller, s.created_at
     FROM seller_settlements s JOIN organizations o ON o.id = s.organization_id
     ORDER BY s.id DESC LIMIT 50`,
  );
}

async function sellerBalances() {
  return query(
    `SELECT a.code, a.currency_code, MAX(o.public_id) AS order_id,
            SUM(CASE WHEN e.direction = 'credit' THEN e.amount_minor ELSE -e.amount_minor END) AS balance_minor
     FROM ledger_accounts a
     JOIN ledger_entries e ON e.account_id = a.id
     LEFT JOIN orders o ON a.code=CONCAT('seller_payable:',o.id)
     WHERE a.code LIKE 'seller_payable:%'
     GROUP BY a.id, a.code, a.currency_code
     HAVING balance_minor <> 0`,
  );
}

module.exports = {
  openDispute,
  disputesForOrder,
  adminDisputes,
  resolveDispute,
  scheduleCollection,
  collectionFor,
  adminCollections,
  adminTickets,
  replyTicket,
  recordSettlement,
  listSettlements,
  sellerBalances,
};
