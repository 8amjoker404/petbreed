const { exec, query, withTransaction } = require('../config/db');
const { AppError } = require('../utils/errors');
const { notify } = require('./notificationService');
const { handoverReadiness, validateEstimate } = require('./deliveryRules');
const {deliveryPricing}=require('./deliveryPricing');

const TRANSITIONS = {
  pending_payment: ['cancelled'],
  seller_confirmation_pending: ['accepted', 'refund_pending'],
  accepted: ['preparing', 'refund_pending'],
  preparing: ['ready', 'refund_pending'],
  ready: ['in_transit', 'completed'],
  in_transit: ['delivered'],
  delivered: ['completed'],
  completed: [],
  cancelled: [],
  refund_pending: [],
  refunded: [],
};

const ACTIONS = {
  accept: 'accepted',
  decline: 'refund_pending',
  preparing: 'preparing',
  ready: 'ready',
  dispatch: 'in_transit',
  deliver: 'delivered',
  complete: 'completed',
};

const FULFILMENT_NOTE = {
  accepted: 'The seller accepted the order and is preparing it.',
  preparing: 'The seller is preparing this order.',
  ready: 'The order is ready to send.',
  in_transit: 'The supplies are on the way.',
  delivered: 'The supplies were delivered.',
  completed: 'The order is complete.',
  refund_pending: 'The seller could not accept this order. A refund has to be reviewed before money is returned.',
};

function parsedAddress(value) {
  if (!value) return null;
  const address = typeof value === 'string' ? JSON.parse(value) : value;
  return address && address.line1 ? address : null;
}

function orderNumber(publicId) {
  return `PL-${String(publicId).slice(0, 8).toUpperCase()}`;
}

function refundBadge(status) {
  return ({
    awaiting_wallet: 'Wallet needed',
    under_review: 'Refund in review',
    wallet_confirmation_required: 'Confirm wallet',
    approved: 'Refund approved',
    sent: 'Refund sent',
  })[status] || 'Refund in review';
}

function refundSummary(status) {
  return ({
    awaiting_wallet: 'Add the wallet where this refund should be sent. Funds have not yet been returned.',
    under_review: 'The seller could not fulfil this order. Your refund is awaiting review; funds have not yet been returned.',
    wallet_confirmation_required: 'Confirm the updated refund wallet. Funds have not yet been returned.',
    approved: 'Your refund is approved and has not been sent yet.',
    sent: 'Your refund has been sent. It will show as complete shortly.',
  })[status] || 'The seller could not fulfil this order. Your refund is awaiting review; funds have not yet been returned.';
}

function customerStatus({ payment, fulfilment, supplies, animal, address, shipment, refundStatus }) {
  if (payment === 'pending_payment') return 'Awaiting payment';
  if (payment === 'payment_review') return 'Payment under review';
  if (payment === 'cancelled') return 'Cancelled';
  if (payment === 'refunded') return 'Refunded';
  if (payment === 'partially_refunded') return 'Partly refunded';
  if (fulfilment === 'refund_pending') return refundBadge(refundStatus);
  if (shipment === 'delivered' || fulfilment === 'delivered') return animal ? 'Supplies delivered' : 'Delivered';
  if (shipment === 'shipped' || fulfilment === 'in_transit') return 'On the way';
  if (fulfilment === 'completed') return 'Complete';
  if (payment === 'paid' && supplies && !address) return 'Add a delivery address';
  if (payment === 'paid' && supplies) return 'Preparing delivery';
  if (payment === 'paid' && animal) return 'Awaiting handover';
  if (payment === 'paid') return 'Paid';
  return 'Order update';
}

async function normalizeAddress(connection, input) {
  const source = input && input.address ? input.address : input;
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
  const recipient = String(source.recipient || '').trim();
  const line1 = String(source.line1 || '').trim();
  const line2 = String(source.line2 || '').trim();
  const city = String(source.city || '').trim();
  const region = String(source.region || '').trim();
  const postalCode = String(source.postalCode || source.postal_code || '').trim();
  const countryCode = String(source.countryCode || source.country || '').trim().toUpperCase();
  const phone = String(source.phone || '').trim();
  if (recipient.length < 2 || recipient.length > 80) throw new AppError(400, 'invalid_address', 'Enter the recipient name.');
  if (line1.length < 4 || line1.length > 160) throw new AppError(400, 'invalid_address', 'Enter the street address.');
  if (line2.length > 160) throw new AppError(400, 'invalid_address', 'The second address line is too long.');
  if (city.length < 2 || city.length > 120) throw new AppError(400, 'invalid_address', 'Enter the city.');
  if (region.length > 120) throw new AppError(400, 'invalid_address', 'The region is too long.');
  if ((postalCode.length < 2 && !(!postalCode && ['AE','HK','MO','QA','PA','JM','BS','BZ','FJ','GH','IE'].includes(countryCode))) || postalCode.length > 32) throw new AppError(400, 'invalid_address', 'Enter the postal code.');
  if (!/^[A-Z]{2}$/.test(countryCode)) throw new AppError(400, 'invalid_address', 'Choose a country.');
  const countries = await exec(connection, 'SELECT code FROM countries WHERE code = ?', [countryCode]);
  if (!countries.length) throw new AppError(400, 'invalid_address', 'Choose a country.');
  if (phone && (phone.length < 6 || phone.length > 24)) throw new AppError(400, 'invalid_address', 'Enter a phone number we can use for delivery.');
  return { recipient, line1, line2: line2 || null, city, region: region || null, postalCode, countryCode, phone: phone || null };
}

