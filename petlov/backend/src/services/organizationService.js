const { query, exec, withTransaction } = require('../config/db');
const { AppError } = require('../utils/errors');
const { uuid } = require('../utils/cryptoBox');
const { slugify } = require('../utils/text');
const { audit } = require('./auditService');

const KINDS = ['breeder', 'seller', 'merchant', 'veterinary', 'grooming', 'training', 'boarding', 'transport', 'shelter', 'mixed'];
const CAPABILITIES = ['animal_sales', 'product_sales', 'veterinary', 'grooming', 'training', 'boarding', 'daycare', 'sitting', 'walking', 'transport', 'nutrition', 'shelter'];
const ROLE_FOR_KIND = {
  breeder: 'breeder',
  seller: 'seller',
  merchant: 'merchant',
  veterinary: 'veterinarian',
  grooming: 'groomer',
  training: 'trainer',
  boarding: 'boarding_provider',
  transport: 'transporter',
  shelter: 'shelter',
  mixed: 'seller',
};

async function createOrganization(user, input, context) {
  const name = String(input.name || '').trim();
  if (name.length < 2) throw new AppError(400, 'invalid_name', 'Enter the business name.');
  if (!KINDS.includes(input.kind)) throw new AppError(400, 'invalid_kind', 'Choose a business type.');
  const country = String(input.countryCode || user.country_code || '').toUpperCase();
  const countries = await query('SELECT code FROM countries WHERE code = ?', [country]);
  if (!countries.length) throw new AppError(400, 'invalid_country', 'Choose a country from the list.');
  const capabilities = Array.isArray(input.capabilities) ? input.capabilities.filter((code) => CAPABILITIES.includes(code)) : [];
  if (!capabilities.length) throw new AppError(400, 'capability_required', 'Choose at least one service this business will offer.');
  const base = slugify(name);
  const slug = `${base}-${uuid().slice(0, 8)}`;
  const publicId = uuid();
  await withTransaction(async (connection) => {
    const created = await exec(
      connection,
      `INSERT INTO organizations
        (public_id, owner_user_id, name, slug, kind, country_code, city, description)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [publicId, user.id, name, slug, input.kind, country, input.city || null, input.description || null],
    );
    const member = await exec(
      connection,
      `INSERT INTO organization_members (organization_id, user_id, member_role) VALUES (?, ?, 'owner')`,
      [created.insertId, user.id],
    );
    for (const capability of capabilities) {
      await exec(
        connection,
        `INSERT INTO organization_capabilities (organization_id, capability_code) VALUES (?, ?)`,
        [created.insertId, capability],
      );
    }
    const roleCode = ROLE_FOR_KIND[input.kind];
    await exec(
      connection,
      `INSERT IGNORE INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE code = ?`,
      [user.id, roleCode],
    );
    await audit(connection, {
      actorUserId: user.id,
      action: 'organization.created',
      entityType: 'organization',
      entityId: publicId,
      ip: context.ip,
    });
    return member.insertId;
  });
  return getMine(user.id).then((rows) => rows.find((row) => row.id === publicId));
}

async function getMine(userId) {
  const rows = await query(
    `SELECT o.public_id AS id, o.name, o.slug, o.kind, o.status, o.verification_status,
            o.country_code, o.city, o.description, o.created_at, o.updated_at, om.member_role,
            (SELECT COUNT(*) FROM animal_listings l WHERE l.organization_id=o.id) AS listing_count,
            (SELECT COUNT(*) FROM animal_listings l WHERE l.organization_id=o.id AND l.status='published') AS published_count,
            (SELECT COUNT(*) FROM seller_orders so WHERE so.organization_id=o.id) AS sales_count,
            (SELECT COUNT(*) FROM verification_requests v WHERE v.organization_id=o.id) AS verification_count
     FROM organizations o
     JOIN organization_members om ON om.organization_id = o.id
     WHERE om.user_id = ? AND om.status = 'active'
     ORDER BY o.id DESC`,
    [userId],
  );
  for (const row of rows) {
    const caps = await query(
      `SELECT oc.capability_code, oc.status FROM organization_capabilities oc
       JOIN organizations o ON o.id = oc.organization_id WHERE o.public_id = ?`,
      [row.id],
    );
    row.capabilities = caps;
    for(const key of ['listing_count','published_count','sales_count','verification_count']) row[key]=Number(row[key]);
  }
  return rows;
}

async function requireMember(userId, organizationPublicId) {
  const rows = await query(
    `SELECT o.*, om.member_role, om.id AS member_id
     FROM organizations o
     JOIN organization_members om ON om.organization_id = o.id
     WHERE o.public_id = ? AND om.user_id = ? AND om.status = 'active'`,
    [organizationPublicId, userId],
  );
  if (!rows.length) throw new AppError(403, 'forbidden', 'You do not have access to that business.');
  return rows[0];
}

async function updateProfile(user, publicId, input, context={}) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(k=>!['name','city','description'].includes(k)))
    throw new AppError(400,'invalid_profile','Only editable seller profile fields may be changed.');
  await withTransaction(async connection=>{
    const [org]=await exec(connection,`SELECT o.*,m.member_role FROM organizations o
      JOIN organization_members m ON m.organization_id=o.id
      WHERE o.public_id=? AND m.user_id=? AND m.status='active' FOR UPDATE`,[publicId,user.id]);
    if(!org || !['owner','manager'].includes(org.member_role))throw new AppError(403,'forbidden','You do not have permission to edit this profile.');
    if(['suspended','closed'].includes(org.status))throw new AppError(409,'profile_locked','Contact support to update this profile.');
    const fields={name:org.name,city:org.city,description:org.description};
    for(const [key,max,min] of [['name',160,2],['city',120,1],['description',2000,0]]){
      if(!Object.hasOwn(input,key))continue;
      if(typeof input[key]!=='string'||input[key].trim().length>max||input[key].trim().length<min)
        throw new AppError(400,'invalid_profile','Enter valid profile information.');
      fields[key]=input[key].trim()||null;
    }
    const changed=Object.keys(fields).filter(k=>fields[k]!==org[k]);
    if(!changed.length)return;
    if(changed.some(k=>k!=='description')){
      const [counts]=await exec(connection,`SELECT
        (SELECT COUNT(*) FROM verification_requests WHERE organization_id=?) AS reviews,
        (SELECT COUNT(*) FROM animal_listings WHERE organization_id=?) AS listings,
        (SELECT COUNT(*) FROM seller_orders WHERE organization_id=?) AS sales`,[org.id,org.id,org.id]);
      if(org.verification_status!=='unverified'||Number(counts.reviews)||Number(counts.listings)||Number(counts.sales))
        throw new AppError(409,'verified_details_locked','Contact support to change your registered seller name or location.');
    }
    await exec(connection,'UPDATE organizations SET name=?,city=?,description=? WHERE id=?',[fields.name,fields.city,fields.description,org.id]);
    await audit(connection,{actorUserId:user.id,action:'organization.profile_updated',entityType:'organization',entityId:publicId,metadata:{fields:changed},ip:context.ip});
  });
  return (await getMine(user.id)).find(o=>o.id===publicId);
}

async function submitVerification(user, organizationPublicId, input) {
  const org = await requireMember(user.id, organizationPublicId);
  if (!['owner', 'manager'].includes(org.member_role)) {
    throw new AppError(403, 'forbidden', 'Only an owner or manager can submit verification.');
  }
  const kind = String(input.kind || '');
  const allowed = ['identity', 'business', 'address', 'license', 'facility', 'veterinary'];
  if (!allowed.includes(kind)) throw new AppError(400, 'invalid_kind', 'Choose a verification type.');
  const created = await query(
    `INSERT INTO verification_requests (organization_id, requested_by, kind, notes)
     VALUES (?, ?, ?, ?)`,
    [org.id, user.id, kind, String(input.notes || '').slice(0, 2000)],
  );
  await query(`UPDATE organizations SET verification_status = 'pending' WHERE id = ? AND verification_status = 'unverified'`, [org.id]);
  return { id: created.insertId, status: 'pending' };
}

async function reviewVerification(reviewer, requestId, decision, note) {
  if (!['approved', 'rejected'].includes(decision)) {
    throw new AppError(400, 'invalid_decision', 'Choose approve or reject.');
  }
  await withTransaction(async (connection) => {
    const rows = await exec(connection, 'SELECT * FROM verification_requests WHERE id = ? FOR UPDATE', [requestId]);
    if (!rows.length) throw new AppError(404, 'not_found', 'That verification request could not be found.');
    await exec(
      connection,
      `UPDATE verification_requests
       SET status = ?, reviewer_id = ?, reviewed_at = CURRENT_TIMESTAMP(3), notes = CONCAT(IFNULL(notes, ''), '\n', ?)
       WHERE id = ?`,
      [decision, reviewer.id, note || '', requestId],
    );
    if (decision === 'approved') {
      const required = await exec(
        connection,
        `SELECT kind FROM verification_requests
         WHERE organization_id = ? AND status = 'approved' AND kind IN ('identity', 'business', 'address')`,
        [rows[0].organization_id],
      );
      const kinds = new Set(required.map((row) => row.kind));
      if (kinds.has('identity') && kinds.has('business') && kinds.has('address')) {
        await exec(
          connection,
          `UPDATE organizations SET verification_status = 'approved', status = 'active' WHERE id = ?`,
          [rows[0].organization_id],
        );
        await exec(
          connection,
          `UPDATE organization_capabilities SET status = 'approved'
           WHERE organization_id = ? AND status = 'requested'`,
          [rows[0].organization_id],
        );
      }
    }
    await audit(connection, {
      actorUserId: reviewer.id,
      action: `verification.${decision}`,
      entityType: 'verification_request',
      entityId: requestId,
    });
  });
}

async function publicDirectory(capability) {
  const params = [];
  let capabilitySql = '';
  if (capability) {
    capabilitySql = `AND EXISTS (
      SELECT 1 FROM organization_capabilities c
      WHERE c.organization_id = o.id AND c.capability_code = ? AND c.status = 'approved')`;
    params.push(capability);
  }
  return query(
    `SELECT o.public_id AS id, o.name, o.kind, o.country_code, o.city, o.description, o.verification_status
     FROM organizations o
     WHERE o.status = 'active' AND o.verification_status = 'approved' ${capabilitySql}
     ORDER BY o.name LIMIT 100`,
    params,
  );
}

module.exports = {
  createOrganization,
  updateProfile,
  getMine,
  requireMember,
  submitVerification,
  reviewVerification,
  publicDirectory,
  CAPABILITIES,
};
