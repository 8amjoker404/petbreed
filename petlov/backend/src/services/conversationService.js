const { query, exec, withTransaction } = require('../config/db');
const { AppError } = require('../utils/errors');
const { uuid } = require('../utils/cryptoBox');
const { notify } = require('./notificationService');
const logger = require('../utils/logger');
const events = require('./conversationEvents');

function messageBody(value) {
  const body = String(value || '').trim();
  if (body.length < 1 || body.length > 4000) {
    throw new AppError(400, 'invalid_message', 'Write a message of up to 4000 characters.');
  }
  return body;
}

async function membersFor(connection, organizationIds, exceptUserId) {
  const ids = [...new Set(organizationIds.map((id) => Number(id)).filter(Boolean))];
  if (!ids.length) return [];
  const rows = await exec(
    connection,
    `SELECT DISTINCT user_id FROM organization_members
     WHERE status = 'active' AND organization_id IN (${ids.map(() => '?').join(',')})`,
    ids,
  );
  return rows.map((row) => Number(row.user_id)).filter((id) => id !== Number(exceptUserId));
}

async function resolveContext(connection, user, contextType, contextId) {
  if (contextType === 'listing') {
    const rows = await exec(
      connection,
      `SELECT l.public_id, l.status, l.organization_id, a.name
       FROM animal_listings l
       JOIN animal_records a ON a.id = l.animal_record_id
       WHERE l.public_id = ? FOR UPDATE`,
      [contextId],
    );
    if (!rows.length) throw new AppError(404, 'not_found', 'That animal listing could not be found.');
    const listing = rows[0];
    const related = await exec(
      connection,
      `SELECT 1 AS ok FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       WHERE o.user_id = ? AND oi.listing_id = (SELECT id FROM animal_listings WHERE public_id = ?)
       UNION
       SELECT 1 FROM animal_reservations r
       JOIN animal_listings l ON l.id = r.listing_id
       WHERE r.user_id = ? AND l.public_id = ? AND r.dismissed_at IS NULL
       LIMIT 1`,
      [user.id, contextId, user.id, contextId],
    );
    if (!['published', 'reserved'].includes(listing.status) && !related.length) {
      throw new AppError(404, 'not_found', 'That animal listing could not be found.');
    }
    const sellers = await membersFor(connection, [listing.organization_id], user.id);
    if (!sellers.length) throw new AppError(409, 'seller_unavailable', 'The seller cannot receive messages for this listing.');
    return { subject: listing.name || 'Animal listing', contextId: listing.public_id, sellers, organizationIds: [Number(listing.organization_id)] };
  }
  if (contextType === 'product') {
    const rows = await exec(
      connection,
      `SELECT slug, name, status, is_sample, organization_id FROM products WHERE slug = ? FOR UPDATE`,
      [contextId],
    );
    if (!rows.length || rows[0].status !== 'published' || Number(rows[0].is_sample) === 1) {
      throw new AppError(404, 'not_found', 'That product is not available for messages.');
    }
    const sellers = await membersFor(connection, [rows[0].organization_id], user.id);
    if (!sellers.length) throw new AppError(409, 'seller_unavailable', 'The seller cannot receive messages for this product.');
    return { subject: rows[0].name, contextId: rows[0].slug, sellers, organizationIds: [Number(rows[0].organization_id)] };
  }
  if (contextType === 'order') {
    const rows = await exec(connection, 'SELECT id, public_id, user_id FROM orders WHERE public_id = ? FOR UPDATE', [contextId]);
    if (!rows.length || Number(rows[0].user_id) !== Number(user.id)) {
      throw new AppError(404, 'not_found', 'That order is not on your account.');
    }
    const orgs = await exec(connection, 'SELECT DISTINCT organization_id FROM seller_orders WHERE order_id = ?', [rows[0].id]);
    const sellers = await membersFor(connection, orgs.map((row) => row.organization_id), user.id);
    if (!sellers.length) throw new AppError(409, 'seller_unavailable', 'The seller cannot receive messages for this order.');
    const items = await exec(connection, 'SELECT title FROM order_items WHERE order_id = ? ORDER BY id LIMIT 1', [rows[0].id]);
    return {
      subject: items[0]?.title || 'Your order',
      contextId: rows[0].public_id,
      sellers,
      organizationIds: orgs.map((row) => Number(row.organization_id)),
    };
  }
  throw new AppError(400, 'invalid_context', 'Choose a listing, product, or order to message the seller.');
}