async function loadSellerOrder(connection, user, orderPublicId) {
  const rows = await exec(
    connection,
    `SELECT o.*, so.id AS seller_order_id, so.status AS seller_status, so.organization_id
     FROM orders o
     JOIN seller_orders so ON so.order_id = o.id
     JOIN organization_members om ON om.organization_id = so.organization_id
     WHERE o.public_id = ? AND om.user_id = ? AND om.status = 'active'
     FOR UPDATE`,
    [orderPublicId, user.id],
  );
  if (!rows.length) throw new AppError(404, 'not_found', 'That order could not be found.');
  const [hold]=await exec(connection,"SELECT COUNT(*) n FROM seller_orders WHERE order_id=? AND status='refund_pending'",[rows[0].id]);
  if(Number(hold.n))throw new AppError(409,'refund_pending','Fulfilment is paused while the order is under refund review.');
  return rows[0];
}

async function advanceFulfilment(user, orderPublicId, action) {
  const to = ACTIONS[action];
  if (!to) throw new AppError(400, 'invalid_action', 'Choose a valid order update.');
  return withTransaction(async (connection) => {
    const order = await loadSellerOrder(connection, user, orderPublicId);
    if (to === 'completed' && order.status !== 'paid') {
      throw new AppError(409, 'payment_required', 'An unpaid order cannot be marked completed.');
    }
    if (to !== 'cancelled' && order.status !== 'paid') {
      throw new AppError(409, 'payment_required', 'The seller can update an order after payment is confirmed.');
    }
    if (!(TRANSITIONS[order.seller_status] || []).includes(to)) {
      throw new AppError(409, 'invalid_transition', 'This order cannot move to that state.');
    }
    const products = await exec(
      connection,
      `SELECT COUNT(*) AS n FROM order_items WHERE seller_order_id = ? AND item_type = 'product'`,
      [order.seller_order_id],
    );
    if (['in_transit','delivered','completed'].includes(to) && Number(products[0].n) > 0 && !parsedAddress(order.shipping_address)) {
      throw new AppError(409, 'address_required', 'A delivery address is required before this order can be sent.');
    }
    if(to==='in_transit'&&Number(products[0].n)>0){
      const plan=await exec(connection,'SELECT estimated_delivery_end FROM shipments WHERE seller_order_id=? ORDER BY id DESC LIMIT 1',[order.seller_order_id]);
      if(!plan[0]?.estimated_delivery_end)throw new AppError(409,'delivery_estimate_required','Add an estimated delivery window before dispatch.');
    }
    if(to==='completed'){
      const pending=await exec(connection,"SELECT COUNT(*) AS n FROM order_items WHERE seller_order_id=? AND item_type='product' AND fulfillment_status NOT IN ('delivered','cancelled','refunded')",[order.seller_order_id]);
      if(Number(pending[0].n)>0)throw new AppError(409,'delivery_required','Complete delivery before closing this order.');
      const animals=await exec(connection,"SELECT COUNT(*) AS n FROM order_items WHERE seller_order_id=? AND item_type='animal'",[order.seller_order_id]);
      if(Number(animals[0].n)>0){
        const transfers=await exec(connection,"SELECT status FROM animal_transfers WHERE order_id=?",[order.id]);
        if(!transfers.length||transfers.some(t=>t.status!=='completed'))throw new AppError(409,'handover_required','Both parties must confirm handover first.');
      }
    }
    await exec(connection, 'UPDATE seller_orders SET status = ? WHERE id = ?', [to, order.seller_order_id]);
    if (Number(products[0].n)>0 && (to === 'in_transit' || to === 'delivered')) {
      const shipmentStatus = to === 'delivered' ? 'delivered' : 'shipped';
      const itemStatus = to === 'delivered' ? 'delivered' : 'shipped';
      const existing = await exec(connection, 'SELECT id FROM shipments WHERE seller_order_id = ? ORDER BY id DESC LIMIT 1', [order.seller_order_id]);
      if (existing.length) {
        await exec(connection, "UPDATE shipments SET status = ?, delivered_at = CASE WHEN ? = 'delivered' THEN CURRENT_TIMESTAMP(3) ELSE delivered_at END WHERE id = ?", [shipmentStatus, shipmentStatus, existing[0].id]);
      } else {
        await exec(connection, "INSERT INTO shipments (seller_order_id, status, delivered_at) VALUES (?, ?, CASE WHEN ?='delivered' THEN CURRENT_TIMESTAMP(3) ELSE NULL END)", [order.seller_order_id, shipmentStatus, shipmentStatus]);
      }
      await exec(
        connection,
        `UPDATE order_items SET fulfillment_status = ? WHERE seller_order_id = ? AND item_type = 'product' AND fulfillment_status NOT IN ('cancelled', 'refunded')`,
        [itemStatus, order.seller_order_id],
      );
    }
    await exec(
      connection,
      `INSERT INTO order_status_history (order_id, from_status, to_status, note) VALUES (?, ?, ?, ?)`,
      [order.id, order.seller_status, to, `Seller ${action}`],
    );
    await notify(connection, {
      userId: order.user_id,
      kind: 'order_updated',
      title: to === 'refund_pending' ? 'Your refund needs your receiving wallet' : 'Order updated',
      body: to==='refund_pending'?'The seller could not accept your order. Open your order to review the refund and provide your receiving wallet. Never share private keys or recovery phrases.':FULFILMENT_NOTE[to] || 'The seller updated this order.',
      data:{orderId:order.public_id},
      dedupeKey: `order-${action}:${order.public_id}`,
    });
    return { orderId: order.public_id, paymentStatus: order.status, fulfilmentStatus: to };
  });
}

