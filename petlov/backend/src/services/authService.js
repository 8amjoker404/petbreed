const bcrypt = require('bcryptjs');
const { query, exec, withTransaction } = require('../config/db');
const { env } = require('../config/env');
const { AppError } = require('../utils/errors');
const { randomToken, sha256, uuid, encryptString, decryptString, randomDigits } = require('../utils/cryptoBox');
const { signAccess, signMfa } = require('../utils/tokens');
const { generateSecret, decodeBase32, verifyTotp } = require('../utils/totp');
const { sendMail } = require('./mailer');
const { audit, securityEvent } = require('./auditService');
const { notify } = require('./notificationService');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function assertPassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 200) {
    throw new AppError(400, 'weak_password', 'Use a password of at least 8 characters.');
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    throw new AppError(400, 'weak_password', 'Use a password that includes a letter and a number.');
  }
}

function presentUser(user, profile, permissions) {
  return {
    id: user.public_id,
    email: user.email,
    status: user.status,
    emailVerified: Boolean(user.email_verified_at),
    locale: user.locale,
    timezone: user.timezone,
    countryCode: user.country_code,
    measurementSystem: user.measurement_system,
    mfaEnabled: Boolean(user.mfa_enabled),
    displayName: profile ? profile.display_name : user.email,
    experienceLevel: profile ? profile.experience_level : 'new',
    phone: profile ? profile.phone : null,
    permissions,
  };
}

async function permissionsFor(userId) {
  const roles = await query(
    `SELECT r.is_super FROM roles r JOIN user_roles ur ON ur.role_id = r.id WHERE ur.user_id = ?`,
    [userId],
  );
  if (roles.some((role) => role.is_super)) return ['*'];
  const rows = await query(
    `SELECT DISTINCT p.code
     FROM permissions p
     JOIN role_permissions rp ON rp.permission_id = p.id
     JOIN user_roles ur ON ur.role_id = rp.role_id
     WHERE ur.user_id = ?
     UNION
     SELECT p.code
     FROM permissions p
     JOIN organization_member_permissions omp ON omp.permission_id = p.id
     JOIN organization_members om ON om.id = omp.member_id
     WHERE om.user_id = ? AND om.status = 'active'`,
    [userId, userId],
  );
  return rows.map((row) => row.code);
}

async function issueVerification(connection, userId, email, displayName) {
  const code = randomDigits(6);
  const codeHash = sha256(`${code}:${env.jwtAccessSecret}`);
  await exec(
    connection,
    `INSERT INTO email_verification_codes (user_id, code_hash, expires_at)
     VALUES (?, ?, DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL 15 MINUTE))`,
    [userId, codeHash],
  );
  const delivered = await sendMail({
    to: email,
    subject: 'Confirm your Loving Hearts Pet email',
    kind:'email_verification',code,
    text: `Hello ${displayName},\n\nEnter the confirmation code below to verify your email address. It expires in 15 minutes.\n\nIf you did not create an account, you can ignore this email.`,
  });
  if (!delivered.accepted) {
    throw new AppError(503, delivered.reason || 'smtp_failed', 'We could not send the confirmation email. Please try again in a moment.');
  }
}

async function register({ email, password, displayName, countryCode, locale, timezone }, context) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(normalized)) {
    throw new AppError(400, 'invalid_email', 'Enter a valid email address.');
  }
  assertPassword(password);
  const name = String(displayName || '').trim();
  if (name.length < 2 || name.length > 120) {
    throw new AppError(400, 'invalid_name', 'Enter the name you want on your account.');
  }
  const country = String(countryCode || '').toUpperCase();
  const countries = await query('SELECT code FROM countries WHERE code = ?', [country]);
  if (!countries.length) {
    throw new AppError(400, 'invalid_country', 'Choose a country from the list.');
  }
  const existing = await query('SELECT id FROM users WHERE email = ?', [normalized]);
  if (existing.length) {
    throw new AppError(409, 'email_in_use', 'An account with that email already exists.');
  }
  const passwordHash = await bcrypt.hash(password, env.isTest ? 4 : 12);
  const publicId = uuid();
  const userId = await withTransaction(async (connection) => {
    const created = await exec(
      connection,
      `INSERT INTO users (public_id, email, password_hash, status, locale, timezone, country_code)
       VALUES (?, ?, ?, 'pending', ?, ?, ?)`,
      [publicId, normalized, passwordHash, locale || 'en', timezone || 'UTC', country],
    );
    await exec(
      connection,
      `INSERT INTO user_profiles (user_id, display_name) VALUES (?, ?)`,
      [created.insertId, name],
    );
    await exec(
      connection,
      `INSERT INTO user_roles (user_id, role_id)
       SELECT ?, id FROM roles WHERE code = 'customer'`,
      [created.insertId],
    );
    await issueVerification(connection, created.insertId, normalized, name);
    await audit(connection, {
      actorUserId: created.insertId,
      action: 'account.registered',
      entityType: 'user',
      entityId: publicId,
      ip: context.ip,
    });
    return created.insertId;
  });
  return { id: publicId, email: normalized, status: 'pending', userId };
}

