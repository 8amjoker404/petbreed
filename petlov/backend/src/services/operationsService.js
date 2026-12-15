const { query, exec, withTransaction } = require('../config/db');
const { AppError } = require('../utils/errors');
const { uuid } = require('../utils/cryptoBox');
const { env } = require('../config/env');
const { requireMember } = require('./organizationService');
const { changeStatus } = require('./listingService');
const { notify } = require('./notificationService');
const { handoverReadiness } = require('./deliveryRules');

function careText(value, max, label) {
  const trimmed = String(value || '').replace(/\s+/g, ' ').trim();
  if (!trimmed) return null;
  if (trimmed.length > max) throw new AppError(400, 'invalid_field', `${label} is too long.`);
  return trimmed;
}

function careBirth(value) {
  const text = String(value || '').trim();
  if (!text) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new AppError(400, 'invalid_birth', 'Enter a date of birth, or leave it blank.');
  const date = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.getTime() > Date.now()) {
    throw new AppError(400, 'invalid_birth', 'Enter a date of birth that has already happened, or leave it blank.');
  }
  return text;
}

function careWeight(value) {
  const text = String(value || '').trim();
  if (!text) return null;
  const kilograms = Number(text);
  if (!Number.isFinite(kilograms) || kilograms <= 0 || kilograms > 2000) {
    throw new AppError(400, 'invalid_weight', 'Enter the weight in kilograms, or leave it blank.');
  }
  return Math.round(kilograms * 1000);
}

function careChip(value) {
  const chip = String(value || '').replace(/[\s-]/g, '');
  if (!chip) return null;
  if (!/^[A-Za-z0-9]{9,15}$/.test(chip)) {
    throw new AppError(400, 'invalid_microchip', 'Enter the microchip number already implanted, or leave it blank.');
  }
  return chip;
}

async function animalFields(input) {
  const name = careText(input.name, 120, 'Name');
  if (!name || name.length < 2) throw new AppError(400, 'invalid_name', 'Enter the name you use for this animal.');
  const sex = ['female', 'male', 'unknown'].includes(input.sex) ? input.sex : null;
  if (!sex) throw new AppError(400, 'invalid_sex', 'Choose female, male, or unknown.');
  const reproductive = ['neutered', 'entire', 'unknown'].includes(input.reproductiveStatus) ? input.reproductiveStatus : 'unknown';
  const species = await query('SELECT * FROM animal_species WHERE slug = ? AND commerce_status <> \'prohibited\'', [input.speciesSlug]);
  if (!species.length) throw new AppError(400, 'invalid_species', 'Choose a species from the directory.');
  const breedName = careText(input.breedName, 120, 'Breed');
  let breedId = null;
  if (breedName) {
    const breeds = await query(
      `SELECT b.id FROM animal_breeds b
       WHERE b.species_id = ? AND b.is_active = 1 AND (LOWER(b.name) = LOWER(?) OR b.slug = ?)`,
      [species[0].id, breedName, breedName],
    );
    if (breeds.length === 1) breedId = breeds[0].id;
  }
  const attributes = { reproductiveStatus: reproductive };
  if (breedName) attributes.breedName = breedName;
  const weight = careWeight(input.weightKilograms);
  return {name,sex,speciesId:species[0].id,breedId,attributes,birth:careBirth(input.dateOfBirth),color:careText(input.color,80,'Colour'),weight,weightMg:weight==null?null:weight*1000,chip:careChip(input.microchip),diet:careText(input.dietaryNotes,1000,'Diet'),care:careText(input.specialCare,1000,'Care notes'),contact:careText(input.emergencyContact,255,'Emergency contact')};
}