async function saveDeliveryPlan(user, orderPublicId, input) {
  const start=input.estimatedStart,end=input.estimatedEnd;
  if(!validateEstimate(start,end))throw new AppError(400,'invalid_estimate','Choose a valid delivery date or date range, starting today or later.');
  const carrier=String(input.carrier||'').trim().slice(0,80)||null;
  const tracking=String(input.trackingNumber||'').trim().slice(0,120)||null;
  return withTransaction(async connection=>{
    const order=await loadSellerOrder(connection,user,orderPublicId);
    if(order.status!=='paid'||!parsedAddress(order.shipping_address)||!['seller_confirmation_pending','accepted','preparing','ready','in_transit'].includes(order.seller_status))throw new AppError(409,'delivery_not_ready','Payment and a delivery address are required before scheduling delivery.');
    const products=await exec(connection,"SELECT COUNT(*) n FROM order_items WHERE seller_order_id=? AND item_type='product'",[order.seller_order_id]);
    if(!Number(products[0].n))throw new AppError(409,'no_supplies','This order does not require supply delivery.');
    const existing=await exec(connection,'SELECT id FROM shipments WHERE seller_order_id=? ORDER BY id DESC LIMIT 1 FOR UPDATE',[order.seller_order_id]);
    if(existing.length)await exec(connection,'UPDATE shipments SET estimated_delivery_start=?,estimated_delivery_end=?,carrier=COALESCE(?,carrier),tracking_number=COALESCE(?,tracking_number) WHERE id=?',[start,end,carrier,tracking,existing[0].id]);
    else await exec(connection,"INSERT INTO shipments(seller_order_id,status,estimated_delivery_start,estimated_delivery_end,carrier,tracking_number) VALUES(?,'preparing',?,?,?,?)",[order.seller_order_id,start,end,carrier,tracking]);
    await notify(connection,{userId:order.user_id,kind:'order_updated',title:'Delivery schedule updated',body:'Your supply delivery estimate has been updated. Sign in to see the latest delivery window and tracking details.',data:{orderId:orderPublicId}});
    return {estimatedStart:start,estimatedEnd:end};
  });
}

async function cancelUnpaid(user, orderPublicId) {
  return withTransaction(async (connection) => {
    const orders = await exec(
      connection,
      'SELECT * FROM orders WHERE public_id = ? AND user_id = ? FOR UPDATE',
      [orderPublicId, user.id],
    );
    if (!orders.length) throw new AppError(404, 'not_found', 'That order could not be found.');
    if (orders[0].status !== 'pending_payment') {
      throw new AppError(409, 'invalid_transition', 'Only an order that is still awaiting payment can be cancelled here.');
    }
    await exec(connection, `UPDATE orders SET status = 'cancelled' WHERE id = ?`, [orders[0].id]);
    await exec(connection, `UPDATE seller_orders SET status = 'cancelled' WHERE order_id = ?`, [orders[0].id]);
    await exec(connection, `UPDATE payment_intents SET status = 'failed' WHERE order_id = ? AND status IN ('requires_payment', 'pending')`, [orders[0].id]);
    await exec(
      connection,
      `UPDATE animal_listings l
       JOIN order_items oi ON oi.listing_id = l.id
       SET l.status = 'published'
       WHERE oi.order_id = ? AND l.status = 'purchase_pending'`,
      [orders[0].id],
    );
    await notify(connection, {
      userId: user.id,
      kind: 'order_cancelled',
      title: 'Order cancelled',
      body: 'The order was cancelled before payment was confirmed.',
      dedupeKey: `order-cancel:${orders[0].public_id}`,
    });
    return { orderId: orders[0].public_id, status: 'cancelled' };
  });
}