async function verifyEmail({ email, code }) {
  const normalized = String(email || '').trim().toLowerCase();
  const users = await query('SELECT id, public_id, status FROM users WHERE email = ?', [normalized]);
  if (!users.length) throw new AppError(400, 'invalid_code', 'That confirmation code is not valid.');
  const user = users[0];
  const codeHash = sha256(`${String(code || '').trim()}:${env.jwtAccessSecret}`);
  const rows = await query(
    `SELECT id FROM email_verification_codes
     WHERE user_id = ? AND code_hash = ? AND consumed_at IS NULL AND expires_at > CURRENT_TIMESTAMP(3)
     ORDER BY id DESC LIMIT 1`,
    [user.id, codeHash],
  );
  if (!rows.length) throw new AppError(400, 'invalid_code', 'That confirmation code is not valid.');
  await withTransaction(async (connection) => {
    await exec(connection, 'UPDATE email_verification_codes SET consumed_at = CURRENT_TIMESTAMP(3) WHERE id = ?', [rows[0].id]);
    await exec(
      connection,
      `UPDATE users SET status = 'active', email_verified_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
      [user.id],
    );
    await notify(connection,{userId:user.id,kind:'welcome',title:'Welcome to Loving Hearts Pet',body:'Your email is confirmed. You can now explore the marketplace, manage purchases and care for your animals from your account.',dedupeKey:'welcome:'+user.public_id});
  });
  return { id: user.public_id, status: 'active' };
}

async function resendVerification(email) {
  const normalized = String(email || '').trim().toLowerCase();
  const users = await query(
    `SELECT u.id, u.email, u.email_verified_at, p.display_name
     FROM users u JOIN user_profiles p ON p.user_id = u.id WHERE u.email = ?`,
    [normalized],
  );
  if (!users.length || users[0].email_verified_at) return { accepted: true };
  await withTransaction(async (connection) => {
    await issueVerification(connection, users[0].id, users[0].email, users[0].display_name);
  });
  return { accepted: true };
}

async function createSession(connection, user, context, mfaVerified) {
  const refresh = randomToken(32);
  const session = await exec(
    connection,
    `INSERT INTO sessions
      (public_id, user_id, refresh_token_hash, family_id, user_agent, ip_address, expires_at, mfa_verified, portal)
     VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL ? SECOND), ?, ?)`,
    [
      uuid(),
      user.id,
      sha256(refresh),
      uuid(),
      (context.userAgent || '').slice(0, 255),
      context.ip || null,
      env.refreshTtl,
      mfaVerified ? 1 : 0,
      context.portal || 'customer',
    ],
  );
  const accessToken = signAccess({ sub: String(user.id), sid: String(session.insertId), purpose: 'access' });
  return { refreshToken: refresh, accessToken, sessionId: session.insertId };
}

async function login({ email, password, totpCode }, context) {
  const normalized = String(email || '').trim().toLowerCase();
  const users = await query('SELECT * FROM users WHERE email = ?', [normalized]);
  const generic = new AppError(401, 'invalid_credentials', 'The email or password is incorrect.');
  if (!users.length) throw generic;
  const user = users[0];
  const match = await bcrypt.compare(String(password || ''), user.password_hash);
  if (!match) {
    await securityEvent(null, { userId: user.id, kind: 'login_failed', ip: context.ip });
    throw generic;
  }
  if (user.status === 'suspended' || user.status === 'closed') {
    throw new AppError(403, 'account_unavailable', 'This account cannot sign in. Contact Loving Hearts Pet support if you need help.');
  }
  if (!user.email_verified_at) {
    const profiles = await query('SELECT display_name FROM user_profiles WHERE user_id = ?', [user.id]);
    let codeSent = false;
    try {
      await withTransaction(async (connection) => {
        await issueVerification(connection, user.id, user.email, profiles[0]?.display_name || 'there');
      });
      codeSent = true;
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
    }
    throw new AppError(
      403,
      'email_unverified',
      codeSent
        ? 'Confirm your email to continue. We just sent a new code.'
        : 'Confirm your email to continue. We could not send a code just now — use Resend on the next screen.',
      { email: normalized, codeSent },
    );
  }
  const granted = await permissionsFor(user.id);
  if(context.portal==='admin'&&!granted.includes('*')&&!granted.includes('admin.access'))throw new AppError(403,'forbidden','This account does not have administrator access.');
  if (user.mfa_enabled) {
    if (!totpCode) {
      return { mfaRequired: true, mfaToken: signMfa(String(user.id),context.portal||'customer') };
    }
    const secrets = await query('SELECT secret_cipher FROM mfa_credentials WHERE user_id = ? AND confirmed_at IS NOT NULL', [user.id]);
    const secret = decryptString(secrets[0].secret_cipher);
    if (!verifyTotp(decodeBase32(secret), totpCode)) {
      throw new AppError(401, 'invalid_mfa', 'That authentication code is not valid.');
    }
  }
  const profileRows = await query('SELECT * FROM user_profiles WHERE user_id = ?', [user.id]);
  const session = await withTransaction(async (connection) => {
    const created = await createSession(connection, user, context, Boolean(user.mfa_enabled));
    await securityEvent(connection, { userId: user.id, kind: 'login_succeeded', ip: context.ip });
    return created;
  });
  const permissions = await permissionsFor(user.id);
  return {
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    user: presentUser(user, profileRows[0], permissions),
  };
}

async function completeMfa({ mfaToken, totpCode }, context) {
  const { verifyAccess } = require('../utils/tokens');
  const payload = verifyAccess(mfaToken);
  if (payload.purpose !== 'mfa' || (payload.portal||'customer') !== (context.portal||'customer')) throw new AppError(401, 'invalid_token', 'Sign in again to continue.');
  const users = await query('SELECT * FROM users WHERE id = ?', [payload.sub]);
  if (!users.length || users[0].status!=='active' || !users[0].email_verified_at) throw new AppError(401, 'invalid_token', 'Sign in again to continue.');
  const granted=await permissionsFor(users[0].id);if(context.portal==='admin'&&!granted.includes('*')&&!granted.includes('admin.access'))throw new AppError(403,'forbidden','Administrator access required.');
  const secrets = await query('SELECT secret_cipher FROM mfa_credentials WHERE user_id = ?', [users[0].id]);
  const secret = decryptString(secrets[0].secret_cipher);
  if (!verifyTotp(decodeBase32(secret), totpCode)) {
    throw new AppError(401, 'invalid_mfa', 'That authentication code is not valid.');
  }
  const profileRows = await query('SELECT * FROM user_profiles WHERE user_id = ?', [users[0].id]);
  const session = await withTransaction((connection) => createSession(connection, users[0], context, true));
  return {
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    user: presentUser(users[0], profileRows[0], await permissionsFor(users[0].id)),
  };
}

async function refresh(refreshToken, context) {
  if (!refreshToken) throw new AppError(401, 'unauthenticated', 'Sign in to continue.');
  const hash = sha256(refreshToken);
  return withTransaction(async (connection) => {
    const rows = await exec(connection, 'SELECT * FROM sessions WHERE refresh_token_hash = ? FOR UPDATE', [hash]);
    if (!rows.length) throw new AppError(401, 'unauthenticated', 'Sign in to continue.');
    const session = rows[0];
    if(session.portal!==(context.portal||'customer'))throw new AppError(401,'wrong_portal','Sign in to this portal.');
    if (session.revoked_at) {
      await exec(
        connection,
        `UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP(3), revoke_reason = 'reuse'
         WHERE family_id = ? AND revoked_at IS NULL`,
        [session.family_id],
      );
      await securityEvent(connection, { userId: session.user_id, kind: 'refresh_reuse', ip: context.ip });
      throw new AppError(401, 'session_revoked', 'Sign in again to continue.');
    }
    if (new Date(session.expires_at) < new Date()) {
      throw new AppError(401, 'session_expired', 'Sign in again to continue.');
    }
    const users = await exec(connection, 'SELECT * FROM users WHERE id = ?', [session.user_id]);
    if(!users.length||users[0].status!=='active')throw new AppError(401,'unauthenticated','Sign in again.');
    const granted=await permissionsFor(session.user_id);if(session.portal==='admin'&&!granted.includes('*')&&!granted.includes('admin.access'))throw new AppError(403,'forbidden','Administrator access required.');
    const next = randomToken(32);
    const created = await exec(
      connection,
      `INSERT INTO sessions
        (public_id, user_id, refresh_token_hash, family_id, user_agent, ip_address, expires_at, mfa_verified, reauth_until, portal)
       VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL ? SECOND), ?, ?, ?)`,
      [
        uuid(),
        session.user_id,
        sha256(next),
        session.family_id,
        (context.userAgent || '').slice(0, 255),
        context.ip || null,
        env.refreshTtl,
        session.mfa_verified,
        session.reauth_until,
        session.portal,
      ],
    );
    await exec(
      connection,
      `UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP(3), revoke_reason = 'rotated' WHERE id = ?`,
      [session.id],
    );
    const profileRows = await exec(connection, 'SELECT * FROM user_profiles WHERE user_id = ?', [session.user_id]);
    const permissions = await permissionsFor(session.user_id);
    return {
      accessToken: signAccess({ sub: String(users[0].id), sid: String(created.insertId), purpose: 'access' }),
      refreshToken: next,
      user: presentUser(users[0], profileRows[0], permissions),
    };
  });
}

async function logout(sessionId) {
  await query(
    `UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP(3), revoke_reason = 'logout' WHERE id = ? AND revoked_at IS NULL`,
    [sessionId],
  );
}

async function logoutAll(userId) {
  await query(
    `UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP(3), revoke_reason = 'logout_all'
     WHERE user_id = ? AND revoked_at IS NULL`,
    [userId],
  );
}

async function forgotPassword(email) {
  const normalized = String(email || '').trim().toLowerCase();
  const users = await query('SELECT id, email FROM users WHERE email = ?', [normalized]);
  if (!users.length) return { accepted: true };
  const token = randomToken(32);
  await query(
    `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
     VALUES (?, ?, DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL 30 MINUTE))`,
    [users[0].id, sha256(token)],
  );
  await sendMail({
    to: users[0].email,
    subject: 'Reset your Loving Hearts Pet password',
    kind:'password_reset',resetPath:'/reset-password?token='+encodeURIComponent(token),
    text: `Use this link to choose a new password. It expires in 30 minutes.\n\n${env.appUrl}/reset-password?token=${token}\n\nIf you did not ask for this, you can ignore the email.`,
  });
  return { accepted: true };
}

async function resetPassword({ token, password }) {
  assertPassword(password);
  const rows = await query(
    `SELECT id, user_id FROM password_reset_tokens
     WHERE token_hash = ? AND consumed_at IS NULL AND expires_at > CURRENT_TIMESTAMP(3)`,
    [sha256(token || '')],
  );
  if (!rows.length) throw new AppError(400, 'invalid_token', 'That reset link is no longer valid.');
  const passwordHash = await bcrypt.hash(password, env.isTest ? 4 : 12);
  await withTransaction(async (connection) => {
    await exec(connection, 'UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, rows[0].user_id]);
    await exec(connection, 'UPDATE password_reset_tokens SET consumed_at = CURRENT_TIMESTAMP(3) WHERE id = ?', [rows[0].id]);
    await exec(
      connection,
      `UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP(3), revoke_reason = 'password_reset'
       WHERE user_id = ? AND revoked_at IS NULL`,
      [rows[0].user_id],
    );
    await notify(connection, {
      userId: rows[0].user_id,
      kind: 'security_alert',
      title: 'Your password was changed',
      body: 'Your Loving Hearts Pet password was just changed. If this was not you, contact support.',
      dedupeKey: `password-reset:${rows[0].id}`,
    });
  });
  return { reset: true };
}

async function reauthenticate(userId, sessionId, password) {
  const users = await query('SELECT password_hash FROM users WHERE id = ?', [userId]);
  const match = await bcrypt.compare(String(password || ''), users[0].password_hash);
  if (!match) throw new AppError(401, 'invalid_credentials', 'The password is incorrect.');
  await query(
    `UPDATE sessions SET reauth_until = DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL 10 MINUTE) WHERE id = ?`,
    [sessionId],
  );
  return { reauthenticated: true };
}

async function setupMfa(userId, email) {
  const secret = generateSecret();
  await query(
    `INSERT INTO mfa_credentials (user_id, secret_cipher, confirmed_at)
     VALUES (?, ?, NULL)
     ON DUPLICATE KEY UPDATE secret_cipher = VALUES(secret_cipher), confirmed_at = NULL`,
    [userId, encryptString(secret)],
  );
  const uri = `otpauth://totp/Loving%20Hearts%20Pet:${encodeURIComponent(email)}?secret=${secret}&issuer=Loving%20Hearts%20Pet`;
  return { secret, uri };
}