async function remember(connection, conversationId, userIds) {
  for (const userId of userIds) {
    await exec(
      connection,
      'INSERT IGNORE INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)',
      [conversationId, userId],
    );
  }
}

async function openConversation(user, input) {
  const body = messageBody(input.body);
  if (input.contextType) {
    let result;
    await withTransaction(async (connection) => {
      const context = await resolveContext(connection, user, input.contextType, String(input.contextId || ''));
      const publicId=uuid();
      const subject=context.subject;
      const created=await exec(connection,
        'INSERT INTO conversations (public_id, subject, context_type, context_id) VALUES (?, ?, ?, ?)',
        [publicId,subject.slice(0,180),input.contextType,context.contextId]);
      const conversationId=created.insertId;
      await remember(connection,conversationId,[user.id,...context.sellers]);
      const saved = await exec(
        connection,
        'INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)',
        [conversationId, user.id, body],
      );
      await exec(
        connection,
        'UPDATE conversation_participants SET last_read_message_id = ? WHERE conversation_id = ? AND user_id = ?',
        [saved.insertId, conversationId, user.id],
      );
      result = { id: publicId, messageId:String(saved.insertId), subject, recipients: context.sellers };
    });
    events.publish([user.id,...result.recipients]);
    await notifyOthers(user, result.id, result.subject, body, result.recipients);
    return { id: result.id, messageId:result.messageId };
  }

  const others = await query('SELECT id FROM users WHERE public_id = ?', [input.participantUserId]);
  if (!others.length || Number(others[0].id) === Number(user.id)) {
    throw new AppError(400, 'invalid_participant', 'Choose someone you can contact about a listing, order, or application.');
  }
  const publicId = uuid();
  await withTransaction(async (connection) => {
    const created = await exec(
      connection,
      `INSERT INTO conversations (public_id, subject, context_type, context_id) VALUES (?, ?, ?, ?)`,
      [publicId, String(input.subject || 'Message').slice(0, 180), input.contextType || null, input.contextId || null],
    );
    await exec(connection, 'INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?), (?, ?)', [
      created.insertId, user.id, created.insertId, others[0].id,
    ]);
    await exec(connection, 'INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)', [
      created.insertId, user.id, body,
    ]);
  });
  events.publish([user.id,others[0].id]);
  await notifyOthers(user, publicId, input.subject || 'Message', body, [Number(others[0].id)]);
  return { id: publicId };
}

async function notifyOthers(user, conversationId, subject, body, recipientIds) {
  const profiles = await query('SELECT display_name FROM user_profiles WHERE user_id = ?', [user.id]);
  const title = `Message about ${String(subject || 'your listing').slice(0, 120)}`;
  const text = `${profiles[0]?.display_name || 'A buyer'}: ${body.slice(0, 240)}`;
  for (const userId of recipientIds) {
    if (Number(userId) === Number(user.id)) continue;
    try {
      await notify(null, {
        userId,
        kind: 'message',
        title,
        body: text,
        data: { conversationId },
        email: undefined,
      });
    } catch (error) {
      logger.warn('Message notification was not recorded', { error: error.message });
    }
  }
}