async function listForBuyer(user) {
  const rows = await query(
    `SELECT o.public_id AS id, o.status AS paymentStatus,
            (SELECT so.status FROM seller_orders so WHERE so.order_id = o.id ORDER BY (so.status='refund_pending') DESC, so.id LIMIT 1) AS fulfilmentStatus,
            (SELECT s.status FROM shipments s JOIN seller_orders so ON so.id = s.seller_order_id WHERE so.order_id = o.id ORDER BY s.id DESC LIMIT 1) AS shipmentStatus,
            o.total_minor AS total, o.currency_code AS currency, o.created_at AS placedAt,
            o.shipping_address AS shippingAddress,
            (SELECT oi.title FROM order_items oi WHERE oi.order_id = o.id ORDER BY oi.item_type = 'animal' DESC, oi.id LIMIT 1) AS title,
            (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS itemCount,
            (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id AND oi.item_type = 'product') AS supplyCount,
            (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id AND oi.item_type = 'animal') AS animalCount,
            (SELECT r.status FROM crypto_refund_requests r WHERE r.order_id = o.id LIMIT 1) AS refundStatus,
            (SELECT oi.id FROM order_items oi
              JOIN animal_listing_media m ON m.listing_id = oi.listing_id AND m.kind = 'photo'
              WHERE oi.order_id = o.id AND oi.item_type = 'animal'
              ORDER BY oi.id LIMIT 1) AS animalPhotoItemId,
            (SELECT m.storage_key FROM order_items oi
              JOIN product_variants v ON v.id = oi.variant_id
              JOIN product_media m ON m.product_id = v.product_id
              WHERE oi.order_id = o.id AND oi.item_type = 'product'
              ORDER BY oi.id, m.sort_order, m.id LIMIT 1) AS productPhoto
     FROM orders o
     WHERE o.user_id = ? AND NOT EXISTS (SELECT 1 FROM pet_donations d WHERE d.order_id=o.id)
     ORDER BY o.id DESC`,
    [user.id],
  );
  return rows.map((row) => {
    const supplies = Number(row.supplyCount) > 0;
    const animal = Number(row.animalCount) > 0;
    const count = Number(row.itemCount);
    return {
      id: row.id,
      number: orderNumber(row.id),
      title: row.title || 'Order',
      itemCount: count,
      summary: count > 1 ? `${count} items` : '1 item',
      paymentStatus: row.paymentStatus,
      fulfilmentStatus: row.fulfilmentStatus,
      statusLabel: customerStatus({
        payment: row.paymentStatus,
        fulfilment: row.fulfilmentStatus,
        supplies,
        animal,
        address: parsedAddress(row.shippingAddress),
        shipment: row.shipmentStatus,
        refundStatus: row.refundStatus,
      }),
      total: String(row.total),
      currency: row.currency,
      placedAt: row.placedAt,
      photo: animal ? null : row.productPhoto || null,
      photoItemId: animal && row.animalPhotoItemId ? String(row.animalPhotoItemId) : null,
    };
  });
}

function progress({ payment, fulfilment, supplies, animal, address, shipment, handover, handoverReady }) {
  const paid = ['paid', 'partially_fulfilled', 'fulfilled'].includes(payment);
  const stopped = ['cancelled', 'refunded', 'partially_refunded'].includes(payment);
  const steps = [
    { label: 'Order placed', state: 'done' },
    { label: 'Payment', state: payment === 'pending_payment' ? 'current' : stopped && !paid ? 'stopped' : paid || payment === 'payment_review' ? 'done' : 'waiting' },
  ];
  if (supplies) {
    steps.push({ label: 'Delivery address', state: address ? 'done' : paid ? 'current' : 'waiting' });
    const preparing = ['seller_confirmation_pending', 'accepted', 'preparing', 'ready'].includes(fulfilment);
    const moving = shipment === 'shipped' || fulfilment === 'in_transit';
    const arrived = shipment === 'delivered' || ['delivered', 'completed'].includes(fulfilment);
    steps.push({ label: 'Preparing', state: arrived || moving ? 'done' : address && preparing ? 'current' : 'waiting' });
    steps.push({ label: 'On the way', state: arrived ? 'done' : moving ? 'current' : 'waiting' });
    steps.push({ label: 'Delivered', state: arrived ? 'done' : 'waiting' });
  }
  if (animal) {
    steps.push({
      label: 'Handover',
      state: handover === 'completed' ? 'done' : paid && handoverReady ? 'current' : 'waiting',
    });
  }
  return steps;
}