async function enableMfa(userId, code) {
  const rows = await query('SELECT secret_cipher FROM mfa_credentials WHERE user_id = ?', [userId]);
  if (!rows.length) throw new AppError(400, 'mfa_not_started', 'Start authenticator setup first.');
  const secret = decryptString(rows[0].secret_cipher);
  if (!verifyTotp(decodeBase32(secret), code)) {
    throw new AppError(400, 'invalid_mfa', 'That authentication code is not valid.');
  }
  await query('UPDATE mfa_credentials SET confirmed_at = CURRENT_TIMESTAMP(3) WHERE user_id = ?', [userId]);
  await query('UPDATE users SET mfa_enabled = 1 WHERE id = ?', [userId]);
  await notify(null,{userId,kind:'security_alert',title:'Two-factor authentication enabled',body:'Two-factor authentication is now enabled on your Loving Hearts Pet account. If you did not make this change, contact support.'});
  return { enabled: true };
}

async function disableMfa(userId, code) {
  const rows = await query('SELECT secret_cipher FROM mfa_credentials WHERE user_id = ? AND confirmed_at IS NOT NULL', [userId]);
  if (!rows.length) return { enabled: false };
  const secret = decryptString(rows[0].secret_cipher);
  if (!verifyTotp(decodeBase32(secret), code)) {
    throw new AppError(400, 'invalid_mfa', 'That authentication code is not valid.');
  }
  await query('UPDATE users SET mfa_enabled = 0 WHERE id = ?', [userId]);
  await query('DELETE FROM mfa_credentials WHERE user_id = ?', [userId]);
  await notify(null,{userId,kind:'security_alert',title:'Two-factor authentication disabled',body:'Two-factor authentication has been disabled. If you did not make this change, contact support immediately.'});
  return { enabled: false };
}

async function listSessions(userId) {
  return query(
    `SELECT public_id, user_agent, ip_address, created_at, expires_at, revoked_at
     FROM sessions WHERE user_id = ? ORDER BY id DESC LIMIT 20`,
    [userId],
  );
}

async function revokeSession(userId, publicId) {
  await query(
    `UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP(3), revoke_reason = 'user'
     WHERE user_id = ? AND public_id = ? AND revoked_at IS NULL`,
    [userId, publicId],
  );
}

async function currentUser(userId) {
  const users = await query('SELECT * FROM users WHERE id = ?', [userId]);
  const profiles = await query('SELECT * FROM user_profiles WHERE user_id = ?', [userId]);
  return presentUser(users[0], profiles[0], await permissionsFor(userId));
}

module.exports = {
  register,
  verifyEmail,
  resendVerification,
  login,
  completeMfa,
  refresh,
  logout,
  logoutAll,
  forgotPassword,
  resetPassword,
  reauthenticate,
  setupMfa,
  enableMfa,
  disableMfa,
  listSessions,
  revokeSession,
  currentUser,
  permissionsFor,
  presentUser,
};
