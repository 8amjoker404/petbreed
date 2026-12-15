const express = require('express');
const multer = require('multer');
const QRCode = require('qrcode');
const { asyncHandler } = require('../middleware/asyncHandler');
const { rateLimit } = require('../middleware/rateLimit');
const { requireUser, requirePermission, requireReauth, requireReauthUnless } = require('../middleware/auth');
const { env } = require('../config/env');
const { query, ping } = require('../config/db');
const { AppError } = require('../utils/errors');
const auth = require('../services/authService');
const orgs = require('../services/organizationService');
const listings = require('../services/listingService');
const care = require('../services/careService');
const commerce = require('../services/commerceService');
const checkout = require('../services/checkoutService');
const payments = require('../services/paymentService');
const ops = require('../services/operationsService');
const orders = require('../services/orderDesk');
const addressBook=require('../services/addressBook');
const desk = require('../services/marketplaceDesk');
const { paymentUri } = require('../integrations/chain/quote');
const wallets = require('../services/walletService');
const deliveryAdmin=require('../services/deliveryAdmin');
const monitor = require('../services/paymentMonitor');
const market = require('../services/marketService');
const notes = require('../services/notificationService');
const storage = require('../services/storageService');
const sharePreview = require('../services/sharePreview');
const { verifyTurnstile } = require('../integrations/turnstile');
const { trialBalance } = require('../services/ledgerService');

const router = express.Router();
router.use('/admin',(req,res,next)=>{if(req.session&&req.session.portal!=='admin')return next(new AppError(403,'admin_session_required','Sign in to the administration portal.'));next()});
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });
const donations = require('../services/donationService');
router.get('/donations', asyncHandler(async (req,res) => res.json(await donations.campaigns())));
router.get('/donation-photos/:driver/:filename', asyncHandler(async (req,res) => {
  const {driver, filename} = req.params;
  const photo = '/donation-photos/' + driver + '/' + filename;
  if (!donations.isUpload(photo)) throw new AppError(404,'not_found','Photo not found.');
  const buffer = await storage.readStored('donations/' + filename, driver);
  res.set('Cache-Control','public, max-age=86400').type(storage.detectMime(buffer)).send(buffer);
}));
router.get('/donations/mine', requireUser, asyncHandler(async (req,res) => res.json(await donations.history(req.user))));
router.post('/donations/:id', requireUser, rateLimit({name:'donate',limit:20,windowMs:60000}),
  asyncHandler(async (req,res) => res.status(201).json(await donations.donate(req.user,req.params.id,req.body))));
const manageFunds = [requireUser, requirePermission('catalog.listing.moderate')];
router.get('/admin/donations', ...manageFunds, asyncHandler(async (req,res) => res.json(await donations.campaigns(true))));
router.post('/admin/donations', ...manageFunds, upload.single('photoFile'), asyncHandler(async (req,res) => res.status(201).json(await donations.save(null,req.body,req.user,req.file))));
router.patch('/admin/donations/:id', ...manageFunds, upload.single('photoFile'), asyncHandler(async (req,res) => res.json(await donations.save(req.params.id,req.body,req.user,req.file))));
router.get('/admin/donations/history', requireUser, requirePermission('finance.read'),
  asyncHandler(async (req,res) => res.json(await donations.history())));



function portal(req){return req.get('x-petlov-portal')==='admin'?'admin':'customer'}
function cookieName(req){return portal(req)==='admin'?'petlov_admin_refresh':'petlov_refresh'}
function refreshCookie(req,res, token) {
  res.cookie(cookieName(req), token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProduction,
    path: '/api/v1/auth',
    maxAge: env.refreshTtl * 1000,
  });
}

function context(req) {
  return { ip: req.ip, userAgent: req.get('user-agent'), portal:portal(req) };
}

const adminMailer=require('../services/adminMailer');
router.get('/admin/mailer',requireUser,requirePermission('admin.users'),asyncHandler(async(req,res)=>{res.set('Cache-Control','private, no-store');res.json(await adminMailer.list(req.query))}));
router.get('/admin/mailer/preview',requireUser,requirePermission('admin.users'),asyncHandler(async(req,res)=>res.json(adminMailer.preview())));
router.post('/admin/mailer/:id/retry',requireUser,requirePermission('admin.users'),asyncHandler(async(req,res)=>res.json(await adminMailer.retry(req.params.id))));

router.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

router.get('/ready', asyncHandler(async (req, res) => {
  await ping();
  res.json({ status: 'ready', database: 'up' });
}));

router.get('/countries', asyncHandler(async (req, res) => {
  res.json(await query('SELECT c.code, c.name, c.default_currency, EXISTS(SELECT 1 FROM shipping_rates s WHERE s.country_code=c.code AND s.active=1 AND s.amount_minor>=0) AS deliveryConfigured FROM countries c ORDER BY c.name'));
}));

router.get('/currencies', asyncHandler(async (req, res) => {
  res.json(await query('SELECT code, name, minor_scale, symbol FROM currencies ORDER BY code'));
}));

router.get('/content/:slug', asyncHandler(async (req, res) => {
  const rows = await query(
    'SELECT slug, title, body, updated_at FROM content_pages WHERE slug = ? AND locale = ?',
    [req.params.slug, req.query.locale || 'en'],
  );
  if (!rows.length) throw new AppError(404, 'not_found', 'That page could not be found.');
  res.json(rows[0]);
}));

router.get('/guides', asyncHandler(async (req, res) => {
  res.json(await query(
    `SELECT g.slug, g.title, s.common_name AS species
     FROM care_guides g LEFT JOIN animal_species s ON s.id = g.species_id
     WHERE g.published = 1 AND g.locale = 'en' ORDER BY g.title`,
  ));
}));

router.get('/guides/:slug', asyncHandler(async (req, res) => {
  const rows = await query('SELECT slug, title, body FROM care_guides WHERE slug = ? AND published = 1', [req.params.slug]);
  if (!rows.length) throw new AppError(404, 'not_found', 'That guide could not be found.');
  res.json(rows[0]);
}));


router.get('/taxonomy/categories', asyncHandler(async (req, res) => {
  res.json(await query(
    `SELECT c.slug, c.name, c.description, COUNT(s.id) AS species_count
     FROM animal_categories c
     LEFT JOIN animal_species s ON s.category_id = c.id AND s.commerce_status <> 'prohibited' AND s.is_active = 1
     WHERE c.is_active = 1
     GROUP BY c.id ORDER BY c.sort_order, c.name`,
  ));
}));

router.get('/catalogue/media', asyncHandler(async (req, res) => {
  const rows = await query(`SELECT c.slug AS category_slug, s.slug AS species_slug, s.common_name AS species_name,
      b.slug AS breed_slug, b.name AS breed_name, m.storage_key, m.mime_type, m.alt_text,
      m.photographer, m.license_name, m.license_url, m.source_url, m.rights_status, m.sort_order
    FROM catalogue_media m
    JOIN animal_categories c ON c.id=m.category_id
    JOIN animal_species s ON s.id=m.species_id
    LEFT JOIN animal_breeds b ON b.id=m.breed_id
    WHERE m.is_active=1 AND m.rights_status='approved' AND s.is_active=1 AND s.commerce_status='permitted'
    ORDER BY c.sort_order,s.common_name,b.name,m.sort_order,m.id`);
  const result = { generatedAt: new Date().toISOString(), categories: {}, species: {}, breeds: {} };
  const bySpecies = new Map();
  for (const row of rows) {
    const photo = { src: '/media/catalogue/' + row.storage_key, alt: row.alt_text,
      artist: row.photographer, license: row.license_name, licenseUrl: row.license_url, source: row.source_url, rightsStatus: row.rights_status };
    if (row.breed_slug) {
      (result.breeds[row.species_slug + '/' + row.breed_slug] ||= []).push(photo);
    } else {
      (result.species[row.species_slug] ||= []).push(photo);
      const key = row.category_slug + '/' + row.species_slug;
      if (!bySpecies.has(key)) bySpecies.set(key, { slug: row.species_slug, name: row.species_name, images: [] });
      bySpecies.get(key).images.push(photo);
    }
  }
  for (const entry of bySpecies.values()) {
    const categorySlug = rows.find(row => row.species_slug === entry.slug)?.category_slug;
    if (categorySlug) (result.categories[categorySlug] ||= []).push(entry);
  }
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.json(result);
}));