function nextStep({ payment, supplies, animal, address, shipment, fulfilment, handover, refundStatus }) {
  if (payment === 'cancelled') return 'This order was cancelled before payment. You can buy the supplies again if they are still available.';
  if (payment === 'pending_payment') return 'Payment is still open. Nothing is sent until the payment is confirmed.';
  if (payment === 'payment_review') return 'The payment is being checked. The order stays on hold until that is finished.';
  if (payment === 'refunded') return 'A refund has been recorded for this order.';
  if (payment === 'partially_refunded') return 'A partial refund has been recorded for this order.';
  if (fulfilment === 'refund_pending') return refundSummary(refundStatus);
  if (supplies && !address) return 'Add the address where the supplies should be delivered. An animal is not shipped.';
  if (shipment === 'shipped' || fulfilment === 'in_transit') return 'The supplies are on the way to the delivery address.';
  if (shipment === 'delivered' || fulfilment === 'delivered') {
    return animal && handover !== 'completed'
      ? 'The supplies were delivered. Handover of the animal is still open.'
      : 'The supplies were delivered.';
  }
  if (supplies && ['paid', 'partially_fulfilled', 'fulfilled'].includes(payment)) {
    return animal
      ? 'Payment is confirmed. The supplies are being prepared for the address below. The animal is not shipped; handover is arranged separately.'
      : 'Payment is confirmed. The supplies are being prepared for the address below.';
  }
  if (animal && handover !== 'completed') return 'Payment is confirmed. Ownership moves only after handover is confirmed by you and the seller.';
  if (fulfilment === 'completed' || handover === 'completed') return 'This order is complete.';
  return 'Open the order for the latest update.';
}

