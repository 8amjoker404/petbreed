const {env}=require('../config/env');
const { query, exec, withTransaction } = require('../config/db');
const { AppError } = require('../utils/errors');
const { uuid } = require('../utils/cryptoBox');
const { toMinor } = require('../utils/money');
const { slugify } = require('../utils/text');
const {billableLines,deliveryPricing}=require('./deliveryPricing');
const { requireMember } = require('./organizationService');

async function createProduct(user, input) {
  const org = await requireMember(user.id, input.organizationId);
  const categories = await query('SELECT * FROM product_categories WHERE slug = ?', [input.categorySlug]);
  if (!categories.length) throw new AppError(400, 'invalid_category', 'Choose a product category.');
  if (categories[0].regulated_class === 'veterinary_medicine' || input.regulatedClass === 'veterinary_medicine') {
    throw new AppError(403, 'regulated_product', 'Veterinary medicines cannot be listed until a regional authorization is approved.');
  }
  const currency = String(input.currency || 'USD').toUpperCase();
  const currencies = await query('SELECT minor_scale FROM currencies WHERE code = ?', [currency]);
  if (!currencies.length) throw new AppError(400, 'invalid_currency', 'Choose a supported currency.');
  const price = toMinor(input.price, currencies[0].minor_scale);
  if (price <= 0n) throw new AppError(400, 'invalid_price', 'Enter a price.');
  const species = await query(
    `SELECT id FROM animal_species WHERE slug IN (${(input.speciesSlugs || []).map(() => '?').join(',') || 'NULL'}) AND commerce_status = 'permitted'`,
    input.speciesSlugs || [],
  );
  if (!(input.speciesSlugs || []).length || species.length !== input.speciesSlugs.length) {
    throw new AppError(400, 'species_required', 'Choose the species this product is suitable for.');
  }
  const publicId = uuid();
  const slug = `${slugify(input.name)}-${publicId.slice(0, 8)}`;
  await withTransaction(async (connection) => {
    const product = await exec(
      connection,
      `INSERT INTO products
        (public_id, slug, organization_id, category_id, brand, name, description, status, currency_code, shipping_required, regulated_class)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, 'none')`,
      [
        publicId, slug, org.id, categories[0].id, input.brand || null,
        String(input.name).trim(), String(input.description || '').trim(), currency,
        input.shippingRequired === false ? 0 : 1,
      ],
    );
    const variant = await exec(
      connection,
      `INSERT INTO product_variants (product_id, sku, name, price_minor, status) VALUES (?, ?, ?, ?, 'active')`,
      [product.insertId, String(input.sku).trim(), input.variantName || 'Standard', price.toString()],
    );
    for (const row of species) {
      await exec(
        connection,
        `INSERT INTO product_species_compatibility (product_id, species_id) VALUES (?, ?)`,
        [product.insertId, row.id],
      );
    }
    const warehouse = await exec(
      connection,
      `INSERT INTO warehouses (organization_id, name, country_code, city) VALUES (?, ?, ?, ?)`,
      [org.id, input.warehouseName || 'Primary', org.country_code, org.city || ''],
    );
    const quantity = Number(input.quantity || 0);
    await exec(
      connection,
      `INSERT INTO inventory (variant_id, warehouse_id, quantity, reserved) VALUES (?, ?, ?, 0)`,
      [variant.insertId, warehouse.insertId, quantity],
    );
    await exec(
      connection,
      `INSERT INTO inventory_movements (variant_id, warehouse_id, delta, reason) VALUES (?, ?, ?, 'opening')`,
      [variant.insertId, warehouse.insertId, quantity],
    );
  });
  return getProduct(slug);
}

async function publishProduct(user, slug) {
  const rows = await query('SELECT p.*, o.public_id AS org_public, o.verification_status, o.status AS org_status FROM products p JOIN organizations o ON o.id = p.organization_id WHERE p.slug = ?', [slug]);
  if (!rows.length) throw new AppError(404, 'not_found', 'That product could not be found.');
  await requireMember(user.id, rows[0].org_public);
  if (rows[0].verification_status !== 'approved' || rows[0].org_status !== 'active') {
    throw new AppError(403, 'seller_not_verified', 'This business must be verified before a product can be published.');
  }
  if (rows[0].regulated_class === 'veterinary_medicine') {
    throw new AppError(403, 'regulated_product', 'Veterinary medicines cannot be published.');
  }
  await query(`UPDATE products SET status = 'published' WHERE id = ?`, [rows[0].id]);
  return getProduct(slug);
}

