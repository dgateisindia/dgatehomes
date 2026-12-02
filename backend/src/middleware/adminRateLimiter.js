'use strict';

const { createHash } = require('node:crypto');
const rateLimitModule = require('express-rate-limit');

const rateLimit =
  rateLimitModule.rateLimit ||
  rateLimitModule;

function getAdminIdentity(req) {
  const admin = req.admin;

  if (
    !admin ||
    !['admin', 'super_admin'].includes(admin.role)
  ) {
    return null;
  }

  const camel = admin.clerkUserId;
  const snake = admin.clerk_user_id;

  if (
    camel !== undefined &&
    snake !== undefined &&
    camel !== snake
  ) {
    return null;
  }

  const identity = camel ?? snake;

  if (
    typeof identity !== 'string' ||
    identity.length > 255 ||
    !/^user_[A-Za-z0-9]+$/.test(identity)
  ) {
    return null;
  }

  return identity;
}

function getAdminQuotaKey(req) {
  const identity = getAdminIdentity(req);

  if (!identity) {
    throw new Error(
      'Verified administrator identity required.'
    );
  }

  return createHash('sha256')
    .update(identity, 'utf8')
    .digest('hex');
}

function createAdminLimiter({
  limit,
  windowMs,
  identifier,
  message
}) {
  const limiter = rateLimit({
    windowMs,
    limit,
    identifier,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: getAdminQuotaKey,

    handler(req, res) {
      return res.status(429).json({
        success: false,
        status: 'error',
        message,
        request_id: req.id || null
      });
    }
  });

  return function verifiedAdminLimiter(
    req, res, next
  ) {
    if (!getAdminIdentity(req)) {
      return res.status(403).json({
        success: false,
        status: 'error',
        message:
          'Verified administrator identity required.',
        request_id: req.id || null
      });
    }

    return limiter(req, res, next);
  };
}

const adminIdentityLimiter =
  createAdminLimiter({
    limit: 180,
    windowMs: 5 * 60 * 1000,
    identifier: 'admin-account',
    message:
      'Administrator request limit exceeded. Please try again later.'
  });

const adminMediaLimiter =
  createAdminLimiter({
    limit: 30,
    windowMs: 5 * 60 * 1000,
    identifier: 'admin-media',
    message:
      'Media operation limit exceeded. Please try again later.'
  });

module.exports = {
  getAdminIdentity,
  getAdminQuotaKey,
  createAdminLimiter,
  adminIdentityLimiter,
  adminMediaLimiter
};