router.get('/taxonomy/species', asyncHandler(async (req, res) => {
  const params = [];
  let sql = `SELECT s.slug, s.common_name, s.scientific_name, s.care_summary, s.housing_summary, s.min_transfer_age_days,
                    c.slug AS category_slug, c.name AS category_name
             FROM animal_species s JOIN animal_categories c ON c.id = s.category_id
             WHERE s.is_active = 1 AND s.commerce_status = 'permitted'`;
  if (req.query.category) {
    sql += ' AND c.slug = ?';
    params.push(req.query.category);
  }
  sql += ' ORDER BY s.common_name';
  res.json(await query(sql, params));
}));

router.get('/taxonomy/species/:slug', asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT s.slug, s.common_name, s.scientific_name, s.commerce_status, s.care_summary, s.housing_summary,
            s.min_transfer_age_days, s.microchip_policy, c.slug AS category_slug, c.name AS category_name
     FROM animal_species s JOIN animal_categories c ON c.id = s.category_id
     WHERE s.slug = ? AND s.is_active = 1`,
    [req.params.slug],
  );
  if (!rows.length || rows[0].commerce_status === 'prohibited') {
    throw new AppError(404, 'not_found', 'That species is not available.');
  }
  const breeds = await query(
    `SELECT b.slug, b.name, b.description, b.adult_size
     FROM animal_breeds b JOIN animal_species s ON s.id = b.species_id
     WHERE s.slug = ? AND b.is_active = 1 ORDER BY b.name`,
    [req.params.slug],
  );
  res.json({ ...rows[0], breeds });
}));

router.get('/taxonomy/breeds/:slug', asyncHandler(async (req, res) => {
  const rows = await query(
    "SELECT b.slug, b.name, b.description, b.adult_size, s.slug AS species_slug, s.common_name AS species_name, c.slug AS category_slug, c.name AS category_name FROM animal_breeds b JOIN animal_species s ON s.id = b.species_id JOIN animal_categories c ON c.id = s.category_id WHERE b.slug = ? AND b.is_active = 1 AND s.is_active = 1 AND s.commerce_status = 'permitted'",
    [req.params.slug],
  );
  if (!rows.length) throw new AppError(404, 'not_found', 'That breed is not available.');
  res.json(rows[0]);
}));

router.get('/search', asyncHandler(async (req, res) => {
  res.json(await ops.search(req.query));
}));

router.get('/listings', asyncHandler(async (req, res) => {
  res.json(await listings.browse(req.query));
}));

router.get('/media/listings/:id', asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT m.storage_key, m.mime_type, l.status
     FROM animal_listing_media m
     JOIN animal_listings l ON l.id = m.listing_id
     WHERE m.id = ?`,
    [req.params.id],
  );
  if (!rows.length || !['published', 'reserved'].includes(rows[0].status) || !String(rows[0].mime_type).startsWith('image/')) {
    throw new AppError(404, 'not_found', 'That photograph is not available.');
  }
  const file = await storage.readLocal(rows[0].storage_key);
  res.set('content-type', rows[0].mime_type);
  res.set('cache-control', 'public, max-age=3600');
  res.send(file);
}));

router.get('/listings/suggest', asyncHandler(async (req, res) => {
  res.json(await listings.suggest(req.query.q));
}));

router.get('/market-quotations', asyncHandler(async (req, res) => {
  res.json(await market.list({ species: req.query.species, country: req.query.country }));
}));

router.get('/listings/:id/related', asyncHandler(async (req, res) => {
  res.json(await listings.related(req.params.id));
}));

router.get('/listings/:id', asyncHandler(async (req, res) => {
  const result = await listings.getByPublicId(req.params.id);
  res.json(result.listing);
}));

router.get('/share/animals/:id', asyncHandler(async (req, res) => {
  const html = await sharePreview.animalPage(req.params.id);
  res.set('Content-Type', 'text/html; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=300');
  res.send(html);
}));

router.get('/products', asyncHandler(async (req, res) => {
  res.json(await commerce.listProducts(req.query));
}));

router.get('/products/:slug', asyncHandler(async (req, res) => {
  const product = await commerce.getProduct(req.params.slug);
  if (product.status !== 'published') throw new AppError(404, 'not_found', 'That product could not be found.');
  res.json(product);
}));

router.get('/sellers', asyncHandler(async (req, res) => {
  res.json(await orgs.publicDirectory(req.query.capability));
}));

router.get('/demonstration-sellers', asyncHandler(async (req, res) => {
  res.json(await commerce.listDemonstrationSellers());
}));

router.get('/demonstration-sellers/:slug', asyncHandler(async (req, res) => {
  res.json(await commerce.getDemonstrationSeller(req.params.slug));
}));

router.get('/services', asyncHandler(async (req, res) => {
  const params = [];
  let sql = `SELECT s.public_id AS id, s.capability, s.title, s.description, s.price_minor, s.currency_code,
                    s.duration_minutes, s.city, s.country_code, o.name AS provider_name
             FROM service_offerings s
             JOIN organizations o ON o.id = s.organization_id
             WHERE s.active = 1 AND o.verification_status = 'approved'`;
  if (req.query.capability) {
    sql += ' AND s.capability = ?';
    params.push(req.query.capability);
  }
  sql += ' ORDER BY s.title LIMIT 50';
  res.json(await query(sql, params));
}));

router.get('/payments/methods', asyncHandler(async (req, res) => {
  const country = String(req.query.country || '').toUpperCase();
  const currency = String(req.query.currency || 'USD').toUpperCase();
  res.json(await payments.methodsFor({
    countryCode: country,
    currency,
    category: req.query.category || 'any',
  }));
}));

router.post('/auth/register', rateLimit({ name: 'register', limit: 8, windowMs: 3600000 }), asyncHandler(async (req, res) => {
  await verifyTurnstile(req.body.turnstileToken, req.ip);
  const result = await auth.register(req.body, context(req));
  res.status(201).json({ id: result.id, email: result.email, status: result.status });
}));

router.post('/auth/verify-email', asyncHandler(async (req, res) => {
  res.json(await auth.verifyEmail(req.body));
}));

router.post('/auth/resend-verification', rateLimit({ name: 'resend', limit: 5, windowMs: 3600000 }), asyncHandler(async (req, res) => {
  res.json(await auth.resendVerification(req.body.email));
}));

router.post('/auth/login', rateLimit({ name: 'login', limit: 10, windowMs: 900000 }), asyncHandler(async (req, res) => {
  const result = await auth.login(req.body, context(req));
  if (result.mfaRequired) {
    res.json({ mfaRequired: true, mfaToken: result.mfaToken });
    return;
  }
  refreshCookie(req,res, result.refreshToken);
  res.json({ accessToken: result.accessToken, user: result.user });
}));