async function getProduct(slug) {
  const rows = await query(
    `SELECT p.public_id AS id, p.slug, p.name, p.brand, p.model_name, p.description, p.status, p.currency_code,
            p.shipping_required, p.is_sample, p.is_kit, p.dimensions_text, p.capacity_text, p.materials_text,
            p.package_contents, p.age_size_note, p.delivery_note, p.usage_note,
            c.slug AS category_slug, c.name AS category_name,
            o.public_id AS seller_id, o.name AS organization_name, o.verification_status,
            d.slug AS seller_slug, d.name AS seller_name, d.city AS seller_city, d.kind AS seller_kind,
            d.is_platform AS seller_platform, d.demonstration_note AS seller_note
     FROM products p
     JOIN product_categories c ON c.id = p.category_id
     JOIN organizations o ON o.id = p.organization_id
     LEFT JOIN demonstration_sellers d ON d.id = p.demonstration_seller_id
     WHERE p.slug = ?`,
    [slug],
  );
  if (!rows.length || (rows[0].is_sample && env.isProduction)) throw new AppError(404, 'not_found', 'That product could not be found.');
  const variants = await query(
    `SELECT v.sku, v.name, v.price_minor, COALESCE(SUM(i.quantity - i.reserved), 0) AS available
     FROM product_variants v
     LEFT JOIN inventory i ON i.variant_id = v.id
     JOIN products p ON p.id = v.product_id
     WHERE p.slug = ? AND v.status = 'active'
     GROUP BY v.id, v.sku, v.name, v.price_minor`,
    [slug],
  );
  const species = await query(
    `SELECT s.slug, s.common_name FROM animal_species s
     JOIN product_species_compatibility c ON c.species_id = s.id
     JOIN products p ON p.id = c.product_id WHERE p.slug = ?`,
    [slug],
  );
  const photos = await query(
    `SELECT m.storage_key, m.source_url, m.license_name, m.license_url, m.author_name
     FROM product_media m JOIN products p ON p.id = m.product_id
     WHERE p.slug = ? ORDER BY m.sort_order, m.id`,
    [slug],
  );
  const kitItems = await query(
    `SELECT cp.slug, cp.name, cv.sku, k.quantity, cv.price_minor
     FROM product_kit_components k
     JOIN product_variants kv ON kv.id = k.kit_variant_id
     JOIN products kp ON kp.id = kv.product_id
     JOIN product_variants cv ON cv.id = k.component_variant_id
     JOIN products cp ON cp.id = cv.product_id
     WHERE kp.slug = ?`,
    [slug],
  );
  const related = await query(
    `SELECT p2.slug, p2.name, MIN(v.price_minor) AS price_minor, p2.currency_code,
            (SELECT storage_key FROM product_media WHERE product_id = p2.id ORDER BY sort_order, id LIMIT 1) AS photo
     FROM products p
     JOIN product_species_compatibility c ON c.product_id = p.id
     JOIN product_species_compatibility c2 ON c2.species_id = c.species_id
     JOIN products p2 ON p2.id = c2.product_id AND p2.id <> p.id AND p2.status = 'published'
     JOIN product_variants v ON v.product_id = p2.id
     WHERE p.slug = ?
     GROUP BY p2.id, p2.slug, p2.name, p2.currency_code
     ORDER BY p2.name LIMIT 4`,
    [slug],
  );
  const row = rows[0];
  return {
    ...row,
    isSample: Boolean(row.is_sample),
    isKit: Boolean(row.is_kit),
    verifiedSeller: false,
    demonstration: Boolean(row.seller_slug),
    seller: row.seller_slug ? {
      slug: row.seller_slug,
      name: row.seller_name,
      city: row.seller_city,
      kind: row.seller_kind,
      platform: Boolean(row.seller_platform),
      note: row.seller_note,
    } : null,
    variants: variants.map((variant) => ({
      sku: variant.sku,
      name: variant.name,
      price: String(variant.price_minor),
      available: Number(variant.available),
    })),
    species,
    photos: photos.map((photo) => ({
      src: photo.storage_key,
      source: photo.source_url,
      license: photo.license_name,
      licenseUrl: photo.license_url,
      author: photo.author_name,
    })),
    kitItems: kitItems.map((item) => ({
      slug: item.slug, name: item.name, sku: item.sku, quantity: Number(item.quantity), price: String(item.price_minor),
    })),
    related: related.map((item) => ({
      slug: item.slug, name: item.name, price: String(item.price_minor), currency: item.currency_code, photo: item.photo,
    })),
  };
}

