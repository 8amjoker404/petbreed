const { query, exec, withTransaction } = require('../config/db');
const { env } = require('../config/env');
const { AppError } = require('../utils/errors');
const { uuid } = require('../utils/cryptoBox');
const { applyBps } = require('../utils/money');
const { assertPackageReady } = require('./careService');
const { changeStatus } = require('./listingService');
const { createIntent, attachQuote } = require('./paymentService');
const { normalizeAddress } = require('./orderDesk');
const addressBook=require('./addressBook');
const {billableLines,deliveryPricing}=require('./deliveryPricing');
const {animalDelivery}=require('./animalDelivery');

async function takeStock(connection, variantId, quantity) {
  await deductOne(connection, variantId, quantity);
  const parts = await exec(connection, 'SELECT component_variant_id, quantity FROM product_kit_components WHERE kit_variant_id = ?', [variantId]);
  for (const part of parts) await deductOne(connection, part.component_variant_id, quantity * Number(part.quantity));
}

async function deductOne(connection, variantId, quantity) {
  const rows = await exec(
    connection,
    'SELECT warehouse_id, quantity, reserved FROM inventory WHERE variant_id = ? ORDER BY warehouse_id FOR UPDATE',
    [variantId],
  );
  const row = rows.find((item) => Number(item.quantity) - Number(item.reserved) >= quantity);
  if (!row) throw new AppError(409, 'out_of_stock', 'A selected product is no longer in stock.');
  const updated = await exec(
    connection,
    `UPDATE inventory SET quantity = quantity - ? WHERE variant_id = ? AND warehouse_id = ? AND quantity - reserved >= ?`,
    [quantity, variantId, row.warehouse_id, quantity],
  );
  if (!updated.affectedRows) throw new AppError(409, 'out_of_stock', 'A selected product is no longer in stock.');
  await exec(
    connection,
    `INSERT INTO inventory_movements (variant_id, warehouse_id, delta, reason, reference_type) VALUES (?, ?, ?, 'sale', 'order')`,
    [variantId, row.warehouse_id, -quantity],
  );
}