router.post('/auth/mfa', asyncHandler(async (req, res) => {
  const result = await auth.completeMfa(req.body, context(req));
  refreshCookie(req,res, result.refreshToken);
  res.json({ accessToken: result.accessToken, user: result.user });
}));

router.post('/auth/refresh', asyncHandler(async (req, res) => {
  const token = req.cookies[cookieName(req)];
  // No session cookie: quiet 204 so boot probes do not spam the browser console.
  if (!token) return res.status(204).end();
  const result = await auth.refresh(token, context(req));
  refreshCookie(req,res, result.refreshToken);
  res.json({ accessToken: result.accessToken, user: result.user });
}));

router.post('/auth/logout', requireUser, asyncHandler(async (req, res) => {
  await auth.logout(req.session.id);
  res.clearCookie(cookieName(req), { path: '/api/v1/auth' });
  res.json({ signedOut: true });
}));

router.post('/auth/forgot-password', rateLimit({ name: 'forgot', limit: 5, windowMs: 3600000 }), asyncHandler(async (req, res) => {
  res.json(await auth.forgotPassword(req.body.email));
}));

router.post('/auth/reset-password', asyncHandler(async (req, res) => {
  res.json(await auth.resetPassword(req.body));
}));

router.post('/auth/reauthenticate', requireUser, asyncHandler(async (req, res) => {
  res.json(await auth.reauthenticate(req.user.id, req.session.id, req.body.password));
}));

router.get('/auth/me', requireUser, asyncHandler(async (req, res) => {
  res.json(await auth.currentUser(req.user.id));
}));

router.post('/auth/mfa/setup', requireUser, asyncHandler(async (req, res) => {
  res.json(await auth.setupMfa(req.user.id, req.user.email));
}));

router.post('/auth/mfa/enable', requireUser, asyncHandler(async (req, res) => {
  res.json(await auth.enableMfa(req.user.id, req.body.code));
}));

router.get('/me/addresses',requireUser,asyncHandler(async(req,res)=>res.json(await addressBook.list(req.user))));
router.post('/me/addresses',requireUser,asyncHandler(async(req,res)=>res.status(201).json(await addressBook.save(req.user,req.body))));
router.put('/me/addresses/:id',requireUser,asyncHandler(async(req,res)=>res.json(await addressBook.save(req.user,req.body,req.params.id))));
router.put('/me/addresses/:id/select',requireUser,asyncHandler(async(req,res)=>res.json(await addressBook.choose(req.user,req.params.id))));
router.delete('/me/addresses/:id',requireUser,asyncHandler(async(req,res)=>res.json(await addressBook.remove(req.user,req.params.id))));

router.get('/me/dashboard', requireUser, asyncHandler(async (req, res) => {
  const [animals, orders, reservations, unread] = await Promise.all([
    ops.myAnimals(req.user.id),
    query(`SELECT public_id AS id, status, total_minor, currency_code, created_at FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 20`, [req.user.id]),
    query(
      `SELECT r.id, l.public_id AS listing_id, l.title, r.status, r.created_at, r.expires_at,
              a.name AS animal_name, a.sex, a.date_of_birth, s.common_name AS species_name, b.name AS breed_name,
              l.city, l.country_code, l.purpose, l.price_minor, l.adoption_fee_minor, l.currency_code, l.status AS listing_status,
              (SELECT 1 FROM animal_listing_media m WHERE m.listing_id = l.id AND m.kind = 'photo' LIMIT 1) AS has_photo,
              (SELECT o.public_id FROM orders o JOIN order_items oi ON oi.order_id = o.id
                WHERE oi.listing_id = l.id AND oi.item_type = 'animal' AND o.user_id = r.user_id
                ORDER BY o.id DESC LIMIT 1) AS order_id,
              (SELECT o.status FROM orders o JOIN order_items oi ON oi.order_id = o.id
                WHERE oi.listing_id = l.id AND oi.item_type = 'animal' AND o.user_id = r.user_id
                ORDER BY o.id DESC LIMIT 1) AS order_status
       FROM animal_reservations r
       JOIN animal_listings l ON l.id = r.listing_id
       JOIN animal_records a ON a.id = l.animal_record_id
       JOIN animal_species s ON s.id = a.species_id
       LEFT JOIN animal_breeds b ON b.id = a.breed_id
       WHERE r.user_id = ? AND r.dismissed_at IS NULL ORDER BY r.id DESC LIMIT 20`,
      [req.user.id],
    ),
    notes.unreadCount(req.user.id),
  ]);
  res.json({ animals, orders, reservations, unread });
}));

router.get('/me/notifications', requireUser, asyncHandler(async (req, res) => {
  res.json(await notes.listForUser(req.user.id));
}));

router.post('/me/notifications/:id/read', requireUser, asyncHandler(async (req, res) => {
  await notes.markRead(req.user.id, req.params.id);
  res.json({ read: true });
}));

router.get('/me/animals', requireUser, asyncHandler(async (req, res) => {
  res.json(await ops.myAnimals(req.user.id));
}));

router.post('/me/animals', requireUser, asyncHandler(async (req, res) => {
  res.status(201).json(await ops.registerAnimal(req.user, req.body));
}));