async function listProducts(filters) {
  const where = ["p.status = 'published'"];
  if (env.isProduction) where.push("p.is_sample=0");
  const params = [];
  if (filters.category) {
    where.push('c.slug = ?');
    params.push(filters.category);
  }
  if (filters.species) {
    where.push(`EXISTS (
      SELECT 1 FROM product_species_compatibility pc
      JOIN animal_species s ON s.id = pc.species_id
      WHERE pc.product_id = p.id AND s.slug = ?)`);
    params.push(filters.species);
  }
  if (filters.q) {
    where.push('(p.name LIKE ? OR p.description LIKE ? OR p.brand LIKE ?)');
    params.push('%'+filters.q+'%','%'+filters.q+'%','%'+filters.q+'%');
  }
  if (filters.seller) {
    where.push('d.slug = ?');
    params.push(filters.seller);
  }
  if (filters.kind === 'kit') where.push('p.is_kit = 1');
  if (filters.kind === 'product') where.push('p.is_kit = 0');
  if (filters.availability === 'in_stock') {
    where.push(`EXISTS (SELECT 1 FROM product_variants sv JOIN inventory si ON si.variant_id = sv.id WHERE sv.product_id = p.id AND si.quantity - si.reserved > 0)`);
  }
  const min = Number(filters.min);
  const max = Number(filters.max);
  if (Number.isFinite(min) && min > 0) {
    where.push('v.price_minor >= ?');
    params.push(Math.round(min * 100));
  }
  if (Number.isFinite(max) && max > 0) {
    where.push('v.price_minor <= ?');
    params.push(Math.round(max * 100));
  }
  // Hash a visit seed and immutable product ID instead of RAND(), so pages do not overlap.
  const seed = typeof filters.seed === 'string' && /^[a-f0-9]{16}$/.test(filters.seed) ? filters.seed : '0000000000000000';
  const ordering = {
    price_asc: 'price_minor ASC, p.name ASC, p.id ASC',
    price_desc: 'price_minor DESC, p.name ASC, p.id ASC',
    name: 'p.name ASC, p.id ASC',
  };
  const shuffled = filters.sort === 'discover';
  const sort = shuffled ? 'SHA2(CONCAT(?, p.id), 256) ASC, p.id ASC' : ordering[filters.sort] || ordering.name;
  const limit = Math.min(Number(filters.limit) || 20, 48);
  const offset = Math.max(Number(filters.offset) || 0, 0);
  const rows = await query(
    `SELECT p.slug, p.name, p.brand, p.currency_code, c.name AS category_name,
            MAX(p.is_sample) AS is_sample, MAX(p.is_kit) AS is_kit, MAX(c.slug) AS category_slug,
            MIN(v.price_minor) AS price_minor,
            MAX(d.name) AS seller_name, MAX(d.slug) AS seller_slug,
            (SELECT storage_key FROM product_media WHERE product_id = p.id ORDER BY sort_order, id LIMIT 1) AS photo,
            COALESCE(SUM(i.quantity - i.reserved), 0) AS available
     FROM products p
     JOIN product_categories c ON c.id = p.category_id
     JOIN product_variants v ON v.product_id = p.id
     LEFT JOIN inventory i ON i.variant_id = v.id
     LEFT JOIN demonstration_sellers d ON d.id = p.demonstration_seller_id
     WHERE ${where.join(' AND ')}
     GROUP BY p.id, p.slug, p.name, p.brand, p.currency_code, c.name
     ORDER BY ${sort}
     LIMIT ? OFFSET ?`,
    [...params, ...(shuffled ? [seed] : []), limit, offset],
  );
  const mapped = rows.map((row) => ({
    slug: row.slug,
    name: row.name,
    brand: row.brand,
    currency: row.currency_code,
    category: row.category_name,
    categorySlug: row.category_slug,
    isSample: Boolean(row.is_sample),
    isKit: Boolean(row.is_kit),
    price: row.price_minor == null ? null : String(row.price_minor),
    photo: row.photo,
    available: Number(row.available),
    seller: row.seller_slug ? { slug: row.seller_slug, name: row.seller_name } : null,
  }));
  if (filters.envelope === '1') {
    const total = await query(
      `SELECT COUNT(DISTINCT p.id) AS n
       FROM products p
       JOIN product_categories c ON c.id = p.category_id
       JOIN product_variants v ON v.product_id = p.id
       LEFT JOIN demonstration_sellers d ON d.id = p.demonstration_seller_id
       WHERE ${where.join(' AND ')}`,
      params,
    );
    return { items: mapped, total: Number(total[0].n) };
  }
  return mapped;
}

