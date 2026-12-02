
const { getAuth } = require('@clerk/express');
const adminAuthService = require('../services/adminAuthService');
const { logSecurityEvent } = require('../utils/securityLogger');

const ADMIN_ROLES = new Set([
  'admin',
  'super_admin'
]);

function validUserId(value) {
  return (
    typeof value === 'string' &&
    value.length <= 255 &&
    /^user_[A-Za-z0-9]+$/.test(value)
  );
}

function validSessionId(value) {
  return (
    typeof value === 'string' &&
    value.length <= 255 &&
    /^sess_[A-Za-z0-9]+$/.test(value)
  );
}

function safeRequestId(req) {
  const value = req.id;

  return (
    typeof value === 'string' &&
    /^[A-Za-z0-9_-]{1,100}$/.test(value)
  ) ? value : null;
}

function securityEvent(req, eventType, clerkUserId, reason) {
  const event = {
    clerkUserId: validUserId(clerkUserId)
      ? clerkUserId
      : null,

    eventType,
    severity: 'warning',

    requestId: safeRequestId(req),

    ipAddress: req.ip ||
      req.socket?.remoteAddress ||
      null,

    userAgent: String(
      req.headers?.['user-agent'] || ''
    ).slice(0, 500),

    metadata: {
      path: String(
        req.originalUrl || req.path || '/'
      ).split('?')[0].slice(0, 250),

      method: String(
        req.method || ''
      ).slice(0, 12),

      reason
    }
  };

  Promise.resolve()
    .then(() => logSecurityEvent(event))
    .then(result => {
      if (result == null) {
        console.error(
          '[Security] Security event persistence failed.',
          eventType
        );
      }
    })
    .catch(() => {
      console.error(
        '[Security] Security event logging unavailable.',
        eventType
      );
    });
}

function respond(res, status, code, message) {
  return res.status(status).json({
    success: false,
    code,
    message
  });
}

function unauthorized(res) {
  return respond(
    res,
    401,
    'AUTHENTICATION_REQUIRED',
    'Authentication required. Please sign in.'
  );
}

async function requireAuth(req, res, next) {
  let auth;

  try {
    auth = getAuth(req, {
      acceptsToken: 'session_token',
      treatPendingAsSignedOut: true
    });
  } catch {
    securityEvent(
      req,
      'INVALID_ADMIN_SESSION',
      null,
      'SESSION_VERIFICATION_FAILED'
    );

    return unauthorized(res);
  }

  if (
    auth?.isAuthenticated !== true ||
    !validUserId(auth.userId) ||
    !validSessionId(auth.sessionId)
  ) {
    securityEvent(
      req,
      'ADMIN_AUTHENTICATION_REQUIRED',
      null,
      'MISSING_OR_INVALID_SESSION'
    );

    return unauthorized(res);
  }

  const clerkUserId = auth.userId;

  let result;

  try {
    result = await adminAuthService.authorizeAdminUser(
      clerkUserId
    );
  } catch {
    console.error(
      '[Admin Auth] Administrator authorization unavailable.'
    );

    securityEvent(
      req,
      'ADMIN_AUTHORIZATION_UNAVAILABLE',
      clerkUserId,
      'AUTHORIZATION_DEPENDENCY_FAILURE'
    );

    return respond(
      res,
      503,
      'AUTHORIZATION_UNAVAILABLE',
      'Administrator authorization is temporarily unavailable. Please retry.'
    );
  }

  if (
    !result?.authorized ||
    !result.admin ||
    result.admin.clerkUserId !== clerkUserId ||
    !ADMIN_ROLES.has(result.admin.role)
  ) {
    securityEvent(
      req,
      'UNAUTHORIZED_ADMIN_LOGIN_ATTEMPT',
      clerkUserId,
      'ADMIN_ACCESS_DENIED'
    );

    return respond(
      res,
      403,
      'ADMIN_ACCESS_DENIED',
      'Access denied. Active administrator privileges required.'
    );
  }

  req.admin = result.admin;

  return next();
}

function requireAdmin(req, res, next) {
  if (!req.admin) {
    return unauthorized(res);
  }

  if (!ADMIN_ROLES.has(req.admin.role)) {
    securityEvent(
      req,
      'UNAUTHORIZED_ADMIN_ROLE_ATTEMPT',
      req.admin.clerkUserId,
      'ADMIN_ROLE_REQUIRED'
    );

    return respond(
      res,
      403,
      'ADMIN_ROLE_REQUIRED',
      'Administrator privileges required.'
    );
  }

  return next();
}

function requireSuperAdmin(req, res, next) {
  if (!req.admin) {
    return unauthorized(res);
  }

  if (req.admin.role !== 'super_admin') {
    securityEvent(
      req,
      'UNAUTHORIZED_SUPER_ADMIN_ACCESS_ATTEMPT',
      req.admin.clerkUserId,
      'SUPER_ADMIN_ROLE_REQUIRED'
    );

    return respond(
      res,
      403,
      'SUPER_ADMIN_ROLE_REQUIRED',
      'Super administrator privileges required.'
    );
  }

  return next();
}

module.exports = {
  requireAuth,
  requireAdmin,
  requireSuperAdmin
};