async function getForBuyer(user, orderPublicId) {
  const orders = await query(
    `SELECT o.id, o.public_id, o.status, o.currency_code, o.subtotal_minor, o.shipping_minor, o.tax_minor, o.total_minor,
            o.shipping_address, o.created_at, o.animal_delivery_mode,o.animal_delivery_minor,o.animal_delivery_quote,o.buyer_service_fee_minor,o.buyer_service_fee_bps,o.regional_checkout_fee_minor,o.regional_checkout_fee_bps,
            (SELECT so.status FROM seller_orders so WHERE so.order_id = o.id ORDER BY (so.status='refund_pending') DESC, so.id LIMIT 1) AS fulfilment_status,
            (SELECT i.public_id FROM payment_intents i WHERE i.order_id = o.id ORDER BY i.id DESC LIMIT 1) AS payment_id
     FROM orders o
     WHERE o.public_id = ? AND o.user_id = ?`,
    [orderPublicId, user.id],
  );
  if (!orders.length) throw new AppError(404, 'not_found', 'That order could not be found.');
  const order = orders[0];
  const items = await query(
    `SELECT oi.id AS item_id, oi.title, oi.item_type, oi.quantity, oi.unit_price_minor, oi.fulfillment_status,
            p.slug, p.status AS product_status, v.sku,
            l.public_id AS listing_id, l.status AS listing_status,
            (SELECT m.id FROM animal_listing_media m WHERE m.listing_id=l.id AND m.kind='photo' ORDER BY m.sort_order,m.id LIMIT 1) AS animal_photo,
            (SELECT m.storage_key FROM product_media m WHERE m.product_id=p.id ORDER BY m.sort_order,m.id LIMIT 1) AS product_photo
     FROM order_items oi
     LEFT JOIN product_variants v ON v.id = oi.variant_id
     LEFT JOIN products p ON p.id = v.product_id
     JOIN orders o ON o.id = oi.order_id
     LEFT JOIN animal_listings l ON l.id = oi.listing_id
     WHERE o.id = ?
     ORDER BY oi.item_type = 'animal' DESC, oi.id`,
    [order.id],
  );
  const shipments = await query(
    `SELECT s.status, s.carrier, s.tracking_number, s.created_at, DATE_FORMAT(s.estimated_delivery_start,'%Y-%m-%d') AS estimatedStart, DATE_FORMAT(s.estimated_delivery_end,'%Y-%m-%d') AS estimatedEnd, s.delivered_at
     FROM shipments s JOIN seller_orders so ON so.id = s.seller_order_id
     WHERE so.order_id = ? AND s.id=(SELECT MAX(s2.id) FROM shipments s2 WHERE s2.seller_order_id=so.id) ORDER BY s.id DESC`,
    [order.id],
  );
  const transfers = await query(
    `SELECT status, buyer_confirmed_at, seller_confirmed_at FROM animal_transfers WHERE order_id = ? ORDER BY id DESC LIMIT 1`,
    [order.id],
  );
  const address = parsedAddress(order.shipping_address);
  const supplyItems=items.filter(item=>item.item_type==='product'&&!['cancelled','refunded'].includes(item.fulfillment_status));
  const supplies=supplyItems.length>0;
  const allDelivered=supplies&&supplyItems.every(item=>item.fulfillment_status==='delivered');
  const readiness=handoverReadiness({payment:order.status,address,supplyCount:supplyItems.length,undeliveredCount:supplyItems.filter(item=>item.fulfillment_status!=='delivered').length});
  const [animalTracking]=await query("SELECT status,DATE_FORMAT(estimated_start,'%Y-%m-%d') AS estimatedStart,DATE_FORMAT(estimated_end,'%Y-%m-%d') AS estimatedEnd,carrier,tracking_reference AS trackingReference,delivered_at AS deliveredAt FROM animal_delivery_tracking WHERE order_id=?",[order.id]);
  if(order.animal_delivery_mode==='delivery'&&animalTracking?.status!=='delivered'){readiness.allowed=false;readiness.reason='Awaiting animal delivery.';}
  const animalItem = items.find((item) => item.item_type === 'animal') || null;
  const shipment = shipments[0] || null;
  const transfer = transfers[0] || null;
  const locked = ['in_transit', 'delivered', 'completed'].includes(order.fulfilment_status) || ['shipped', 'delivered'].includes(shipment && shipment.status);
  const [refundRequest]=await query('SELECT status FROM crypto_refund_requests WHERE order_id=? LIMIT 1',[order.id]);
  const state = {
    payment: order.status,
    fulfilment: order.fulfilment_status,
    supplies,
    animal: Boolean(animalItem),
    address,
    shipment: allDelivered?'delivered':supplyItems.some(i=>i.fulfillment_status==='shipped')?'shipped':null,
    fulfilment: supplies&&!allDelivered&&['delivered','completed','in_transit'].includes(order.fulfilment_status)?'preparing':order.fulfilment_status,
    handover: transfer && transfer.status,
    handoverReady: readiness.allowed,
    refundStatus: refundRequest?refundRequest.status:null,
  };
  return {
    id: order.public_id,
    number: orderNumber(order.public_id),
    placedAt: order.created_at,
    paymentStatus: order.status,
    fulfilmentStatus: order.fulfilment_status,
    refundStatus: refundRequest?refundRequest.status:null,
    statusLabel: customerStatus(state),
    summary: order.fulfilment_status==='refund_pending'?nextStep(state):order.animal_delivery_mode==='delivery'&&['paid','partially_fulfilled','fulfilled'].includes(order.status)?(animalTracking?.status==='delivered'?'Animal delivery recorded. Confirm receipt when the animal is in your care.':animalTracking?.status==='in_transit'?'Your animal is on the way.':'The seller is arranging animal delivery.'):nextStep(state),
    currency: order.currency_code,
    animalDeliveryMode:order.animal_delivery_mode,animalDeliveryAmount:String(order.animal_delivery_minor),animalTracking:animalTracking||null,serviceFee:String(order.buyer_service_fee_minor),serviceFeeBps:Number(order.buyer_service_fee_bps),regionalCheckoutFee:String(order.regional_checkout_fee_minor||0),regionalCheckoutFeeBps:Number(order.regional_checkout_fee_bps||0),
    subtotal: String(order.subtotal_minor),
    shipping: String(order.shipping_minor),
    tax: String(order.tax_minor),
    total: String(order.total_minor),
    items: items.map((item) => ({
      title: item.title,
      photo: item.animal_photo ? null : item.product_photo || null,
      photoItemId: item.animal_photo ? String(item.item_id) : null,
      type: item.item_type,
      quantity: Number(item.quantity),
      price: String(item.unit_price_minor),
      slug: item.slug,
      sku: item.sku,
      listingId: item.listing_id,
      available: item.item_type === 'product' ? item.product_status === 'published' : item.listing_status === 'published',
    })),
    address,
    addressEditable: order.fulfilment_status!=='refund_pending' && order.animal_delivery_mode!=='delivery' && !locked && !['cancelled', 'refunded', 'partially_refunded'].includes(order.status),
    paymentId: order.status === 'pending_payment' ? order.payment_id : null,
    delivery: supplies?{status:!address?'address_required':allDelivered?'delivered':state.shipment==='shipped'?'shipped':!['paid','partially_fulfilled','fulfilled'].includes(order.status)?'awaiting_payment':'preparing',estimatedStart:shipments.length&&shipments.every(s=>s.estimatedStart)?shipments.map(s=>s.estimatedStart).sort()[0]:null,estimatedEnd:shipments.length&&shipments.every(s=>s.estimatedEnd)?shipments.map(s=>s.estimatedEnd).sort().at(-1):null}:null,
    shipments: shipments.map(s=>({status:s.status,carrier:s.carrier,trackingNumber:s.tracking_number,estimatedStart:s.estimatedStart,estimatedEnd:s.estimatedEnd,deliveredAt:s.delivered_at})),
    shipment: shipment ? {
      status: shipment.status,
      carrier: shipment.carrier,
      trackingNumber: shipment.tracking_number,
    } : null,
    steps: progress(state),
    handover: animalItem ? {
      status: transfer ? transfer.status : 'not_started',
      buyerConfirmed: Boolean(transfer && transfer.buyer_confirmed_at),
      sellerConfirmed: Boolean(transfer && transfer.seller_confirmed_at),
      listingId: animalItem.listing_id,
      stageReached: order.fulfilment_status!=='refund_pending' && !!transfer && (transfer.status==='completed' || readiness.allowed),
      canConfirm: order.fulfilment_status!=='refund_pending' && readiness.allowed&&!!transfer&&!transfer.buyer_confirmed_at&&transfer.status!=='completed',
      blockedReason: readiness.reason,
    } : null,
  };
}