async function sendMessage(user, conversationPublicId, body, file) {
  const text = file && !String(body||'').trim() ? '' : messageBody(body);
  const storage=require('./storageService');
  if(file && (!file.buffer.length || !storage.detectMime(file.buffer) || (storage.detectMime(file.buffer)==='image/webp'&&file.buffer.toString('ascii',8,12)!=='WEBP')))throw new AppError(400,'invalid_file','Choose a PDF, JPEG, PNG or WebP file.');

  const sent = await withTransaction(async (connection) => {
    const rows = await exec(
      connection,
      `SELECT c.id, c.subject FROM conversations c
       JOIN conversation_participants p ON p.conversation_id = c.id
       WHERE c.public_id = ? AND p.user_id = ? AND p.blocked = 0
       FOR UPDATE`,
      [conversationPublicId, user.id],
    );
    if (!rows.length) throw new AppError(404, 'not_found', 'That conversation could not be found.');
    const saved = await exec(
      connection,
      'INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)',
      [rows[0].id, user.id, text],
    );
    if(file){
      const savedFile=await storage.saveBuffer(file.buffer,'chat-attachments');
      const name=String(file.originalname||'Attachment').replace(/[\x00-\x1f\x7f/\\]/g,'_').slice(0,255);
      await exec(connection,'INSERT INTO message_attachments(message_id,storage_key,mime_type,scan_status,original_name,size_bytes,storage_driver) VALUES(?,?,?,?,?,?,?)',[saved.insertId,savedFile.key,savedFile.mime,storage.scanStatus(),name,file.size,savedFile.driver]);
    }
    await exec(
      connection,
      'UPDATE conversation_participants SET last_read_message_id = ? WHERE conversation_id = ? AND user_id = ?',
      [saved.insertId, rows[0].id, user.id],
    );
    const others = await exec(
      connection,
      'SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id <> ? AND blocked = 0',
      [rows[0].id, user.id],
    );
    return { messageId:String(saved.insertId), subject: rows[0].subject, recipients: others.map((row) => Number(row.user_id)) };
  });
  events.publish([user.id,...sent.recipients]);
  await notifyOthers(user, conversationPublicId, sent.subject, text||"Sent an attachment", sent.recipients);
  return { sent: true, messageId:sent.messageId };
}

async function sellerLabels(rows) {
  const labels = new Map();
  const listings = rows.filter((row) => row.context_type === 'listing').map((row) => row.context_id);
  const products = rows.filter((row) => row.context_type === 'product').map((row) => row.context_id);
  const orders = rows.filter((row) => row.context_type === 'order').map((row) => row.context_id);
  if (listings.length) {
    const found = await query(
      `SELECT l.public_id AS id, o.name, o.id AS organization_id
       FROM animal_listings l JOIN organizations o ON o.id = l.organization_id
       WHERE l.public_id IN (${listings.map(() => '?').join(',')})`,
      listings,
    );
    found.forEach((row) => labels.set(`listing:${row.id}`, row));
  }
  if (products.length) {
    const found = await query(
      `SELECT p.slug AS id, o.name, o.id AS organization_id
       FROM products p JOIN organizations o ON o.id = p.organization_id
       WHERE p.slug IN (${products.map(() => '?').join(',')})`,
      products,
    );
    found.forEach((row) => labels.set(`product:${row.id}`, row));
  }
  if (orders.length) {
    const found = await query(
      `SELECT ord.public_id AS id, o.name, o.id AS organization_id
       FROM orders ord
       JOIN seller_orders so ON so.order_id = ord.id
       JOIN organizations o ON o.id = so.organization_id
       WHERE ord.public_id IN (${orders.map(() => '?').join(',')})`,
      orders,
    );
    found.forEach((row) => labels.set(`order:${row.id}`, row));
  }
  return labels;
}