async function cartFor(user,country=user.country_code,address=null) {
  let carts = await query('SELECT * FROM carts WHERE user_id = ?', [user.id]);
  if (!carts.length) {
    await query('INSERT INTO carts (user_id, currency_code) VALUES (?, ?)', [user.id, 'USD']);
    carts = await query('SELECT * FROM carts WHERE user_id = ?', [user.id]);
  }
  const items = await query(
    `SELECT ci.id, ci.quantity, v.id AS variant_id, v.sku, v.name AS variant_name, v.price_minor, p.name, p.slug, p.currency_code,
            p.shipping_required, p.category_id, (SELECT storage_key FROM product_media WHERE product_id=p.id ORDER BY sort_order,id LIMIT 1) AS photo
     FROM cart_items ci
     JOIN product_variants v ON v.id = ci.variant_id
     JOIN products p ON p.id = v.product_id
     WHERE ci.cart_id = ?`,
    [carts[0].id],
  );
  const billable=await billableLines(query,items.map(i=>({variantId:i.variant_id,categoryId:i.category_id,unitPrice:i.price_minor,quantity:i.quantity,shippingRequired:Boolean(i.shipping_required)})));
  const pricing=await deliveryPricing(query,billable,country,carts[0].currency_code,address);
  const included=new Set(billable.map(i=>String(i.variantId)));
  return {
    currency:carts[0].currency_code,
    ...pricing,
    shippingNote:pricing.shipping==null?'Delivery is not available at this destination.':'Delivery is calculated for the whole order from its weight and destination.',
    items: items.map((item) => ({
      id: item.id,
      includedInKit: !included.has(String(item.variant_id)),
      sku: item.sku,
      name: item.name,
      photo: item.photo,
      variant: item.variant_name,
      slug: item.slug,
      quantity: item.quantity,
      price: String(item.price_minor),
      currency: item.currency_code,
    })),
  };
}

async function addCartItem(user, sku, quantity) {
  const qty = Number(quantity ?? 1);
  if (!Number.isInteger(qty) || qty < 1 || qty > 20) throw new AppError(400,'invalid_quantity','Choose a quantity between 1 and 20.');
  await withTransaction(async c => {
    await exec(c,'SELECT id FROM users WHERE id=? FOR UPDATE',[user.id]);
    const [v] = await exec(c,"SELECT v.id,p.currency_code,p.status,p.is_sample FROM product_variants v JOIN products p ON p.id=v.product_id WHERE v.sku=?",[sku]);
    if (!v || v.status !== 'published') throw new AppError(404,'not_found','That product is not available.');
    if (v.is_sample && (env.isProduction || env.paymentMode!=='sandbox')) throw new AppError(409,'unavailable','This demonstration listing is not available for payment.');
    await exec(c,'INSERT IGNORE INTO carts(user_id,currency_code) VALUES (?,?)',[user.id,v.currency_code]);
    const [cart] = await exec(c,'SELECT * FROM carts WHERE user_id=? FOR UPDATE',[user.id]);
    const items = await exec(c,'SELECT id,variant_id,quantity FROM cart_items WHERE cart_id=? AND requirement_id IS NULL FOR UPDATE',[cart.id]);
    if(items.length && cart.currency_code !== v.currency_code) throw new AppError(409,'currency_mismatch','Your basket uses a different currency.');
    if(!items.length) await exec(c,'UPDATE carts SET currency_code=? WHERE id=?',[v.currency_code,cart.id]);
    const current=items.find(i=>String(i.variant_id)===String(v.id));
    const total=Number(current?.quantity||0)+qty;
    await assertCartQuantity(c,v.id,total);
    if(current) await exec(c,'UPDATE cart_items SET quantity=? WHERE id=?',[total,current.id]);
    else await exec(c,'INSERT INTO cart_items(cart_id,variant_id,quantity) VALUES (?,?,?)',[cart.id,v.id,total]);
  });
  return cartFor(user);
}
async function assertCartQuantity(c,variantId,qty) {
  if(!Number.isInteger(qty)||qty<1||qty>20) throw new AppError(400,'invalid_quantity','Choose a quantity between 1 and 20.');
  const stock=await exec(c,'SELECT COALESCE(MAX(quantity-reserved),0) available FROM inventory WHERE variant_id=?',[variantId]);
  if(Number(stock[0].available)<qty) throw new AppError(409,'out_of_stock','The requested quantity is not available.');
  const parts=await exec(c,'SELECT component_variant_id, quantity FROM product_kit_components WHERE kit_variant_id=?',[variantId]);
  for (const part of parts) {
    const component=await exec(c,'SELECT COALESCE(MAX(quantity-reserved),0) available FROM inventory WHERE variant_id=?',[part.component_variant_id]);
    if(Number(component[0].available) < qty * Number(part.quantity)) throw new AppError(409,'out_of_stock','A kit item is no longer in stock.');
  }
}
async function listDemonstrationSellers() {
  return query(`SELECT slug, name, kind, specialty, city, is_platform AS platform, demonstration_note AS note,
    (SELECT COUNT(*) FROM products p WHERE p.demonstration_seller_id = demonstration_sellers.id AND p.status='published') AS products,
    (SELECT COUNT(*) FROM animal_listings l WHERE l.demonstration_seller_id = demonstration_sellers.id AND l.status='published') AS animals
    FROM demonstration_sellers ORDER BY is_platform DESC, name`);
}
async function getDemonstrationSeller(slug) {
  const rows = await query('SELECT slug, name, kind, specialty, city, is_platform AS platform, demonstration_note AS note FROM demonstration_sellers WHERE slug = ?', [slug]);
  if (!rows.length) throw new AppError(404, 'not_found', 'That seller profile could not be found.');
  const products = await listProducts({ seller: slug, limit: 48, envelope: '1' });
  const animals = await query(
    `SELECT l.public_id AS id, a.name, s.common_name AS species, l.city
     FROM animal_listings l
     JOIN animal_records a ON a.id = l.animal_record_id
     JOIN animal_species s ON s.id = a.species_id
     JOIN demonstration_sellers d ON d.id = l.demonstration_seller_id
     WHERE d.slug = ? AND l.status = 'published' ORDER BY a.name LIMIT 80`,
    [slug],
  );
  return { ...rows[0], platform: Boolean(rows[0].platform), products: products.items, animals };
}
async function updateCartItem(user,id,quantity) {
  await withTransaction(async c=>{
    const [cart]=await exec(c,'SELECT id FROM carts WHERE user_id=? FOR UPDATE',[user.id]);
    const [item]=cart?await exec(c,'SELECT id,variant_id FROM cart_items WHERE cart_id=? AND id=? FOR UPDATE',[cart.id,id]):[];
    if(!item) throw new AppError(404,'not_found','Basket item not found.');
    if(quantity===0) await exec(c,'DELETE FROM cart_items WHERE id=?',[item.id]);
    else {await assertCartQuantity(c,item.variant_id,quantity);await exec(c,'UPDATE cart_items SET quantity=? WHERE id=?',[quantity,item.id]);}
  });
  return cartFor(user);
}