async function registerAnimal(user,input){
  const f=await animalFields(input);
  const publicId = uuid();
  await withTransaction(async (connection) => {
    const created = await exec(
      connection,
      `INSERT INTO animal_records
        (public_id, species_id, breed_id, name, sex, date_of_birth, color, weight_grams, weight_milligrams, weight_source, microchip, dietary_notes, special_care, emergency_contact, attribute_values, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'profile', ?, ?, ?, ?, ?, ?)`,
      [
        publicId,f.speciesId,f.breedId,f.name,f.sex,f.birth,f.color,f.weight,f.weightMg,f.chip,f.diet,f.care,f.contact,JSON.stringify(f.attributes),user.id,
      ],
    );
    await exec(
      connection,
      `INSERT INTO animal_owners (animal_record_id, user_id, is_current, current_marker) VALUES (?, ?, 1, ?)`,
      [created.insertId, user.id, created.insertId],
    );
    await exec(
      connection,
      `INSERT INTO animal_ownership_history (animal_record_id, to_user_id, note) VALUES (?, ?, 'Registered by owner')`,
      [created.insertId, user.id],
    );
    await require('./animalCareService').recordActivity(exec.bind(null, connection), created.insertId, user.id, 'registered', 'Care record created', { name: f.name });
  });
  return { id: publicId };
}

async function myAnimals(userId) {
  return query(
    `SELECT a.public_id AS id, a.name, a.sex, a.date_of_birth, a.color, a.weight_grams, a.microchip,
            a.dietary_notes, a.special_care, a.emergency_contact, a.weight_milligrams, s.common_name AS species,s.slug AS species_slug,a.updated_at,
            (SELECT 1 FROM owner_animal_photos p WHERE p.animal_record_id=a.id AND p.user_id=o.user_id LIMIT 1) AS has_photo,
            (SELECT 1 FROM animal_transfers t JOIN animal_listing_media m ON m.listing_id=t.listing_id AND m.kind='photo' WHERE t.animal_record_id=a.id AND t.to_user_id=o.user_id AND t.status='completed' LIMIT 1) AS has_purchase_photo,
            JSON_UNQUOTE(JSON_EXTRACT(a.attribute_values, '$.reproductiveStatus')) AS reproductive_status,
            COALESCE(b.name, JSON_UNQUOTE(JSON_EXTRACT(a.attribute_values, '$.breedName'))) AS breed
     FROM animal_records a
     JOIN animal_owners o ON o.animal_record_id = a.id AND o.is_current = 1 AND o.current_marker = a.id
     JOIN animal_species s ON s.id = a.species_id
     LEFT JOIN animal_breeds b ON b.id = a.breed_id
     WHERE o.user_id = ?
     ORDER BY a.id DESC`,
    [userId],
  );
}

async function ownedAnimal(run,userId,publicId,lock=false){
 const [a]=await run('SELECT a.id,a.attribute_values FROM animal_records a JOIN animal_owners o ON o.animal_record_id=a.id AND o.is_current=1 AND o.current_marker=a.id WHERE a.public_id=? AND o.user_id=?'+(lock?' FOR UPDATE':''),[publicId,userId]);
 if(!a)throw new AppError(404,'not_found','That animal record could not be found.');
 return a;
}
async function updateAnimal(user,id,input){
 const f=await animalFields(input);
 await withTransaction(async c=>{
 const run=(sql,p)=>exec(c,sql,p);const a=await ownedAnimal(run,user.id,id,true);
 const attrs=typeof a.attribute_values==='string'?JSON.parse(a.attribute_values):a.attribute_values||{};
 delete attrs.breedName;
 await run('UPDATE animal_records SET species_id=?,breed_id=?,name=?,sex=?,date_of_birth=?,color=?,weight_grams=?,weight_milligrams=?,weight_source=?,microchip=?,dietary_notes=?,special_care=?,emergency_contact=?,attribute_values=? WHERE id=?',[f.speciesId,f.breedId,f.name,f.sex,f.birth,f.color,f.weight,f.weightMg,'profile',f.chip,f.diet,f.care,f.contact,JSON.stringify({...attrs,...f.attributes}),a.id]);
 await require('./animalCareService').recordActivity(run,a.id,user.id,'profile_updated','Profile updated',{name:f.name});
 });return {id};
}
async function saveAnimalPhoto(user,id,file){
 const storage=require('./storageService');
 if(!file||!['image/jpeg','image/png','image/webp'].includes(storage.detectMime(file.buffer)))throw new AppError(400,'invalid_photo','Choose a JPEG, PNG or WebP photograph.');
 if(storage.detectMime(file.buffer)==='image/webp'&&file.buffer.toString('ascii',8,12)!=='WEBP')throw new AppError(400,'invalid_photo','Choose a valid WebP photograph.');
 await ownedAnimal(query,user.id,id);
 const saved=await storage.saveBuffer(file.buffer,'owner-animal-photos');
 await withTransaction(async c=>{
 const run=(sql,p)=>exec(c,sql,p);const a=await ownedAnimal(run,user.id,id,true);
 await run('INSERT INTO owner_animal_photos(animal_record_id,user_id,storage_key,mime_type,storage_driver) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE storage_key=VALUES(storage_key),mime_type=VALUES(mime_type),storage_driver=VALUES(storage_driver)',[a.id,user.id,saved.key,saved.mime,saved.driver]);
 await require('./animalCareService').recordActivity(run,a.id,user.id,'photo_changed','Profile photograph updated',null);
 });return {saved:true};
}
async function animalPhoto(user,id){
 const a=await ownedAnimal(query,user.id,id);
 const [own]=await query('SELECT storage_key,mime_type,storage_driver FROM owner_animal_photos WHERE animal_record_id=? AND user_id=?',[a.id,user.id]);
 if(own)return own;
 const [photo]=await query("SELECT m.storage_key,m.mime_type FROM animal_transfers t JOIN animal_listing_media m ON m.listing_id=t.listing_id AND m.kind='photo' WHERE t.animal_record_id=? AND t.to_user_id=? AND t.status='completed' ORDER BY t.id DESC,m.sort_order,m.id LIMIT 1",[a.id,user.id]);
 if(!photo)throw new AppError(404,'not_found','No photograph has been added.');
 return photo;
}