async function listConversations(user) {
  const rows = await query(
    `SELECT c.id AS internal_id, c.public_id AS id, c.subject, c.context_type, c.context_id,
            (SELECT IF(m.body='', 'Attachment',m.body) FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS preview,
            (SELECT created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_at,
            (SELECT COUNT(*) FROM messages m
              WHERE m.conversation_id = c.id AND m.sender_id <> ? AND m.id > COALESCE(p.last_read_message_id, 0)) AS unread
     FROM conversations c
     JOIN conversation_participants p ON p.conversation_id = c.id AND p.user_id = ?
     ORDER BY last_at DESC, c.id DESC
     LIMIT 50`,
    [user.id, user.id],
  );
  if (!rows.length) return [];
  const people = await query(
    `SELECT cp.conversation_id, u.id AS user_id, pr.display_name
     FROM conversation_participants cp
     JOIN users u ON u.id = cp.user_id
     LEFT JOIN user_profiles pr ON pr.user_id = u.id
     WHERE cp.conversation_id IN (${rows.map(() => '?').join(',')})`,
    rows.map((row) => row.internal_id),
  );
  const memberships = await query(
    `SELECT organization_id FROM organization_members WHERE user_id = ? AND status = 'active'`,
    [user.id],
  );
  const mine = new Set(memberships.map((row) => String(row.organization_id)));
  const labels = await sellerLabels(rows);
  return rows.map((row) => {
    const label = labels.get(`${row.context_type}:${row.context_id}`);
    const others = people.filter((person) => person.conversation_id === row.internal_id && Number(person.user_id) !== Number(user.id));
    const selling = label && mine.has(String(label.organization_id));
    const party = selling
      ? (others.find((person) => person.display_name)?.display_name || 'Buyer')
      : (label?.name || others[0]?.display_name || 'Seller');
    return {
      id: row.id,
      reference: 'PL-'+row.id.toUpperCase(),
      subject: row.subject,
      contextType: row.context_type,
      contextId: row.context_id,
      preview: row.preview,
      lastAt: row.last_at,
      unread: Number(row.unread),
      party,
    };
  });
}

async function listMessages(user, conversationPublicId) {
  const rows = await query(
    `SELECT m.id, m.body, m.created_at, u.public_id AS sender_id, pr.display_name AS sender_name,
            m.sender_id = ? AS mine, c.id AS conversation_id
     FROM messages m
     JOIN conversations c ON c.id = m.conversation_id
     JOIN conversation_participants p ON p.conversation_id = c.id AND p.user_id = ?
     JOIN users u ON u.id = m.sender_id
     LEFT JOIN user_profiles pr ON pr.user_id = u.id
     WHERE c.public_id = ?
     ORDER BY m.id`,
    [user.id, user.id, conversationPublicId],
  );
  if (!rows.length) {
    const exists = await query(
      `SELECT c.id FROM conversations c
       JOIN conversation_participants p ON p.conversation_id = c.id
       WHERE c.public_id = ? AND p.user_id = ?`,
      [conversationPublicId, user.id],
    );
    if (!exists.length) throw new AppError(404, 'not_found', 'That conversation could not be found.');
    return [];
  }
  const latest = rows[rows.length - 1].id;
  await query(
    'UPDATE conversation_participants SET last_read_message_id = ? WHERE conversation_id = ? AND user_id = ? AND (last_read_message_id IS NULL OR last_read_message_id < ?)',
    [latest, rows[0].conversation_id, user.id, latest],
  );
  const attachments=await query('SELECT a.id,a.message_id,a.original_name,a.size_bytes,a.mime_type FROM message_attachments a JOIN messages m ON m.id=a.message_id WHERE m.conversation_id=?',[rows[0].conversation_id]);
  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    created_at: row.created_at,
    sender_id: row.sender_id,
    sender_name: row.sender_name,
    mine: Boolean(Number(row.mine)),
    attachments:attachments.filter(a=>String(a.message_id)===String(row.id)).map(({id,original_name,size_bytes,mime_type})=>({id:String(id),name:original_name||"Attachment",size:size_bytes,mime:mime_type})),
  }));
}

async function getAttachment(user,conversationId,attachmentId){
 const [file]=await query('SELECT a.storage_key,a.storage_driver,a.mime_type,a.original_name FROM message_attachments a JOIN messages m ON m.id=a.message_id JOIN conversations c ON c.id=m.conversation_id JOIN conversation_participants p ON p.conversation_id=c.id AND p.user_id=? AND p.blocked=0 WHERE c.public_id=? AND a.id=?',[user.id,conversationId,attachmentId]);
 if(!file)throw new AppError(404,'not_found','Attachment not found.');
 return file;
}
module.exports = { openConversation, sendMessage, listConversations, listMessages,getAttachment };