async function ensureWishlist(userId) {
  const rows = await query('SELECT id FROM wishlists WHERE user_id = ? ORDER BY id LIMIT 1', [userId]);
  if (rows.length) return rows[0].id;
  const created = await query('INSERT INTO wishlists (user_id, name) VALUES (?, ?)', [userId, 'Saved']);
  return created.insertId;
}

async function listSaved(user) {
  const wishlistId = await ensureWishlist(user.id);
  const rows = await query(
    `SELECT wi.item_type AS type,
            l.public_id AS listing_id, l.title AS listing_title, l.status AS listing_status,
            l.purpose, l.price_minor, l.adoption_fee_minor, l.currency_code, l.city, l.country_code, l.summary,
            a.name AS animal_name, a.sex, a.date_of_birth, a.color,
            s.common_name AS species_name, b.name AS breed_name,
            (SELECT m.id FROM animal_listing_media m
              WHERE m.listing_id = l.id AND m.kind = 'photo'
              ORDER BY m.sort_order, m.id LIMIT 1) AS photo_id,
            p.slug AS product_slug, p.name AS product_name, p.status AS product_status,
            p.brand, p.description, p.currency_code AS product_currency,
            c.name AS category_name,
            (SELECT MIN(v.price_minor) FROM product_variants v
              WHERE v.product_id = p.id AND v.status = 'active') AS product_price,
            (SELECT m.storage_key FROM product_media m
              WHERE m.product_id = p.id
              ORDER BY m.sort_order, m.id LIMIT 1) AS product_photo,
            (SELECT r.id FROM animal_reservations r
              WHERE r.listing_id = l.id AND r.user_id = ? AND r.status = 'active' AND r.expires_at > CURRENT_TIMESTAMP(3)
              LIMIT 1) AS reservation_id,
            (SELECT o.public_id FROM orders o
              JOIN order_items oi ON oi.order_id = o.id
              WHERE oi.listing_id = l.id AND oi.item_type = 'animal' AND o.user_id = ?
                AND o.status NOT IN ('cancelled', 'refunded')
              ORDER BY o.id DESC LIMIT 1) AS order_id
     FROM wishlist_items wi
     LEFT JOIN animal_listings l ON l.id = wi.listing_id
     LEFT JOIN animal_records a ON a.id = l.animal_record_id
     LEFT JOIN animal_species s ON s.id = a.species_id
     LEFT JOIN animal_breeds b ON b.id = a.breed_id
     LEFT JOIN products p ON p.id = wi.product_id
     LEFT JOIN product_categories c ON c.id = p.category_id
     WHERE wi.wishlist_id = ?
       AND NOT EXISTS (
         SELECT 1 FROM orders o
         JOIN order_items oi ON oi.order_id = o.id
         WHERE o.user_id = ?
           AND o.status NOT IN ('cancelled', 'refunded')
           AND (
             (wi.item_type = 'animal' AND oi.item_type = 'animal' AND oi.listing_id = wi.listing_id)
             OR (wi.item_type = 'product' AND oi.item_type = 'product' AND oi.variant_id IN (
               SELECT v.id FROM product_variants v WHERE v.product_id = wi.product_id
             ))
           )
       )
     ORDER BY wi.id DESC`,
    [user.id, user.id, wishlistId, user.id],
  );
  return rows.map((row) => {
    if (row.type === 'animal') {
      const listed = row.listing_status === 'published' || (row.listing_status === 'reserved' && row.reservation_id != null);
      return {
        type: 'animal',
        listing_id: row.listing_id,
        listing_title: row.listing_title,
        product_slug: null,
        product_name: null,
        photo: null,
        hasPhoto: Boolean(row.photo_id),
        available: listed,
        orderId: row.order_id || null,
        animal: {
          name: row.animal_name,
          species: row.species_name,
          breed: row.breed_name,
          sex: row.sex,
          color: row.color,
          dateOfBirth: row.date_of_birth,
          city: row.city,
          countryCode: row.country_code,
          purpose: row.purpose,
          price: row.price_minor == null ? null : String(row.price_minor),
          adoptionFee: row.adoption_fee_minor == null ? null : String(row.adoption_fee_minor),
          currency: row.currency_code,
          summary: row.summary,
        },
        product: null,
      };
    }
    return {
      type: 'product',
      listing_id: null,
      listing_title: null,
      product_slug: row.product_slug,
      product_name: row.product_name,
      photo: row.product_photo || null,
      hasPhoto: Boolean(row.product_photo),
      available: row.product_status === 'published',
      orderId: null,
      animal: null,
      product: {
        name: row.product_name,
        brand: row.brand,
        category: row.category_name,
        price: row.product_price == null ? null : String(row.product_price),
        currency: row.product_currency,
        description: row.description,
      },
    };
  });
}