router.put('/me/animals/:id',requireUser,asyncHandler(async(req,res)=>res.json(await ops.updateAnimal(req.user,req.params.id,req.body))));
router.post('/me/animals/:id/photo',requireUser,upload.single('file'),asyncHandler(async(req,res)=>res.json(await ops.saveAnimalPhoto(req.user,req.params.id,req.file))));
const animalCare = require('../services/animalCareService');
router.get('/me/animals/:id/overview', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.overview(req.user, req.params.id))));
router.get('/me/animals/:id/tasks', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.listTasks(req.user, req.params.id))));
router.post('/me/animals/:id/tasks', requireUser, asyncHandler(async (req, res) => res.status(201).json(await animalCare.saveTask(req.user, req.params.id, req.body))));
router.put('/me/animals/:id/tasks/:taskId', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.saveTask(req.user, req.params.id, req.body, req.params.taskId))));
router.post('/me/animals/:id/tasks/:taskId/status', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.setTaskStatus(req.user, req.params.id, req.params.taskId, req.body.status))));
router.delete('/me/animals/:id/tasks/:taskId', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.deleteTask(req.user, req.params.id, req.params.taskId))));
router.post('/me/animals/:id/tasks/:taskId/complete', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.completeTask(req.user, req.params.id, req.params.taskId, req.body.date, false))));
router.delete('/me/animals/:id/tasks/:taskId/complete', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.completeTask(req.user, req.params.id, req.params.taskId, req.body?.date || req.query.date, true))));
router.get('/me/animals/:id/health', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.listHealth(req.user, req.params.id))));
router.post('/me/animals/:id/health', requireUser, asyncHandler(async (req, res) => res.status(201).json(await animalCare.saveHealth(req.user, req.params.id, req.body))));
router.put('/me/animals/:id/health/:entryId', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.saveHealth(req.user, req.params.id, req.body, req.params.entryId))));
router.delete('/me/animals/:id/health/:entryId', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.deleteHealth(req.user, req.params.id, req.params.entryId))));
router.post('/me/animals/:id/vaccinations', requireUser, asyncHandler(async (req, res) => res.status(201).json(await animalCare.saveVaccination(req.user, req.params.id, req.body))));
router.put('/me/animals/:id/vaccinations/:entryId', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.saveVaccination(req.user, req.params.id, req.body, req.params.entryId))));
router.delete('/me/animals/:id/vaccinations/:entryId', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.deleteVaccination(req.user, req.params.id, req.params.entryId))));
router.post('/me/animals/:id/documents', requireUser, upload.single('file'), asyncHandler(async (req, res) => res.status(201).json(await animalCare.saveDocument(req.user, req.params.id, req.file, req.body || {}))));
router.get('/me/animals/:id/documents/:documentId', requireUser, asyncHandler(async (req, res) => {
  const file = await animalCare.documentFile(req.user, req.params.id, req.params.documentId);
  const bytes = await storage.readStored(file.storage_key, file.storage_driver);
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Content-Disposition', `inline; filename="${String(file.original_name || 'document').replace(/"/g, '')}"`);
  res.type(file.mime_type || 'application/octet-stream').send(bytes);
}));
router.delete('/me/animals/:id/documents/:documentId', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.deleteDocument(req.user, req.params.id, req.params.documentId))));
router.get('/me/animals/:id/weights', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.listWeights(req.user, req.params.id))));
router.post('/me/animals/:id/weights', requireUser, asyncHandler(async (req, res) => res.status(201).json(await animalCare.saveWeight(req.user, req.params.id, req.body))));
router.put('/me/animals/:id/weights/:weightId', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.saveWeight(req.user, req.params.id, req.body, req.params.weightId))));
router.delete('/me/animals/:id/weights/:weightId', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.deleteWeight(req.user, req.params.id, req.params.weightId))));
router.post('/me/animals/:id/milestones', requireUser, asyncHandler(async (req, res) => res.status(201).json(await animalCare.saveMilestone(req.user, req.params.id, req.body))));
router.put('/me/animals/:id/milestones/:milestoneId', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.saveMilestone(req.user, req.params.id, req.body, req.params.milestoneId))));
router.delete('/me/animals/:id/milestones/:milestoneId', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.deleteMilestone(req.user, req.params.id, req.params.milestoneId))));
router.get('/me/animals/:id/reminders', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.listReminders(req.user, req.params.id))));
router.post('/me/animals/:id/reminders', requireUser, asyncHandler(async (req, res) => res.status(201).json(await animalCare.saveReminder(req.user, req.params.id, req.body))));
router.put('/me/animals/:id/reminders/:reminderId', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.saveReminder(req.user, req.params.id, req.body, req.params.reminderId))));
router.post('/me/animals/:id/reminders/:reminderId/:action', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.reminderAction(req.user, req.params.id, req.params.reminderId, req.params.action, req.body || {}))));
router.get('/me/animals/:id/activity', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.listActivity(req.user, req.params.id, req.query.kind, req.query.before))));
router.get('/me/animals/:id/essentials', requireUser, asyncHandler(async (req, res) => res.json(await animalCare.essentials(req.user, req.params.id))));
router.get('/me/animals/:id/photo',requireUser,asyncHandler(async(req,res)=>{
 const photo=await ops.animalPhoto(req.user,req.params.id);
 if(!['image/jpeg','image/png','image/webp'].includes(photo.mime_type))throw new AppError(404,'not_found','Photograph not available.');
 const file=await storage.readStored(photo.storage_key,photo.storage_driver);
 res.set('Cache-Control','private, no-store');res.set('X-Content-Type-Options','nosniff');res.type(photo.mime_type).send(file);
}));

router.get('/me/organizations', requireUser, asyncHandler(async (req, res) => {
  res.set('Cache-Control','private, no-store');
  res.json(await orgs.getMine(req.user.id));
}));

router.post('/organizations', requireUser, asyncHandler(async (req, res) => {
  res.status(201).json(await orgs.createOrganization(req.user, req.body, context(req)));
}));

router.patch('/organizations/:id/profile',requireUser,asyncHandler(async(req,res)=>{
  res.json(await orgs.updateProfile(req.user,req.params.id,req.body,context(req)));
}));

const verificationDesk=require('../services/verificationDesk');
router.get('/organizations/:id/verification',requireUser,asyncHandler(async(req,res)=>res.json(await verificationDesk.mine(req.user,req.params.id))));
router.post('/organizations/:id/verification',requireUser,upload.array('documents',5),asyncHandler(async(req,res)=>res.status(201).json(await verificationDesk.submit(req.user,req.params.id,req.body,req.files))));

router.get('/me/listings', requireUser, asyncHandler(async (req, res) => {
  res.json(await listings.listMine(req.user));
}));

router.get('/me/orders', requireUser, asyncHandler(async (req, res) => {
  res.json(await orders.listForBuyer(req.user));
}));

router.get('/me/seller/settlements',requireUser,asyncHandler(async(req,res)=>{
 res.json(await query(`SELECT s.public_id AS id,s.status,s.amount_minor,s.currency_code,s.created_at,o.name AS seller FROM seller_settlements s JOIN organizations o ON o.id=s.organization_id JOIN organization_members m ON m.organization_id=o.id WHERE m.user_id=? AND m.status='active' AND m.member_role IN ('owner','manager') ORDER BY s.id DESC`,[req.user.id]));
}));
router.get('/me/listings/:id/photo',requireUser,asyncHandler(async(req,res)=>{
 const [photo]=await query(`SELECT a.storage_key,a.mime_type FROM animal_listing_media a JOIN animal_listings l ON l.id=a.listing_id JOIN organization_members m ON m.organization_id=l.organization_id WHERE l.public_id=? AND m.user_id=? AND m.status='active' AND a.kind='photo' ORDER BY a.sort_order,a.id LIMIT 1`,[req.params.id,req.user.id]);
 if(!photo||!['image/jpeg','image/png','image/webp'].includes(photo.mime_type))throw new AppError(404,'not_found','Photograph unavailable.');
 res.set('Cache-Control','private, no-store');res.set('X-Content-Type-Options','nosniff');res.type(photo.mime_type).send(await storage.readLocal(photo.storage_key));
}));
router.get('/me/sales', requireUser, asyncHandler(async (req, res) => {
  res.json(await orders.listForSeller(req.user));
}));

router.get('/me/reservations', requireUser, asyncHandler(async (req, res) => {
  res.json(await listings.myReservations(req.user.id));
}));

router.delete('/me/reservations/:id', requireUser, asyncHandler(async (req, res) => {
  res.json(await listings.dismissReservation(req.user.id, req.params.id));
}));