async function addressDestination(run,order,country){
  if(!/^[A-Z]{2}$/.test(country))throw new AppError(400,'invalid_country','Choose a valid country.');
  const known=await run('SELECT code FROM countries WHERE code=?',[country]);
  if(!known.length)throw new AppError(400,'invalid_country','Choose a valid country.');
  const prior=parsedAddress(order.shipping_address);
  if(country===(prior?.countryCode||order.country_code))return {allowed:true,message:null};
  const lines=await run("SELECT oi.quantity,oi.unit_price_minor AS unitPrice,v.id AS variantId,v.weight_grams AS weightGrams,p.category_id AS categoryId,CASE WHEN oi.item_type='product' THEN COALESCE(p.shipping_required,1) ELSE 0 END AS shippingRequired FROM order_items oi LEFT JOIN product_variants v ON v.id=oi.variant_id LEFT JOIN products p ON p.id=v.product_id WHERE oi.order_id=?",[order.id]);
  const pricing=await deliveryPricing(run,lines,country,order.currency_code);
  if(pricing.shipping===null)return {allowed:false,code:'shipping_unavailable',message:'Delivery is not available in this country yet.'};
  const storedRegional=BigInt(order.regional_checkout_fee_minor||0);
  if(pricing.shipping!==String(order.shipping_minor)||pricing.tax!==String(order.tax_minor)||pricing.regionalFee!==storedRegional.toString())return {allowed:false,code:'delivery_change_review',message:'A delivery adjustment is required for this order.',shipping:pricing.shipping,tax:pricing.tax,regionalFee:pricing.regionalFee,difference:(BigInt(pricing.shipping)+BigInt(pricing.tax)+BigInt(pricing.regionalFee)-BigInt(order.shipping_minor)-BigInt(order.tax_minor)-storedRegional).toString()};
  return {allowed:true,message:null};
}
async function checkAddressDestination(user,id,country){
  const rows=await query('SELECT * FROM orders WHERE public_id=? AND user_id=?',[id,user.id]);
  if(!rows.length)throw new AppError(404,'not_found','That order could not be found.');
  return addressDestination(query,rows[0],String(country||'').toUpperCase());
}
async function saveDeliveryAddress(user, orderPublicId, input) {
  return withTransaction(async (connection) => {
    const orders = await exec(connection, 'SELECT * FROM orders WHERE public_id = ? AND user_id = ? FOR UPDATE', [orderPublicId, user.id]);
    if (!orders.length) throw new AppError(404, 'not_found', 'That order could not be found.');
    if (['cancelled', 'refunded', 'partially_refunded'].includes(orders[0].status)) {
      throw new AppError(409, 'order_closed', 'This order can no longer take a delivery address.');
    }
    const seller = await exec(connection, 'SELECT status FROM seller_orders WHERE order_id = ? ORDER BY id', [orders[0].id]);
    const shipment = await exec(
      connection,
      `SELECT s.status FROM shipments s JOIN seller_orders so ON so.id = s.seller_order_id WHERE so.order_id = ? ORDER BY s.id DESC`,
      [orders[0].id],
    );
    if(seller.some(s=>s.status==='refund_pending'))throw new AppError(409,'refund_pending','Address changes are unavailable while a refund is under review.');
    if (seller.some(s=>['in_transit','delivered','completed'].includes(s.status)) || shipment.some(s=>['shipped','delivered'].includes(s.status))) {
      throw new AppError(409, 'already_sent', 'This order has already been sent. The delivery address can no longer be changed.');
    }
    const address = await normalizeAddress(connection, input);
    if (!address) throw new AppError(400, 'invalid_address', 'Enter the delivery address.');
    if(orders[0].animal_delivery_mode==='delivery')throw new AppError(409,'delivery_address_locked','Contact support to change a confirmed animal transport route.');
    const prior=parsedAddress(orders[0].shipping_address);
    const destination=await addressDestination((sql,params)=>exec(connection,sql,params),orders[0],address.countryCode);
    if(!destination.allowed)throw new AppError(409,destination.code,destination.message);
    if(JSON.stringify(prior)!==JSON.stringify(address))await exec(connection,"UPDATE shipments s JOIN seller_orders so ON so.id=s.seller_order_id SET s.estimated_delivery_start=NULL,s.estimated_delivery_end=NULL,s.carrier=NULL,s.tracking_number=NULL WHERE so.order_id=? AND s.status='preparing'",[orders[0].id]);
    await exec(connection, 'UPDATE orders SET shipping_address = ? WHERE id = ?', [JSON.stringify(address), orders[0].id]);
    return address;
  });
  return getForBuyer(user, orderPublicId);
}