async function toggleSaved(user,type,id,desired) {
 if(!['animal','product'].includes(type)) throw new AppError(400,'invalid_item','Choose an animal or a product to save.');
 return withTransaction(async c=>{
  await exec(c,'SELECT id FROM users WHERE id=? FOR UPDATE',[user.id]);
  const [wish]=await exec(c,'SELECT id FROM wishlists WHERE user_id=? ORDER BY id LIMIT 1',[user.id]);
  const wishlistId=wish?.id || (await exec(c,"INSERT INTO wishlists(user_id,name) VALUES (?,'Saved')",[user.id])).insertId;
  const column=type==='animal'?'listing_id':'product_id';
  const [record]=await exec(c,type==='animal'?'SELECT id,status FROM animal_listings WHERE public_id=?':'SELECT id,status FROM products WHERE slug=?',[id]);
  if(!record) throw new AppError(404,'not_found','Item not found.');
  const existing=await exec(c,'SELECT id FROM wishlist_items WHERE wishlist_id=? AND '+column+'=?',[wishlistId,record.id]);
  const save=typeof desired==='boolean'?desired:!existing.length;
  if(!save) await exec(c,'DELETE FROM wishlist_items WHERE wishlist_id=? AND '+column+'=?',[wishlistId,record.id]);
  else if(!existing.length){
   if(!['published','reserved'].includes(record.status)) throw new AppError(409,'unavailable','Item is not available to save.');
   await exec(c,'INSERT INTO wishlist_items(wishlist_id,item_type,'+column+') VALUES (?,?,?)',[wishlistId,type,record.id]);
  }
  return {saved:save};
 });
}

const PRODUCT_STATUS = {
  draft: ['published', 'archived'],
  published: ['suspended', 'archived'],
  suspended: ['published', 'archived'],
  archived: ['published'],
};

function presentPlatformProduct(row) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.name,
    brand: row.brand || null,
    status: row.status,
    category: row.category,
    categorySlug: row.category_slug,
    price: row.price_minor == null ? null : String(row.price_minor),
    currency: row.currency_code,
    available: Number(row.available || 0),
    photo: row.photo || null,
    kind: Number(row.is_kit) ? 'kit' : 'supply',
  };
}

async function platformSections() {
  const [sections] = await query(`SELECT
    (SELECT COUNT(*) FROM animal_listings l JOIN organizations o ON o.id=l.organization_id WHERE o.slug='petlov' AND l.status='published') AS animals,
    (SELECT COUNT(*) FROM products p JOIN organizations o ON o.id=p.organization_id WHERE o.slug='petlov' AND p.is_kit=1 AND p.status='published') AS kits,
    (SELECT COUNT(*) FROM products p JOIN organizations o ON o.id=p.organization_id WHERE o.slug='petlov' AND p.is_kit=0 AND p.status='published') AS supplies`);
  return { animals: Number(sections.animals), kits: Number(sections.kits), supplies: Number(sections.supplies) };
}