router.get('/me/reservations/:id/photo', requireUser, asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT m.storage_key, m.mime_type
     FROM animal_reservations r
     JOIN animal_listings l ON l.id = r.listing_id
     JOIN animal_listing_media m ON m.listing_id = l.id AND m.kind = 'photo'
     WHERE r.user_id = ? AND l.public_id = ?
     ORDER BY m.sort_order, m.id
     LIMIT 1`,
    [req.user.id, req.params.id],
  );
  if (!rows.length || !String(rows[0].mime_type).startsWith('image/')) {
    throw new AppError(404, 'not_found', 'That photograph is not available.');
  }
  const file = await storage.readLocal(rows[0].storage_key);
  res.set('content-type', rows[0].mime_type);
  res.set('cache-control', 'private, max-age=300');
  res.send(file);
}));

router.post('/listings', requireUser, asyncHandler(async (req, res) => {
  const result = await listings.createListing(req.user, req.body);
  res.status(201).json(result.listing);
}));

router.patch('/listings/:id', requireUser, asyncHandler(async (req, res) => {
  const result = await listings.updateListing(req.user, req.params.id, req.body);
  res.json(result.listing);
}));

router.post('/listings/:id/submit', requireUser, asyncHandler(async (req, res) => {
  const result = await listings.submitListing(req.user, req.params.id);
  res.json(result.listing);
}));

router.post('/listings/:id/publish', requireUser, asyncHandler(async (req, res) => {
  const result = await listings.publish(req.user, req.params.id);
  res.json(result.listing);
}));

router.post('/listings/:id/media', requireUser, upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) throw new AppError(400, 'file_required', 'Choose a photograph to upload.');
  const stored = await storage.saveBuffer(req.file.buffer, 'listings');
  const result = await listings.addMedia(req.user, req.params.id, stored);
  res.status(201).json(result.listing);
}));

router.post('/listings/:id/reserve', requireUser, asyncHandler(async (req, res) => {
  res.status(201).json(await listings.reserve(req.user.id, req.params.id));
}));

router.post('/listings/:id/release', requireUser, asyncHandler(async (req, res) => {
  res.json(await listings.releaseReservation(req.user.id, req.params.id));
}));

router.post('/listings/:id/pause', requireUser, asyncHandler(async (req, res) => {
  res.json((await listings.setAvailability(req.user, req.params.id, 'pause')).listing);
}));

router.post('/listings/:id/resume', requireUser, asyncHandler(async (req, res) => {
  res.json((await listings.setAvailability(req.user, req.params.id, 'resume')).listing);
}));

router.post('/listings/:id/withdraw', requireUser, asyncHandler(async (req, res) => {
  res.json((await listings.setAvailability(req.user, req.params.id, 'withdraw')).listing);
}));

router.post('/listings/:id/sold', requireUser, asyncHandler(async (req, res) => {
  res.json((await listings.setAvailability(req.user, req.params.id, 'sold')).listing);
}));

router.delete('/listings/:id', requireUser, asyncHandler(async (req, res) => {
  res.json(await listings.deleteListing(req.user, req.params.id));
}));

router.post('/admin/listings', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async (req, res) => {
  const result = await listings.createListing(req.user, req.body, { platformManaged: true });
  res.status(201).json(result.listing);
}));

router.get('/admin/platform-listings', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async (req, res) => {
  res.set('Cache-Control','private, no-store');
  res.json(await listings.listPlatformListings(req.query));
}));

router.get('/admin/platform-listings/:id', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async(req,res)=>{
 res.set('Cache-Control','private, no-store');
 res.json(await listings.getPlatformInventoryListing(req.params.id));
}));

router.get('/admin/platform-products', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  res.json(await commerce.listPlatformProducts(req.query));
}));

router.get('/admin/platform-products/:slug', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  res.json(await commerce.getPlatformProduct(req.params.slug));
}));

router.post('/admin/platform-products/:slug/status', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async (req, res) => {
  res.json(await commerce.setPlatformProductStatus(req.params.slug, req.body && req.body.status));
}));

router.patch('/admin/platform-products/:slug', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async (req, res) => {
  res.json(await commerce.updatePlatformProduct(req.params.slug, req.body || {}));
}));

router.post('/admin/listings/:id/media', requireUser, requirePermission('catalog.listing.moderate'), upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) throw new AppError(400, 'file_required', 'Choose one photograph of this animal.');
  if (!req.file.mimetype.startsWith('image/')) throw new AppError(400, 'invalid_media', 'Upload a JPEG, PNG or WebP photograph.');
  const stored = await storage.saveBuffer(req.file.buffer, 'listings');
  const result = await listings.addMedia(req.user, req.params.id, stored, { platformManaged: true });
  res.status(201).json(result.listing);
}));

router.post('/admin/listings/:id/publish', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async (req, res) => {
  const result = await listings.publishPlatform(req.params.id, req.user);
  res.json(result.listing);
}));

router.get('/admin/market-quotations', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async(req,res)=>{
 res.set('Cache-Control','private, no-store');res.json(await market.adminList(req.query));
}));
router.post('/admin/market-quotations', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async (req, res) => {
  res.status(201).json(await market.create(req.body));
}));

router.get('/care/preview/:listingId', asyncHandler(async (req, res) => {
  res.json(await care.preview(req.params.listingId, 'new'));
}));

router.post('/care/preview', asyncHandler(async (req, res) => {
  res.json(await care.preview(req.body.listingId, req.user?.experience_level || 'new'));
}));

router.get('/care/packages/:id', requireUser, asyncHandler(async (req,res)=>{
  const address=req.query.addressId?await addressBook.get(query,req.user.id,req.query.addressId):null;
  res.json(await care.checkoutPackage(req.user,req.params.id,address?.countryCode||req.query.country||req.user.country_code,{mode:req.query.mode,city:address?.city||req.query.city,region:address?.region||req.query.region,address}));
}));
router.post('/care/packages', requireUser, asyncHandler(async (req, res) => {
  res.status(201).json(await care.savePackage(req.user, req.body.listingId, req.body.items, req.user.experience_level));
}));

router.post('/products', requireUser, asyncHandler(async (req, res) => {
  res.status(201).json(await commerce.createProduct(req.user, req.body));
}));

router.post('/products/:slug/publish', requireUser, asyncHandler(async (req, res) => {
  res.json(await commerce.publishProduct(req.user, req.params.slug));
}));

router.get('/me/saved', requireUser, asyncHandler(async (req, res) => {
  res.json(await commerce.listSaved(req.user));
}));

router.get('/me/saved/:id/photo', requireUser, asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT m.storage_key, m.mime_type
     FROM wishlist_items wi
     JOIN wishlists w ON w.id = wi.wishlist_id
     JOIN animal_listings l ON l.id = wi.listing_id
     JOIN animal_listing_media m ON m.listing_id = l.id AND m.kind = 'photo'
     WHERE w.user_id = ? AND l.public_id = ?
     ORDER BY m.sort_order, m.id
     LIMIT 1`,
    [req.user.id, req.params.id],
  );
  if (!rows.length || !String(rows[0].mime_type).startsWith('image/')) {
    throw new AppError(404, 'not_found', 'That photograph is not available.');
  }
  const file = await storage.readLocal(rows[0].storage_key);
  res.set('content-type', rows[0].mime_type);
  res.set('cache-control', 'private, max-age=300');
  res.send(file);
}));

router.post('/me/saved', requireUser, asyncHandler(async (req, res) => {
  res.json(await commerce.toggleSaved(req.user, req.body.type, req.body.id, req.body.saved));
}));

router.get('/cart', requireUser, asyncHandler(async (req, res) => {
  const address=req.query.addressId?await addressBook.get(query,req.user.id,req.query.addressId):null;
  res.json(await commerce.cartFor(req.user,address?.countryCode||req.query.country||req.user.country_code,address));
}));

router.post('/cart/items', requireUser, asyncHandler(async (req, res) => {
  res.json(await commerce.addCartItem(req.user, req.body.sku, req.body.quantity));
}));

router.patch('/cart/items/:id', requireUser, asyncHandler(async (req,res)=>{
  res.json(await commerce.updateCartItem(req.user,req.params.id,req.body.quantity));
}));
router.delete('/cart/items/:id', requireUser, asyncHandler(async (req,res)=>{
  res.json(await commerce.updateCartItem(req.user,req.params.id,0));
}));

router.post('/checkout', requireUser, asyncHandler(async (req, res) => {
  res.status(201).json(await checkout.placeOrder(req.user, req.body));
}));

router.post('/orders/:id/cancel', requireUser, asyncHandler(async (req, res) => {
  res.json(await orders.cancelUnpaid(req.user, req.params.id));
}));

router.post('/orders/:id/fulfilment', requireUser, asyncHandler(async (req, res) => {
  res.json(await orders.advanceFulfilment(req.user, req.params.id, req.body.action));
}));