async function buyAgain(user, orderPublicId) {
  const orders = await query('SELECT id FROM orders WHERE public_id = ? AND user_id = ?', [orderPublicId, user.id]);
  if (!orders.length) throw new AppError(404, 'not_found', 'That order could not be found.');
  const items = await query(
    `SELECT oi.title, oi.item_type, oi.quantity, v.sku, p.status AS product_status, l.public_id AS listing_id, l.status AS listing_status
     FROM order_items oi
     LEFT JOIN product_variants v ON v.id = oi.variant_id
     LEFT JOIN products p ON p.id = v.product_id
     LEFT JOIN animal_listings l ON l.id = oi.listing_id
     WHERE oi.order_id = ?`,
    [orders[0].id],
  );
  const { addCartItem } = require('./commerceService');
  const added = [];
  const skipped = [];
  for (const item of items.filter((row) => row.item_type === 'product')) {
    if (!item.sku || item.product_status !== 'published') {
      skipped.push({ title: item.title, reason: 'This supply is no longer available.' });
      continue;
    }
    try {
      await addCartItem(user, item.sku, Math.min(20, Number(item.quantity) || 1));
      added.push({ title: item.title, quantity: Math.min(20, Number(item.quantity) || 1) });
    } catch (error) {
      skipped.push({ title: item.title, reason: error instanceof AppError ? error.message : 'This supply could not be added.' });
    }
  }
  const animal = items.find((item) => item.item_type === 'animal' && item.listing_status === 'published');
  return {
    added,
    skipped,
    animal: animal ? { listingId: animal.listing_id, title: animal.title } : null,
  };
}

async function listForSeller(user) {
  return query(
    `SELECT o.public_id AS id, so.id AS sellerOrderId, o.status AS paymentStatus, CASE WHEN EXISTS(SELECT 1 FROM seller_orders hold WHERE hold.order_id=o.id AND hold.status='refund_pending') THEN 'refund_pending' ELSE so.status END AS fulfilmentStatus,
            so.total_minor AS total, o.currency_code AS currency, o.created_at AS createdAt,
            (SELECT COUNT(*) FROM order_items x WHERE x.seller_order_id=so.id AND x.item_type='product') AS supplyCount,
            o.shipping_address IS NOT NULL AS hasAddress,o.animal_delivery_mode AS animalDeliveryMode,(SELECT status FROM animal_delivery_tracking WHERE order_id=o.id) AS animalTrackingStatus,
            (SELECT DATE_FORMAT(s.estimated_delivery_start,'%Y-%m-%d') FROM shipments s WHERE s.seller_order_id=so.id ORDER BY s.id DESC LIMIT 1) AS estimatedStart,
            (SELECT DATE_FORMAT(s.estimated_delivery_end,'%Y-%m-%d') FROM shipments s WHERE s.seller_order_id=so.id ORDER BY s.id DESC LIMIT 1) AS estimatedEnd,
            oi.title, l.public_id AS listingId, buyer.public_id AS buyerId,
            (SELECT status FROM animal_transfers t WHERE t.order_id=o.id AND t.listing_id=l.id LIMIT 1) AS transferStatus,
            (SELECT t.seller_confirmed_at IS NOT NULL FROM animal_transfers t WHERE t.order_id=o.id AND t.listing_id=l.id LIMIT 1) AS sellerConfirmed,
            (SELECT t.buyer_confirmed_at IS NOT NULL FROM animal_transfers t WHERE t.order_id=o.id AND t.listing_id=l.id LIMIT 1) AS buyerConfirmed,
            (SELECT COUNT(*) FROM order_items x WHERE x.order_id=o.id AND x.item_type='product' AND x.fulfillment_status NOT IN ('delivered','cancelled','refunded')) AS outstandingSupplies,
            (SELECT place FROM order_collections c WHERE c.order_id=o.id) AS collectionPlace,
            (SELECT status FROM order_collections c WHERE c.order_id=o.id) AS collectionStatus
     FROM seller_orders so
     JOIN orders o ON o.id = so.order_id
     JOIN organization_members om ON om.organization_id = so.organization_id
     JOIN users buyer ON buyer.id = o.user_id
     LEFT JOIN order_items oi ON oi.seller_order_id = so.id AND oi.item_type = 'animal'
     LEFT JOIN animal_listings l ON l.id = oi.listing_id
     WHERE om.user_id = ? AND om.status = 'active'
     ORDER BY o.id DESC`,
    [user.id],
  );
}

module.exports = {
  advanceFulfilment,
  saveDeliveryPlan,
  cancelUnpaid,
  listForBuyer,
  listForSeller,
  getForBuyer,
  saveDeliveryAddress,
  checkAddressDestination,
  buyAgain,
  normalizeAddress,
};