async function listPlatformProducts(filters) {
  const kind = filters.kind === 'supply' ? 'supply' : filters.kind === 'kit' ? 'kit' : null;
  if (!kind) throw new AppError(400, 'invalid_kind', 'Choose care kits or supplies.');
  const page = Math.max(1, Math.min(100000, parseInt(filters.page, 10) || 1));
  const pageSize = 20;
  const search = String(filters.search || '').trim().slice(0, 120);
  const status = String(filters.status || 'all');
  const group = String(filters.group || '').trim().slice(0, 80);
  const kit = kind === 'kit' ? 1 : 0;
  const scope = "o.slug='petlov' AND p.is_kit=?";
  const grouped = await query(`SELECT p.status, COUNT(*) AS n FROM products p JOIN organizations o ON o.id=p.organization_id WHERE ${scope} GROUP BY p.status`, [kit]);
  const counts = Object.fromEntries(grouped.map((row) => [row.status, Number(row.n)]));
  const where = [scope];
  const params = [kit];
  if (status !== 'all') { where.push('p.status=?'); params.push(status); }
  if (group) { where.push('c.slug=?'); params.push(group); }
  if (search) {
    where.push('(p.name LIKE ? OR p.brand LIKE ? OR p.slug LIKE ? OR c.name LIKE ? OR EXISTS (SELECT 1 FROM product_variants sv WHERE sv.product_id=p.id AND sv.sku LIKE ?))');
    params.push(...Array(5).fill('%' + search + '%'));
  }
  const from = ` FROM products p JOIN organizations o ON o.id=p.organization_id JOIN product_categories c ON c.id=p.category_id WHERE ${where.join(' AND ')}`;
  const [total] = await query('SELECT COUNT(*) AS n' + from, params);
  const rows = await query(
    `SELECT p.public_id AS id, p.slug, p.name, p.brand, p.status, p.currency_code, p.is_kit, c.name AS category, c.slug AS category_slug,
            (SELECT MIN(v.price_minor) FROM product_variants v WHERE v.product_id=p.id AND v.status='active') AS price_minor,
            (SELECT COALESCE(SUM(i.quantity - i.reserved), 0) FROM product_variants v JOIN inventory i ON i.variant_id=v.id WHERE v.product_id=p.id) AS available,
            (SELECT m.storage_key FROM product_media m WHERE m.product_id=p.id ORDER BY m.sort_order, m.id LIMIT 1) AS photo` + from +
    ' ORDER BY p.name ASC, p.id ASC LIMIT ' + pageSize + ' OFFSET ' + ((page - 1) * pageSize),
    params,
  );
  const groups = await query(
    `SELECT c.slug, c.name, COUNT(*) AS n
     FROM products p JOIN organizations o ON o.id=p.organization_id JOIN product_categories c ON c.id=p.category_id
     WHERE ${scope}${status === 'all' ? '' : ' AND p.status=?'} GROUP BY c.id, c.slug, c.name ORDER BY c.name`,
    status === 'all' ? [kit] : [kit, status],
  );
  return {
    kind,
    rows: rows.map(presentPlatformProduct),
    counts,
    total: Number(total.n),
    page,
    pageSize,
    groups: groups.map((item) => ({ slug: item.slug, name: item.name, count: Number(item.n) })),
    sections: await platformSections(),
  };
}

async function getPlatformProduct(slug) {
  const rows = await query(
    `SELECT p.public_id AS id, p.slug, p.name, p.brand, p.description, p.status, p.currency_code, p.is_kit,
            c.name AS category, c.slug AS category_slug,
            (SELECT MIN(v.price_minor) FROM product_variants v WHERE v.product_id=p.id AND v.status='active') AS price_minor,
            (SELECT COALESCE(SUM(i.quantity - i.reserved), 0) FROM product_variants v JOIN inventory i ON i.variant_id=v.id WHERE v.product_id=p.id) AS available,
            (SELECT m.storage_key FROM product_media m WHERE m.product_id=p.id ORDER BY m.sort_order, m.id LIMIT 1) AS photo
     FROM products p
     JOIN organizations o ON o.id=p.organization_id
     JOIN product_categories c ON c.id=p.category_id
     WHERE p.slug=? AND o.slug='petlov'`,
    [slug],
  );
  if (!rows.length) throw new AppError(404, 'not_found', 'That Loving Hearts Pet product could not be found.');
  const variants = await query(
    `SELECT v.sku, v.name, v.price_minor, COALESCE(SUM(i.quantity - i.reserved), 0) AS available
     FROM product_variants v LEFT JOIN inventory i ON i.variant_id=v.id
     JOIN products p ON p.id=v.product_id
     WHERE p.slug=? GROUP BY v.id, v.sku, v.name, v.price_minor ORDER BY v.id`,
    [slug],
  );
  const species = await query(
    `SELECT s.slug, s.common_name AS name FROM animal_species s
     JOIN product_species_compatibility c ON c.species_id=s.id
     JOIN products p ON p.id=c.product_id WHERE p.slug=? ORDER BY s.common_name`,
    [slug],
  );
  const kitItems = await query(
    `SELECT cp.name, cv.sku, k.quantity
     FROM product_kit_components k
     JOIN product_variants kv ON kv.id=k.kit_variant_id
     JOIN products kp ON kp.id=kv.product_id
     JOIN product_variants cv ON cv.id=k.component_variant_id
     JOIN products cp ON cp.id=cv.product_id
     WHERE kp.slug=? ORDER BY cp.name`,
    [slug],
  );
  return {
    ...presentPlatformProduct(rows[0]),
    description: rows[0].description,
    variants: variants.map((item) => ({ sku: item.sku, name: item.name, price: String(item.price_minor), available: Number(item.available) })),
    species: species.map((item) => ({ slug: item.slug, name: item.name })),
    kitItems: kitItems.map((item) => ({ name: item.name, sku: item.sku, quantity: Number(item.quantity) })),
  };
}