router.put('/orders/:id/delivery-plan', requireUser, asyncHandler(async (req,res)=>{
  res.json(await orders.saveDeliveryPlan(req.user,req.params.id,req.body));
}));

router.get('/orders/:id/items/:itemId/photo', requireUser, asyncHandler(async (req,res)=>{
  const rows=await query(`SELECT m.storage_key,m.mime_type FROM orders o JOIN order_items oi ON oi.order_id=o.id JOIN animal_listing_media m ON m.listing_id=oi.listing_id AND m.kind='photo' WHERE o.public_id=? AND o.user_id=? AND oi.id=? ORDER BY m.sort_order,m.id LIMIT 1`,[req.params.id,req.user.id,req.params.itemId]);
  if(!rows.length||!/^image\/(jpeg|png|webp|gif)$/.test(rows[0].mime_type))throw new AppError(404,'not_found','Photograph unavailable.');
  const file=await storage.readLocal(rows[0].storage_key);
  res.set('content-type',rows[0].mime_type);res.set('cache-control','private, no-store');res.send(file);
}));

router.get('/orders/:id', requireUser, asyncHandler(async (req, res) => {
  res.json(await orders.getForBuyer(req.user, req.params.id));
}));

router.get('/orders/:id/address/destination', requireUser, asyncHandler(async (req,res)=>{
  res.json(await orders.checkAddressDestination(req.user,req.params.id,req.query.country));
}));
router.put('/orders/:id/address', requireUser, asyncHandler(async (req, res) => {
  res.json(await orders.saveDeliveryAddress(req.user, req.params.id, req.body));
}));

router.post('/orders/:id/buy-again', requireUser, asyncHandler(async (req, res) => {
  res.json(await orders.buyAgain(req.user, req.params.id));
}));

router.get('/payments/:id', requireUser, asyncHandler(async (req, res) => {
  const payment = await payments.paymentView(req.user, req.params.id);
  if (payment.quote && payment.quote.pay_address) {
    const payload = payment.sandbox
      ? `petlov-sandbox:${payment.quote.pay_address}?amount=${payment.quote.crypto_amount}`
      : paymentUri(payment.quote);
    payment.quote.qrCode = await QRCode.toDataURL(payload);
  }
  res.json(payment);
}));

router.post('/payments/:id/evidence', requireUser, upload.single('file'), asyncHandler(async (req, res) => {
  res.status(201).json(await payments.submitEvidence(req.user, req.params.id, { txHash: req.body.txHash, note: req.body.note, file: req.file }));
}));

router.get('/payments/evidence/:submissionId', requireUser, asyncHandler(async (req, res) => {
  const file = await payments.readEvidence(req.user, req.params.submissionId, { admin: false });
  res.setHeader('Content-Type', file.mime);
  res.send(file.buffer);
}));

router.post('/orders/:id/disputes', requireUser, asyncHandler(async (req, res) => {
  res.status(201).json(await desk.openDispute(req.user, req.params.id, req.body));
}));

router.get('/orders/:id/disputes', requireUser, asyncHandler(async (req, res) => {
  res.json(await desk.disputesForOrder(req.user, req.params.id));
}));

router.post('/orders/:id/collection', requireUser, asyncHandler(async (req, res) => {
  res.status(201).json(await desk.scheduleCollection(req.user, req.params.id, req.body));
}));

router.get('/orders/:id/collection', requireUser, asyncHandler(async (req, res) => {
  res.json(await desk.collectionFor(req.user, req.params.id));
}));

router.post('/orders/:id/handover', requireUser, asyncHandler(async (req, res) => {
  res.json(await ops.confirmHandover(req.user, req.params.id, req.body?.careConfirmed));
}));

router.post('/services', requireUser, asyncHandler(async (req, res) => {
  res.status(201).json(await ops.createOffering(req.user, req.body));
}));

router.post('/services/:id/book', requireUser, asyncHandler(async (req, res) => {
  res.status(201).json(await ops.bookService(req.user, req.params.id, req.body.startsAt));
}));

router.post('/listings/:id/adoption-applications', requireUser, asyncHandler(async (req, res) => {
  res.status(201).json(await ops.applyForAdoption(req.user, req.params.id, req.body.questionnaire));
}));

router.get('/conversations/events', requireUser, require('../services/conversationEvents').subscribe);

router.get('/conversations', requireUser, asyncHandler(async (req, res) => {
  res.json(await ops.listConversations(req.user));
}));

router.post('/conversations', requireUser, asyncHandler(async (req, res) => {
  res.status(201).json(await ops.openConversation(req.user, req.body));
}));

router.get('/conversations/:id/messages', requireUser, asyncHandler(async (req, res) => {
  res.json(await ops.listMessages(req.user, req.params.id));
}));

router.post('/conversations/:id/messages', requireUser, upload.single('file'), asyncHandler(async (req, res) => {
  res.json(await require('../services/conversationService').sendMessage(req.user, req.params.id, req.body.body, req.file));
}));

router.get('/conversations/:id/attachments/:attachmentId',requireUser,asyncHandler(async(req,res)=>{
 const f=await require('../services/conversationService').getAttachment(req.user,req.params.id,req.params.attachmentId);
 const bytes=await storage.readStored(f.storage_key,f.storage_driver);
 const name=String(f.original_name||'attachment').replace(/"/g,'');
 const image=['image/jpeg','image/png','image/webp'].includes(f.mime_type);
 // Inline images so Safari/fetch preview gets a usable Content-Type (attachment disposition often breaks blob.type).
 res.set('Cache-Control','private, no-store');
 res.set('X-Content-Type-Options','nosniff');
 res.set('Content-Disposition', `${image?'inline':'attachment'}; filename="${name}"`);
 res.type(f.mime_type||'application/octet-stream').send(bytes);
}));

router.post('/assistant', requireUser, asyncHandler(async (req, res) => {
  res.json(await ops.askAssistant(req.user, req.body.question));
}));

const support=require('../services/supportService');
router.get('/support/tickets',requireUser,asyncHandler(async(req,res)=>res.json(await support.list(req.user))));
router.post('/support/tickets',requireUser,asyncHandler(async(req,res)=>res.status(201).json(await support.create(req.user,req.body))));
router.get('/support/tickets/:id',requireUser,asyncHandler(async(req,res)=>res.json(await support.detail(req.user,req.params.id))));
router.post('/support/tickets/:id/reply',requireUser,asyncHandler(async(req,res)=>res.json(await support.reply(req.user,req.params.id,req.body))));
router.post('/support/tickets/:id/close',requireUser,asyncHandler(async(req,res)=>res.json(await support.close(req.user,req.params.id))));

router.get('/admin/listings/:id/photo/:mediaId', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async(req,res)=>{
 const [photo]=await query("SELECT m.storage_key,m.mime_type FROM animal_listing_media m JOIN animal_listings l ON l.id=m.listing_id WHERE l.public_id=? AND m.id=? AND m.kind='photo'",[req.params.id,req.params.mediaId]);
 if(!photo||!['image/jpeg','image/png','image/webp'].includes(photo.mime_type))throw new AppError(404,'not_found','Photograph unavailable.');
 res.set('Cache-Control','private, no-store');res.set('X-Content-Type-Options','nosniff');res.type(photo.mime_type).send(await storage.readLocal(photo.storage_key));
}));
router.get('/admin/listings', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async (req, res) => {
  res.json(await listings.listForModeration(req.query.status));
}));

router.get('/admin/overview/dashboard',requireUser,requirePermission('admin.access'),asyncHandler(async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  res.json(await require('../services/adminDashboard').dashboard(req.user,req.query.days||'7'));
}));