async function confirmHandover(user, orderPublicId, careConfirmed = false) {
  return withTransaction(async (connection) => {
    const orders = await exec(connection, 'SELECT * FROM orders WHERE public_id = ? FOR UPDATE', [orderPublicId]);
    if (!orders.length) throw new AppError(404, 'not_found', 'That order could not be found.');
    if (!['paid','partially_fulfilled','fulfilled'].includes(orders[0].status)) {
      throw new AppError(409, 'payment_required', 'Ownership cannot transfer until the payment provider has confirmed payment.');
    }
    const refundHold=await exec(connection,"SELECT id FROM seller_orders WHERE order_id=? AND status='refund_pending' FOR UPDATE",[orders[0].id]);
    if(refundHold.length)throw new AppError(409,'refund_pending','Handover is unavailable while a refund is under review.');
    const transfers = await exec(
      connection,
      'SELECT * FROM animal_transfers WHERE order_id = ? FOR UPDATE',
      [orders[0].id],
    );
    if (!transfers.length) throw new AppError(404, 'not_found', 'There is no handover for this order.');
    const transfer = transfers[0];
    const isSeller = Number(transfer.from_user_id) === Number(user.id);
    const isBuyer = Number(transfer.to_user_id) === Number(user.id);
    if (!isSeller && !isBuyer) throw new AppError(403, 'forbidden', 'You are not part of this handover.');
    if(transfer.status==='completed') return {status:'completed'};
    const supplyRows=await exec(connection,"SELECT COUNT(*) AS n, COALESCE(SUM(fulfillment_status<>'delivered'),0) AS remaining FROM order_items WHERE order_id=? AND item_type='product' AND fulfillment_status NOT IN ('cancelled','refunded')",[orders[0].id]);
    const raw=orders[0].shipping_address;
    const address=raw&&(typeof raw==='string'?JSON.parse(raw):raw);
    const readiness=handoverReadiness({payment:orders[0].status,address:address?.line1,supplyCount:supplyRows[0].n,undeliveredCount:supplyRows[0].remaining});
    if(!readiness.allowed)throw new AppError(409,'handover_not_ready',readiness.reason);
    if(orders[0].animal_delivery_mode==='delivery'){const [tracking]=await exec(connection,'SELECT status FROM animal_delivery_tracking WHERE order_id=?',[orders[0].id]);if(tracking?.status!=='delivered')throw new AppError(409,'animal_delivery_pending','Animal delivery must be completed before handover.');}
    if(orders[0].care_package_id){
      const outstanding=await exec(connection,`SELECT r.title FROM customer_care_package_items i JOIN care_requirements r ON r.id=i.requirement_id WHERE i.package_id=? AND r.tier='essential' AND i.decision='unmet'`,[orders[0].care_package_id]);
      if(outstanding.length && careConfirmed!==true) throw new AppError(409,'arrival_care_pending','Confirm that outstanding care arrangements are in place before handover: '+outstanding.map(r=>r.title).join(', '));
    }
    if (isSeller) {
      await exec(connection, 'UPDATE animal_transfers SET seller_confirmed_at = CURRENT_TIMESTAMP(3) WHERE id = ?', [transfer.id]);
      transfer.seller_confirmed_at = new Date();
    }
    if (isBuyer) {
      await exec(connection, 'UPDATE animal_transfers SET buyer_confirmed_at = CURRENT_TIMESTAMP(3) WHERE id = ?', [transfer.id]);
      transfer.buyer_confirmed_at = new Date();
    }
    const sellerDone = transfer.seller_confirmed_at;
    const buyerDone = transfer.buyer_confirmed_at;
    if (sellerDone && buyerDone) {
      await exec(
        connection,
        `UPDATE animal_transfers SET status = 'completed', completed_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
        [transfer.id],
      );
      await exec(
        connection,
        `UPDATE seller_orders so SET so.status = 'completed'
         WHERE so.order_id = ? AND so.status IN ('seller_confirmation_pending', 'accepted', 'preparing', 'ready')
           AND NOT EXISTS (
             SELECT 1 FROM order_items oi
             WHERE oi.seller_order_id = so.id AND oi.item_type = 'product'
               AND oi.fulfillment_status NOT IN ('delivered', 'cancelled', 'refunded')
           )`,
        [orders[0].id],
      );
      await exec(
        connection,
        `UPDATE animal_owners SET is_current = 0, current_marker = NULL, released_at = CURRENT_TIMESTAMP(3)
         WHERE animal_record_id = ? AND is_current = 1`,
        [transfer.animal_record_id],
      );
      await exec(
        connection,
        `INSERT INTO animal_owners (animal_record_id, user_id, is_current, current_marker) VALUES (?, ?, 1, ?)`,
        [transfer.animal_record_id, transfer.to_user_id, transfer.animal_record_id],
      );
      await exec(
        connection,
        `INSERT INTO animal_ownership_history (animal_record_id, from_user_id, to_user_id, note)
         VALUES (?, ?, ?, 'Handover confirmed by both parties')`,
        [transfer.animal_record_id, transfer.from_user_id, transfer.to_user_id],
      );
      const listings = await exec(connection, 'SELECT * FROM animal_listings WHERE id = ? FOR UPDATE', [transfer.listing_id]);
      await changeStatus(connection, listings[0], 'transferred', user.id, 'Handover confirmed');
      await require('./animalCareService').recordActivity(exec.bind(null, connection), transfer.animal_record_id, transfer.to_user_id, 'ownership_transfer', 'Ownership recorded after handover', { orderId: orders[0].public_id });
      await notify(connection, {
        userId: transfer.to_user_id,
        kind: 'ownership_transfer',
        title: 'Ownership recorded',
        body: 'Both parties confirmed handover. The animal profile is now on your account. This is a Loving Hearts Pet record, not a government passport.',
        dedupeKey: `transfer:${transfer.id}`,
      });
    }
    return { status: sellerDone && buyerDone ? 'completed' : 'awaiting_handover' };
  });
}

async function createOffering(user, input) {
  const org = await requireMember(user.id, input.organizationId);
  if (org.verification_status !== 'approved') {
    throw new AppError(403, 'seller_not_verified', 'This business must be verified before offering services.');
  }
  const publicId = uuid();
  await query(
    `INSERT INTO service_offerings
      (public_id, organization_id, capability, title, description, price_minor, currency_code, duration_minutes, country_code, city)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      publicId, org.id, input.capability, input.title, input.description,
      input.priceMinor, input.currency || 'USD', input.durationMinutes || 60, org.country_code, input.city || org.city || '',
    ],
  );
  return { id: publicId };
}

async function bookService(user, offeringPublicId, startsAt) {
  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime())) throw new AppError(400, 'invalid_time', 'Choose a valid time.');
  return withTransaction(async (connection) => {
    const offerings = await exec(
      connection,
      `SELECT s.*, o.id AS org_id FROM service_offerings s
       JOIN organizations o ON o.id = s.organization_id
       WHERE s.public_id = ? FOR UPDATE`,
      [offeringPublicId],
    );
    if (!offerings.length || !offerings[0].active) throw new AppError(404, 'not_found', 'That service is not available.');
    await exec(connection, 'SELECT id FROM organizations WHERE id = ? FOR UPDATE', [offerings[0].org_id]);
    const end = new Date(start.getTime() + Number(offerings[0].duration_minutes) * 60000);
    const overlap = await exec(
      connection,
      `SELECT b.id FROM service_bookings b
       JOIN service_offerings s ON s.id = b.offering_id
       WHERE s.organization_id = ? AND b.status IN ('requested', 'confirmed')
         AND b.starts_at < ? AND b.ends_at > ?`,
      [offerings[0].org_id, end, start],
    );
    if (overlap.length) throw new AppError(409, 'time_unavailable', 'That time is already booked.');
    const publicId = uuid();
    await exec(
      connection,
      `INSERT INTO service_bookings
        (public_id, offering_id, customer_id, starts_at, ends_at, status, price_minor, currency_code)
       VALUES (?, ?, ?, ?, ?, 'confirmed', ?, ?)`,
      [publicId, offerings[0].id, user.id, start, end, offerings[0].price_minor, offerings[0].currency_code],
    );
    return { id: publicId, status: 'confirmed' };
  });
}