async function setPlatformProductStatus(slug, status) {
  const next = String(status || '');
  const rows = await query(
    `SELECT p.id, p.status, p.regulated_class FROM products p JOIN organizations o ON o.id=p.organization_id WHERE p.slug=? AND o.slug='petlov'`,
    [slug],
  );
  if (!rows.length) throw new AppError(404, 'not_found', 'That Loving Hearts Pet product could not be found.');
  if (!(PRODUCT_STATUS[rows[0].status] || []).includes(next)) throw new AppError(409, 'invalid_transition', 'This product cannot move to that state.');
  if (next === 'published' && rows[0].regulated_class === 'veterinary_medicine') throw new AppError(403, 'regulated_product', 'Veterinary medicines cannot be published.');
  const updated = await query('UPDATE products SET status=? WHERE id=? AND status=?', [next, rows[0].id, rows[0].status]);
  if (!updated.affectedRows) throw new AppError(409, 'conflict', 'The product changed. Refresh and try again.');
  return getPlatformProduct(slug);
}

async function updatePlatformProduct(slug, input) {
  const rows = await query(
    `SELECT p.id, p.currency_code FROM products p JOIN organizations o ON o.id=p.organization_id WHERE p.slug=? AND o.slug='petlov'`,
    [slug],
  );
  if (!rows.length) throw new AppError(404, 'not_found', 'That Loving Hearts Pet product could not be found.');
  const name = String(input.name || '').trim();
  const description = String(input.description || '').trim();
  const brand = input.brand == null || String(input.brand).trim() === '' ? null : String(input.brand).trim();
  if (name.length < 2 || name.length > 180) throw new AppError(400, 'invalid_product', 'Enter a product name up to 180 characters.');
  if (description.length > 8000) throw new AppError(400, 'invalid_product', 'The description is too long.');
  if (brand && brand.length > 120) throw new AppError(400, 'invalid_product', 'The brand name is too long.');
  const currencies = await query('SELECT minor_scale FROM currencies WHERE code=?', [rows[0].currency_code]);
  if (!currencies.length) throw new AppError(400, 'invalid_currency', 'This product currency is not supported.');
  const price = toMinor(input.price, currencies[0].minor_scale);
  if (price <= 0n) throw new AppError(400, 'invalid_price', 'Enter a price.');
  const available = Number(input.available);
  if (!Number.isInteger(available) || available < 0 || available > 100000) throw new AppError(400, 'invalid_stock', 'Enter an available quantity from 0 to 100000.');
  await withTransaction(async (connection) => {
    await exec(connection, 'UPDATE products SET name=?, description=?, brand=? WHERE id=?', [name, description, brand, rows[0].id]);
    const variants = await exec(connection, `SELECT id FROM product_variants WHERE product_id=? AND status='active' ORDER BY id`, [rows[0].id]);
    if (variants.length !== 1) throw new AppError(409, 'variant_unavailable', 'This product does not have one active price to edit.');
    await exec(connection, 'UPDATE product_variants SET price_minor=? WHERE id=?', [price.toString(), variants[0].id]);
    const stock = await exec(connection, 'SELECT warehouse_id, quantity, reserved FROM inventory WHERE variant_id=? FOR UPDATE', [variants[0].id]);
    if (stock.length !== 1) throw new AppError(409, 'stock_unavailable', 'This product does not have one stock record to edit.');
    const quantity = available + Number(stock[0].reserved);
    const delta = quantity - Number(stock[0].quantity);
    await exec(connection, 'UPDATE inventory SET quantity=? WHERE variant_id=? AND warehouse_id=?', [quantity, variants[0].id, stock[0].warehouse_id]);
    if (delta !== 0) {
      await exec(connection, `INSERT INTO inventory_movements (variant_id, warehouse_id, delta, reason, reference_type) VALUES (?, ?, ?, 'adjustment', 'platform_inventory')`, [variants[0].id, stock[0].warehouse_id, delta]);
    }
  });
  return getPlatformProduct(slug);
}

module.exports = {
  createProduct, publishProduct, getProduct, listProducts, listPlatformProducts, getPlatformProduct, setPlatformProductStatus, updatePlatformProduct, cartFor, addCartItem, updateCartItem, listSaved, toggleSaved,
  listDemonstrationSellers, getDemonstrationSeller,
};
