const { query } = require('../config/db');
const { AppError } = require('../utils/errors');
const { verifyAccess } = require('../utils/tokens');
const { permissionsFor } = require('../services/authService');

async function attachUser(req, res, next) {
  // Credential exchange and refresh authenticate using their own credentials,
  // not a previously issued access token that may be expired or from another portal.
  if (req.method === 'POST' && ['/api/v1/auth/login','/api/v1/auth/mfa','/api/v1/auth/refresh'].includes(req.path)) return next();
  const header = req.get('authorization') || '';
  if (!header.startsWith('Bearer ')) {
    next();
    return;
  }
  try {
    const payload = verifyAccess(header.slice(7));
    if (payload.purpose !== 'access') {
      next(new AppError(401, 'invalid_token', 'Sign in again to continue.'));
      return;
    }
    const users = await query('SELECT * FROM users WHERE id = ?', [payload.sub]);
    const sessions = await query('SELECT * FROM sessions WHERE id = ?', [payload.sid]);
    if (!users.length || !sessions.length || sessions[0].revoked_at || String(sessions[0].user_id)!==String(users[0].id) || new Date(sessions[0].expires_at)<new Date() || users[0].status !== 'active') {
      next(new AppError(401, 'unauthenticated', 'Sign in to continue.'));
      return;
    }
    const portal=req.get('x-petlov-portal')==='admin'?'admin':'customer';
    if(sessions[0].portal!==portal)return next(new AppError(401,'wrong_portal','Sign in to this portal.'));
    req.user = users[0];
    req.session = sessions[0];
    req.user.permissions = await permissionsFor(users[0].id);
    next();
  } catch (error) {
    next(error);
  }
}

function requireUser(req, res, next) {
  if (!req.user) {
    next(new AppError(401, 'unauthenticated', 'Sign in to continue.'));
    return;
  }
  next();
}

function requirePermission(...codes) {
  return function check(req, res, next) {
    if (!req.user) {
      next(new AppError(401, 'unauthenticated', 'Sign in to continue.'));
      return;
    }
    const granted = req.user.permissions || [];
    if (granted.includes('*') || codes.every((code) => granted.includes(code))) {
      next();
      return;
    }
    next(new AppError(403, 'forbidden', 'You do not have permission to do that.'));
  };
}

function requireReauth(req, res, next) {
  if (!req.session || !req.session.reauth_until || new Date(req.session.reauth_until) < new Date()) {
    next(new AppError(401, 'reauthentication_required', 'Confirm your password before this action.'));
    return;
  }
  next();
}

function requireReauthUnless(skip) {
  return function check(req, res, next) {
    if (skip(req)) {
      next();
      return;
    }
    requireReauth(req, res, next);
  };
}

module.exports = { attachUser, requireUser, requirePermission, requireReauth, requireReauthUnless };