async function applyForAdoption(user, listingPublicId, questionnaire) {
  const listings = await query('SELECT * FROM animal_listings WHERE public_id = ?', [listingPublicId]);
  if (!listings.length || listings[0].status !== 'published') {
    throw new AppError(404, 'not_found', 'That animal is not available for adoption.');
  }
  if (!['adoption', 'rehome'].includes(listings[0].purpose)) {
    throw new AppError(409, 'not_adoption', 'This listing is not an adoption or rehoming placement.');
  }
  const publicId = uuid();
  await query(
    `INSERT INTO adoption_applications (public_id, listing_id, applicant_id, questionnaire) VALUES (?, ?, ?, ?)`,
    [publicId, listings[0].id, user.id, JSON.stringify(questionnaire || {})],
  );
  return { id: publicId, status: 'submitted' };
}

const conversations = require('./conversationService');

async function openConversation(user, input) {
  return conversations.openConversation(user, input);
}

async function sendMessage(user, conversationPublicId, body) {
  return conversations.sendMessage(user, conversationPublicId, body);
}

async function listConversations(user) {
  return conversations.listConversations(user);
}

async function listMessages(user, conversationPublicId) {
  return conversations.listMessages(user, conversationPublicId);
}

async function search(filters) {
  const q = String(filters.q || '').replace(/[^\p{L}\p{N}\s-]/gu, ' ').trim();
  const limit = 10;
  if (q.length < 2) return { animals: [], products: [], species: [], services: [], guides: [] };
  const like = `%${q}%`;
  const [animals, products, species, services, guides] = await Promise.all([
    query(
      `SELECT public_id AS id, title, city, country_code FROM animal_listings
       WHERE status = 'published' AND (title LIKE ? OR summary LIKE ?) LIMIT ?`,
      [like, like, limit],
    ),
    query(
      `SELECT slug, name FROM products WHERE status = 'published' AND (name LIKE ? OR brand LIKE ?) LIMIT ?`,
      [like, like, limit],
    ),
    query(
      `SELECT slug, common_name AS name FROM animal_species WHERE is_active = 1 AND commerce_status <> 'prohibited' AND common_name LIKE ? LIMIT ?`,
      [like, limit],
    ),
    query(
      `SELECT public_id AS id, title, city FROM service_offerings WHERE active = 1 AND title LIKE ? LIMIT ?`,
      [like, limit],
    ),
    query(
      `SELECT slug, title FROM care_guides WHERE published = 1 AND (title LIKE ? OR body LIKE ?) LIMIT ?`,
      [like, like, limit],
    ),
  ]);
  return { animals, products, species, services, guides };
}