router.get('/admin/overview', requireUser, requirePermission('admin.access'), asyncHandler(async (req, res) => {
  res.json(await ops.overview());
}));

router.get('/admin/ledger/balance', requireUser, requirePermission('finance.read'), asyncHandler(async (req, res) => {
  res.json(await trialBalance());
}));

router.post('/admin/verification/:id', requireUser, requirePermission('admin.users'), asyncHandler(async (req, res) => {
  await verificationDesk.review(req.user,req.params.id,req.body);
  res.json({ reviewed: true });
}));

router.patch('/admin/listings/:id', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async (req, res) => {
  res.json(await listings.updatePlatformListing(req.user, req.params.id, req.body));
}));

router.post('/admin/listings/:id/pause', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async (req, res) => {
  res.json(await listings.setPlatformAvailability(req.params.id, req.user, 'pause'));
}));

router.post('/admin/listings/:id/resume', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async (req, res) => {
  res.json(await listings.setPlatformAvailability(req.params.id, req.user, 'resume'));
}));

router.post('/admin/listings/:id/withdraw', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async (req, res) => {
  res.json(await listings.setPlatformAvailability(req.params.id, req.user, 'withdraw'));
}));

const adminOrderDesk = require('../services/adminOrderDesk');
const refundWorkflow=require('../services/refundWorkflow');
router.get('/orders/:id/refund',requireUser,asyncHandler(async(req,res)=>{res.set('Cache-Control','private, no-store');res.json(await refundWorkflow.get(req.user,req.params.id));}));
router.post('/orders/:id/refund',requireUser,asyncHandler(async(req,res)=>res.json(await refundWorkflow.mutate(req.user,req.params.id,req.body))));
router.get('/admin/orders/:id/refund',requireUser,requirePermission('finance.refund'),asyncHandler(async(req,res)=>{res.set('Cache-Control','private, no-store');res.json(await refundWorkflow.get(req.user,req.params.id,true));}));
router.post('/admin/orders/:id/refund',requireUser,requirePermission('finance.refund'),requireReauthUnless((req)=>refundWorkflow.skipsPasswordConfirmation(req.body&&req.body.action)),asyncHandler(async(req,res)=>res.json(await refundWorkflow.mutate(req.user,req.params.id,req.body,true))));
router.get('/admin/orders', requireUser, requirePermission('admin.access'), asyncHandler(async (req,res)=>{
  res.set('Cache-Control','private, no-store');
  res.json(await adminOrderDesk.list(req.query));
}));
router.get('/admin/orders/:id', requireUser, requirePermission('admin.access'), asyncHandler(async (req,res)=>{
  res.set('Cache-Control','private, no-store');
  res.json(await adminOrderDesk.detail(req.params.id));
}));
router.get('/admin/orders/:id/items/:itemId/photo', requireUser, requirePermission('admin.access'), asyncHandler(async(req,res)=>{
  const [photo]=await query(`SELECT m.storage_key,m.mime_type FROM orders o JOIN order_items oi ON oi.order_id=o.id JOIN animal_listing_media m ON m.listing_id=oi.listing_id AND m.kind='photo' WHERE o.public_id=? AND oi.id=? ORDER BY m.sort_order,m.id LIMIT 1`,[req.params.id,req.params.itemId]);
  if(!photo||!/^image\/(jpeg|png|webp|gif)$/.test(photo.mime_type))throw new AppError(404,'not_found','Photograph unavailable.');
  res.set('Cache-Control','private, no-store');res.set('X-Content-Type-Options','nosniff');res.type(photo.mime_type).send(await storage.readLocal(photo.storage_key));
}));

router.post('/admin/listings/:id/:action', requireUser, requirePermission('catalog.listing.moderate'), asyncHandler(async (req, res) => {
  const result = await listings.moderate(req.user, req.params.id, req.params.action, req.body.note);
  res.json(result.listing);
}));

router.post('/admin/users/:id/suspend', requireUser, requirePermission('admin.suspend'), requireReauth, asyncHandler(async (req, res) => {
  res.json(await ops.suspendUser(req.user, req.params.id));
}));

router.post('/admin/refunds', requireUser, requirePermission('finance.refund'), requireReauth, asyncHandler(async (req, res) => {
  res.status(201).json(await payments.createRefundRecord(req.user, req.body.intentId, BigInt(req.body.amountMinor), req.body.reason || 'Refund'));
}));

router.get('/admin/infrastructure', requireUser, requirePermission('admin.access'), asyncHandler(async (req, res) => {
  res.set('Cache-Control','private, no-store');
  res.json(await require('../services/serviceStatus').snapshot());
}));