async function placeOrder(user, input) {
  if (user.status !== 'active') {
    throw new AppError(403, 'account_unavailable', 'This account cannot place an order right now.');
  }
  if (!user.country_code) throw new AppError(400, 'country_required', 'Add your country before checkout.');
  if (input.listingId && env.animalSalesMode === 'disabled') {
    throw new AppError(409, 'animal_sales_disabled', 'Animal purchases are not open yet.');
  }
  if (input.listingId && env.animalSalesMode === 'live' && env.paymentMode !== 'live') {
    throw new AppError(409, 'animal_sales_disabled', 'Live animal purchases are not open yet.');
  }

  return withTransaction(async (connection) => {
    const lines = [];
    let listing = null;
    let carePackageId = null;
    if (input.listingId) {
      const listings = await exec(connection, 'SELECT * FROM animal_listings WHERE public_id = ? FOR UPDATE', [input.listingId]);
      if (!listings.length) throw new AppError(404, 'not_found', 'That animal listing could not be found.');
      listing = listings[0];
      if (listing.price_minor == null || BigInt(listing.price_minor) <= 0n) {
        throw new AppError(409, 'price_unavailable', 'This listing has no asking price.');
      }
      if (listing.purpose !== 'sale') {
        throw new AppError(409, 'adoption_not_checkout', 'Adoption and rehoming are applications, not instant purchases.');
      }
      if (listing.currency_code !== 'USD' && input.assetCode) {
        throw new AppError(409, 'currency_unavailable', 'Cryptocurrency quotes are currently available for USD orders.');
      }
      const org = await exec(connection, 'SELECT * FROM organizations WHERE id = ?', [listing.organization_id]);
      if (['suspended', 'closed'].includes(org[0].status)) {
        throw new AppError(403, 'seller_unavailable', 'This seller cannot take orders.');
      }
      const reservation = await exec(
        connection,
        `SELECT * FROM animal_reservations WHERE listing_id = ? AND user_id = ? AND status = 'active' AND active_listing_id IS NOT NULL FOR UPDATE`,
        [listing.id, user.id],
      );
      if (!reservation.length || new Date(reservation[0].expires_at) < new Date()) {
        throw new AppError(409, 'reservation_required', 'Reserve this animal before checkout.');
      }
      if (!input.carePackageId) throw new AppError(400, 'care_package_required', 'Confirm the care requirements before checkout.');
      const care = await assertPackageReady(connection, user.id, input.carePackageId, listing.id);
      carePackageId = care.packageRow.id;
      lines.push({
        organizationId: listing.organization_id,
        listingOrigin: listing.catalogue_media_id != null || org[0].slug === 'petlov' ? 'petlov' : 'independent_seller',
        priceBasis: listing.price_basis || (listing.catalogue_media_id != null || org[0].slug === 'petlov' ? 'platform_asking' : 'seller_asking'),
        type: 'animal',
        listingId: listing.id,
        variantId: null,
        title: listing.title,
        quantity: 1,
        unitPrice: BigInt(listing.price_minor),
        categoryId: null,
        shippingRequired: false,
        requirementId: null,
      });
      for (const item of care.purchaseItems) {
        if(item.is_sample && (env.isProduction || env.paymentMode!=='sandbox')) throw new AppError(409,'unavailable','This item is not available for purchase.');
        if (item.currency_code !== listing.currency_code) {
          throw new AppError(409, 'currency_mismatch', 'Care products must use the same currency as the animal.');
        }
        lines.push({
          organizationId: item.organization_id,
          type: 'product',
          listingId: null,
          variantId: item.variant_id,
          title: item.name,
          quantity: 1,
          unitPrice: BigInt(item.price_minor),
          categoryId: item.category_id,
          shippingRequired: true,
          requirementId: item.requirement_id,
        });
      }
      listing.reservationId = reservation[0].id;
    }

    const cart = await exec(connection, 'SELECT * FROM carts WHERE user_id = ? FOR UPDATE', [user.id]);
    if (cart.length && !listing) {
      const cartItems = await exec(
        connection,
        `SELECT ci.quantity, v.id AS variant_id, v.price_minor, p.name, p.organization_id, p.currency_code,
                p.shipping_required, p.category_id, p.regulated_class, p.status AS product_status, p.is_sample
         FROM cart_items ci
         JOIN product_variants v ON v.id = ci.variant_id
         JOIN products p ON p.id = v.product_id
         WHERE ci.cart_id = ?`,
        [cart[0].id],
      );
      for (const item of cartItems) {
        if(item.is_sample && (env.isProduction || env.paymentMode!=='sandbox')) throw new AppError(409,'unavailable','This item is not available for purchase.');
        if(item.product_status !== 'published') throw new AppError(409,'unavailable','A basket item is no longer available.');
        if(item.currency_code !== cart[0].currency_code || item.currency_code !== 'USD') throw new AppError(409,'currency_mismatch','Basket checkout currently supports USD items only.');
        if (item.regulated_class === 'veterinary_medicine') {
          throw new AppError(403, 'regulated_product', 'A veterinary medicine in the cart cannot be purchased.');
        }
        lines.push({
          organizationId: item.organization_id,
          type: 'product',
          listingId: null,
          variantId: item.variant_id,
          title: item.name,
          quantity: Number(item.quantity),
          unitPrice: BigInt(item.price_minor),
          categoryId: item.category_id,
          shippingRequired: Boolean(item.shipping_required),
          requirementId: null,
        });
      }
    }

    if (!lines.length) throw new AppError(400, 'empty_order', 'Choose an animal or products before checkout.');
    const run=(sql,params)=>exec(connection,sql,params);
    const billable = (await billableLines(run, lines)).slice();
    lines.length = 0;
    lines.push(...billable);
    if (!lines.length) throw new AppError(400, 'empty_order', 'Choose an animal or products before checkout.');
    const address = await normalizeAddress(connection, input.addressId ? await addressBook.get(run,user.id,input.addressId) : input);
    if (!address) {
      throw new AppError(400, 'address_required', 'Enter the address where this order should be delivered.');
    }
    const currency = listing ? listing.currency_code : 'USD';
    const destination = address ? address.countryCode : user.country_code;

    let transport={mode:'collection',available:true,amount:'0'};
    if(listing){
      const [animal]=await run('SELECT weight_grams,species_id FROM animal_records WHERE id=?',[listing.animal_record_id]);
      transport=await animalDelivery(run,{...listing,...animal},address,currency,input.animalDeliveryMode||'collection');
      if(!transport.available)throw new AppError(409,'animal_delivery_unavailable',transport.reason);
    }
    const pricing=await deliveryPricing(run,lines,destination,currency,address,transport.amount);
    if(pricing.amountDue!==null){pricing.shipping=String(BigInt(pricing.shipping)+BigInt(transport.amount));pricing.amountDue=String(BigInt(pricing.amountDue)+BigInt(transport.amount));}

    if(pricing.amountDue===null)throw new AppError(409,'shipping_unavailable','Delivery is not available for this order at the selected destination.');
    if(input.expectedTotal!=null&&String(input.expectedTotal)!==pricing.amountDue)throw new AppError(409,'price_changed','Your order total has changed. Review the updated amount before continuing.');
    const subtotal=BigInt(pricing.subtotal), shipping=BigInt(pricing.shipping), tax=BigInt(pricing.tax), regionalFee=BigInt(pricing.regionalFee);
    for(const line of lines)if(line.variantId)await takeStock(connection,line.variantId,line.quantity);
    const feeRule = await exec(
      connection,
      `SELECT rate_bps FROM commission_rules
       WHERE active = 1 AND transaction_category = ? AND (country_code = ? OR country_code IS NULL)
       ORDER BY country_code IS NULL LIMIT 1`,
      [listing ? 'animal' : 'product', user.country_code],
    );
    const fee = feeRule.length ? applyBps(subtotal, feeRule[0].rate_bps) : 0n;
    const total = subtotal + shipping + tax + BigInt(pricing.serviceFee) + regionalFee;
    if (String(total) !== String(pricing.amountDue)) throw new AppError(409, 'total_mismatch', 'The checkout total could not be confirmed.');
    if (fee > total) throw new AppError(409, 'fee_misconfigured', 'The platform fee is not configured correctly.');

    const orderPublic = uuid();
    const order = await exec(
      connection,
      `INSERT INTO orders
        (public_id, user_id, status, currency_code, country_code, subtotal_minor, shipping_minor, tax_minor, fee_minor, discount_minor, total_minor, shipping_address)
       VALUES (?, ?, 'pending_payment', ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        orderPublic, user.id, currency, destination,
        subtotal.toString(), shipping.toString(), tax.toString(), fee.toString(), total.toString(),
        address ? JSON.stringify(address) : null,
      ],
    );

    await exec(connection,'UPDATE orders SET tax_quote=? WHERE id=?',[JSON.stringify(pricing.taxQuote),order.insertId]);
    await exec(connection,"UPDATE orders SET buyer_service_fee_minor=?,buyer_service_fee_bps=?,regional_checkout_fee_minor=?,regional_checkout_fee_bps=? WHERE id=?",[pricing.serviceFee,pricing.serviceFeeBps,regionalFee.toString(),pricing.regionalFeeBps,order.insertId]);
    if(listing)await exec(connection,'UPDATE orders SET animal_delivery_mode=?,animal_delivery_minor=?,animal_delivery_quote=? WHERE id=?',[transport.mode,transport.amount,JSON.stringify(transport),order.insertId]);
    if(carePackageId) {
      await exec(connection,"UPDATE orders SET care_package_id=? WHERE id=?",[carePackageId,order.insertId]);
      await exec(connection,"UPDATE customer_care_packages SET status='purchased' WHERE id=?",[carePackageId]);
    }
    const groups = new Map();
    for (const line of lines) {
      const bucket = groups.get(String(line.organizationId)) || [];
      bucket.push(line);
      groups.set(String(line.organizationId), bucket);
    }
    for (const [organizationId, bucket] of groups) {
      const groupSubtotal = bucket.reduce((sum, line) => sum + line.unitPrice * BigInt(line.quantity), 0n);
      const sellerOrder = await exec(
        connection,
        `INSERT INTO seller_orders (order_id, organization_id, status, subtotal_minor, shipping_minor, fee_minor, total_minor)
         VALUES (?, ?, 'pending_payment', ?, 0, 0, ?)`,
        [order.insertId, organizationId, groupSubtotal.toString(), groupSubtotal.toString()],
      );
      for (const line of bucket) {
        await exec(
          connection,
          `INSERT INTO order_items
            (order_id, seller_order_id, item_type, listing_origin, price_basis, variant_id, listing_id, title, quantity, unit_price_minor, currency_code, requirement_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            order.insertId, sellerOrder.insertId, line.type, line.listingOrigin || null, line.priceBasis || null, line.variantId, line.listingId,
            line.title, line.quantity, line.unitPrice.toString(), currency, line.requirementId,
          ],
        );
      }
    }

    await exec(
      connection,
      `INSERT INTO order_status_history (order_id, from_status, to_status, note) VALUES (?, NULL, 'pending_payment', 'Order placed')`,
      [order.insertId],
    );

    if (listing) {
      await changeStatus(connection, listing, 'purchase_pending', user.id, 'Checkout started');
      await exec(
        connection,
        `UPDATE animal_reservations SET status = 'converted', active_listing_id = NULL WHERE id = ?`,
        [listing.reservationId],
      );
    }

    const intent = await createIntent(connection, {
      orderId: order.insertId,
      methodCode: input.methodCode,
      amountMinor: total,
      currency,
      countryCode: user.country_code,
      category: listing ? 'animal' : 'product',
    });
    let quote = null;
    if (input.assetCode) {
      const intents = await exec(connection, 'SELECT * FROM payment_intents WHERE id = ?', [intent.id]);
      const currencies = await exec(connection, 'SELECT minor_scale FROM currencies WHERE code = ?', [currency]);
      const quoted = await attachQuote(connection, intents[0], {
        assetCode: input.assetCode,
        networkCode: input.networkCode,
        fiatScale: currencies[0].minor_scale,
      });
      quote = {
        cryptoAmount: quoted.cryptoAmount,
        rate: quoted.rate,
        payAddress: quoted.payAddress,
        source: quoted.source,
        expiresAt: quoted.expiresAt,
      };
    }

    if(cart.length && !listing) await exec(connection,'DELETE FROM cart_items WHERE cart_id=?',[cart[0].id]);
    await exec(connection,
      `DELETE wi FROM wishlist_items wi
       JOIN wishlists w ON w.id = wi.wishlist_id
       JOIN order_items oi ON oi.listing_id = wi.listing_id AND oi.item_type = 'animal'
       WHERE w.user_id = ? AND oi.order_id = ?`,
      [user.id, order.insertId]);
    await exec(connection,
      `DELETE wi FROM wishlist_items wi
       JOIN wishlists w ON w.id = wi.wishlist_id
       JOIN product_variants v ON v.product_id = wi.product_id
       JOIN order_items oi ON oi.variant_id = v.id AND oi.item_type = 'product'
       WHERE w.user_id = ? AND oi.order_id = ?`,
      [user.id, order.insertId]);
    await require('./notificationService').notify(connection,{userId:user.id,kind:'order_updated',title:'Your order has been placed',body:'Your order is awaiting payment. Sign in to review the order and payment instructions.',data:{orderId:orderPublic},dedupeKey:'order-placed:'+orderPublic});
    return {
      orderId: orderPublic,
      status: 'pending_payment',
      currency,
      subtotal: subtotal.toString(),
      shipping: shipping.toString(),
      tax: tax.toString(),
      platformFee: fee.toString(),
      total: total.toString(),
      payment: { id: intent.publicId, quote },
    };
  });
}

module.exports = { placeOrder };