async function askAssistant(user, question) {
  const text = String(question || '').trim();
  if (text.length < 3) throw new AppError(400, 'invalid_question', 'Ask a question about care, products, or services.');
  const urgent = /seizure|not breathing|unconscious|bleeding heavily|poison/i.test(text);
  const animals = await myAnimals(user.id);
  const guidance = urgent
    ? 'This may need urgent veterinary care. Contact a veterinarian or an emergency clinic. Loving Hearts Pet cannot diagnose illness or prescribe medicine.'
    : 'Care suggestions below come from Loving Hearts Pet requirements for the species on your account. They are not a diagnosis.';
  if (!env.ai.apiKey || !env.ai.baseUrl) {
    await query(
      `INSERT INTO ai_usage_records (user_id, model, status) VALUES (?, 'unavailable', 'unavailable')`,
      [user.id],
    );
    return {
      status: 'unavailable',
      message: 'The assistant is not connected yet. Published care requirements remain the guidance Loving Hearts Pet will stand behind.',
      guidance,
      animals,
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), env.ai.timeoutMs);
  try {
    const response = await fetch(`${env.ai.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.ai.apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: env.ai.model,
        messages: [
          {
            role: 'system',
            content: 'You are the Loving Hearts Pet care assistant. Use only the supplied records. Do not diagnose, prescribe, or invent listings. For urgent symptoms, tell the person to contact a veterinarian.',
          },
          { role: 'user', content: `${guidance}\nRecords: ${JSON.stringify(animals)}\nQuestion: ${text}` },
        ],
      }),
      signal: controller.signal,
    });
    const payload = await response.json();
    await query(
      `INSERT INTO ai_usage_records (user_id, model, status) VALUES (?, ?, 'ok')`,
      [user.id, env.ai.model || 'configured'],
    );
    return {
      status: 'ok',
      message: payload.choices && payload.choices[0] ? payload.choices[0].message.content : guidance,
      guidance,
      animals,
    };
  } catch (error) {
    return { status: 'unavailable', message: guidance, guidance, animals };
  } finally {
    clearTimeout(timer);
  }
}

async function overview() {
  const [users, listings, orders, payments, animals] = await Promise.all([
    query(`SELECT status, COUNT(*) AS total FROM users GROUP BY status`),
    query(`SELECT status, COUNT(*) AS total FROM animal_listings GROUP BY status`),
    query(`SELECT status, COUNT(*) AS total FROM orders GROUP BY status`),
    query(`SELECT status, COUNT(*) AS total FROM payment_intents GROUP BY status`),
    query(`SELECT COUNT(*) AS total FROM animal_records`),
  ]);
  const paid = await query(
    `SELECT COALESCE(SUM(total_minor), 0) AS total, currency_code
     FROM orders WHERE status = 'paid' GROUP BY currency_code`,
  );
  return { users, listings, orders, payments, animals: Number(animals[0].total), paidOrders: paid };
}

async function suspendUser(actor, publicId) {
  const users = await query('SELECT id FROM users WHERE public_id = ?', [publicId]);
  if (!users.length) throw new AppError(404, 'not_found', 'That account could not be found.');
  await query(`UPDATE users SET status = 'suspended' WHERE id = ?`, [users[0].id]);
  await query(
    `UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP(3), revoke_reason = 'suspended' WHERE user_id = ? AND revoked_at IS NULL`,
    [users[0].id],
  );
  return { suspended: true };
}

module.exports = {
  registerAnimal,
  myAnimals,
  updateAnimal,saveAnimalPhoto,animalPhoto,
  confirmHandover,
  createOffering,
  bookService,
  applyForAdoption,
  openConversation,
  sendMessage,
  listConversations,
  listMessages,
  search,
  askAssistant,
  overview,
  suspendUser,
};