router.post('/admin/care-requirements', requireUser, requirePermission('care.rules.manage'), asyncHandler(async (req, res) => {
  const species = await query('SELECT id FROM animal_species WHERE slug = ?', [req.body.speciesSlug]);
  if (!species.length) throw new AppError(400, 'invalid_species', 'Choose a species.');
  let categoryId = null;
  if (req.body.categorySlug) {
    const categories = await query('SELECT id FROM product_categories WHERE slug = ?', [req.body.categorySlug]);
    if (!categories.length) throw new AppError(400, 'invalid_category', 'Choose a product category.');
    categoryId = categories[0].id;
  }
  await query(
    `INSERT INTO care_requirements
      (species_id, code, title, tier, description, product_category_id, evidence_required, blocks_handover)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      species[0].id, req.body.code, req.body.title, req.body.tier, req.body.description,
      categoryId, req.body.evidenceRequired ? 1 : 0, req.body.blocksHandover ? 1 : 0,
    ],
  );
  res.status(201).json({ created: true });
}));

router.get('/admin/payments', requireUser, requirePermission('finance.read'), asyncHandler(async (req, res) => {
  res.set('Cache-Control','private, no-store');
  res.json(req.query.paged==='1'?await require('../services/adminPaymentDesk').list(req.query):await payments.listPayments());
}));

router.get('/admin/payments/:id',requireUser,requirePermission('finance.read'),asyncHandler(async(req,res)=>{
 res.set('Cache-Control','private, no-store');
 res.json(await require('../services/adminPaymentDesk').detail(req.params.id));
}));

// Merchant-configured shipping coverage; never infer a carrier rate.
router.get('/admin/tax-rules',requireUser,requirePermission('admin.access'),asyncHandler(async(req,res)=>res.json(await require('../services/jurisdictionTax').list())));
router.put('/admin/tax-rules',requireUser,requirePermission('admin.suspend'),asyncHandler(async(req,res)=>res.json(await require('../services/jurisdictionTax').save(req.user,req.body,req.ip))));
router.get('/admin/regional-checkout-fees',requireUser,requirePermission('admin.access'),asyncHandler(async(req,res)=>res.json(await require('../services/regionalCheckoutFee').list())));
router.put('/admin/regional-checkout-fees',requireUser,requirePermission('admin.suspend'),asyncHandler(async(req,res)=>res.json(await require('../services/regionalCheckoutFee').save(req.user,req.body,req.ip))));
router.get('/admin/parcel-pricing',requireUser,requirePermission('admin.access'),asyncHandler(async(req,res)=>{
 const [tariff]=await query('SELECT share_bps AS shareBps FROM parcel_tariff WHERE id=1');
 const [coverage]=await query('SELECT COUNT(*) AS destinations FROM country_postal_groups');
 const groups=await query('SELECT c.code,c.name,g.price_group AS priceGroup,g.max_pounds AS maxPounds FROM country_postal_groups g JOIN countries c ON c.code=g.country_code ORDER BY c.name');
 const rates=await query('SELECT service,price_group AS priceGroup,max_grams AS maxGrams,amount_minor AS amountMinor FROM postal_rates ORDER BY service,price_group,max_grams');
 res.set('Cache-Control','private, no-store');res.json({shareBps:tariff?.shareBps??null,destinations:Number(coverage.destinations),groups,rates});
}));
router.get('/admin/delivery-settings',requireUser,requirePermission('admin.access'),asyncHandler(async(req,res)=>res.json(await deliveryAdmin.settings())));
router.put('/admin/delivery-settings',requireUser,requirePermission('admin.suspend'),asyncHandler(async(req,res)=>res.json(await deliveryAdmin.saveSettings(req.user,req.body,req.ip))));
router.get('/admin/animal-delivery-routes',requireUser,requirePermission('admin.access'),asyncHandler(async(req,res)=>res.json(await deliveryAdmin.routes())));
router.post('/admin/animal-delivery-routes',requireUser,requirePermission('admin.suspend'),asyncHandler(async(req,res)=>res.json(await deliveryAdmin.saveRoute(req.user,req.body,req.ip))));
router.patch('/admin/animal-delivery-routes/:id',requireUser,requirePermission('admin.suspend'),asyncHandler(async(req,res)=>res.json(await deliveryAdmin.toggleRoute(req.user,req.params.id,req.body.active,req.ip))));
router.post('/orders/:id/animal-delivery',requireUser,asyncHandler(async(req,res)=>res.json(await deliveryAdmin.updateTracking(req.user,req.params.id,req.body))));
router.get('/admin/delivery-rates', requireUser, requirePermission('admin.access'), asyncHandler(async (req,res)=>{
  res.json(await query('SELECT c.code,c.name,s.id,s.amount_minor,s.currency_code,s.active FROM countries c LEFT JOIN shipping_rates s ON s.country_code=c.code AND s.category_id IS NULL ORDER BY c.name'));
}));
router.put('/admin/delivery-rates/:country', requireUser, requirePermission('admin.suspend'),  asyncHandler(async(req,res)=>{
  const country=String(req.params.country).toUpperCase(), amount=String(req.body.amountMinor??''), currency=String(req.body.currency||'USD').toUpperCase();
  if(!/^[A-Z]{2}$/.test(country)||!/^\d{1,9}$/.test(amount)||!/^[A-Z]{3}$/.test(currency)||typeof req.body.active!=='boolean')throw new AppError(400,'invalid_rate','Enter a valid delivery rate.');
  const {withTransaction,exec}=require('../config/db');
  await withTransaction(async c=>{
    if(!(await exec(c,'SELECT code FROM countries WHERE code=? FOR UPDATE',[country])).length)throw new AppError(400,'invalid_country','Choose a valid country.');
    const rows=await exec(c,'SELECT id FROM shipping_rates WHERE country_code=? AND currency_code=? AND category_id IS NULL FOR UPDATE',[country,currency]);
    if(rows.length)await exec(c,'UPDATE shipping_rates SET amount_minor=?,active=? WHERE country_code=? AND currency_code=? AND category_id IS NULL',[amount,req.body.active?1:0,country,currency]);
    else await exec(c,'INSERT INTO shipping_rates(country_code,category_id,amount_minor,currency_code,active) VALUES (?,NULL,?,?,?)',[country,amount,currency,req.body.active?1:0]);
  });
  res.json({country,amountMinor:amount,currency,active:req.body.active});
}));
router.get('/admin/wallets', requireUser, requirePermission('finance.read'), asyncHandler(async (req, res) => {
  res.json(await wallets.listWallets());
}));

router.post('/admin/wallets', requireUser, requirePermission('finance.read'), asyncHandler(async (req, res) => {
  res.status(201).json(await wallets.saveWallet(req.user, req.body, req.ip));
}));

router.post('/admin/wallets/:id/status', requireUser, requirePermission('finance.read'), asyncHandler(async (req, res) => {
  res.json(await wallets.setEnabled(req.user, req.params.id, Boolean(req.body.enabled), req.ip));
}));

router.get('/admin/payment-reviews', requireUser, requirePermission('finance.read'), asyncHandler(async (req, res) => {
  res.set('Cache-Control','private, no-store');
  res.json(await payments.listReviews(req.query));
}));

router.post('/admin/payment-reviews/:id', requireUser, requirePermission('finance.read'), requireReauth, asyncHandler(async (req, res) => {
  res.json(await monitor.reviewDecision(req.user, req.params.id, req.body, req.ip));
}));

router.get('/admin/payment-reviews/:id/evidence', requireUser, requirePermission('finance.read'), asyncHandler(async (req, res) => {
  const file = await payments.readEvidence(req.user, req.params.id, { admin: true });
  res.setHeader('Content-Type', file.mime);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', 'attachment');
  res.send(file.buffer);
}));

router.get('/admin/reconciliation', requireUser, requirePermission('finance.read'), asyncHandler(async (req, res) => {
  res.json(await payments.listReconciliation());
}));

router.post('/admin/reconciliation/:intentId/review', requireUser, requirePermission('finance.read'), asyncHandler(async (req, res) => {
  res.json(await payments.reviewReconciliation(req.params.intentId));
}));

router.get('/admin/settlements', requireUser, requirePermission('finance.read'), asyncHandler(async (req, res) => {
  res.json({ settlements: await desk.listSettlements(), balances: await desk.sellerBalances() });
}));

router.post('/admin/settlements', requireUser, requirePermission('finance.read'), asyncHandler(async (req, res) => {
  res.status(201).json(await desk.recordSettlement(req.body.orderId));
}));

router.get('/admin/support', requireUser, requirePermission('admin.access'), asyncHandler(async (req, res) => {
  res.set('Cache-Control','private, no-store');
  res.json(req.query.paged==='1'?await support.adminQueue(req.query):await support.list(req.user,true));
}));

router.get('/admin/support/:id',requireUser,requirePermission('admin.access'),asyncHandler(async(req,res)=>res.json(await support.detail(req.user,req.params.id,true))));
router.post('/admin/support/:id/reply', requireUser, requirePermission('admin.access'), asyncHandler(async (req, res) => {
  res.json(await support.reply(req.user, req.params.id, req.body,true));
}));

router.get('/admin/disputes', requireUser, requirePermission('admin.access'), asyncHandler(async (req, res) => {
  res.set('Cache-Control','private, no-store');
  res.json(await desk.adminDisputes(req.query));
}));

router.post('/admin/disputes/:id/resolve', requireUser, requirePermission('admin.access'), asyncHandler(async (req, res) => {
  res.json(await desk.resolveDispute(req.user, req.params.id, req.body));
}));

router.get('/admin/collections', requireUser, requirePermission('admin.access'), asyncHandler(async (req, res) => {
  res.set('Cache-Control','private, no-store');
  res.json(await desk.adminCollections(req.query));
}));

router.get('/admin/verification',requireUser,requirePermission('admin.users'),asyncHandler(async(req,res)=>res.json(await verificationDesk.list())));
router.get('/admin/verification/:id',requireUser,requirePermission('admin.users'),asyncHandler(async(req,res)=>res.json(await verificationDesk.detail(req.params.id))));
router.get('/admin/verification/:id/documents/:documentId',requireUser,requirePermission('admin.users'),asyncHandler(async(req,res)=>{
 const doc=await verificationDesk.document(req.params.id,req.params.documentId);
 res.set('Cache-Control','private, no-store');res.set('X-Content-Type-Options','nosniff');res.attachment(doc.original_name);res.type(doc.mime_type).send(doc.bytes);
}));
module.exports = router;
