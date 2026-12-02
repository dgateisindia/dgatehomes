'use strict';

const rateLimitModule =
  require('express-rate-limit');

const rateLimit =
  rateLimitModule.rateLimit ||
  rateLimitModule;

const config = require('../config/env');

function boundedInteger(
  value, name, minimum, maximum, fallback
) {
  if (value === undefined || value === null) {
    return fallback;
  }

  if (
    !/^[1-9]\d*$/.test(String(value)) ||
    !Number.isSafeInteger(Number(value)) ||
    Number(value) < minimum ||
    Number(value) > maximum
  ) {
    throw new Error(
      'Invalid rate limit setting: ' + name
    );
  }

  return Number(value);
}

function isAdminPath(requestPath) {
  return /^\/api\/admin(?:\/|$)/i.test(
    requestPath || ''
  );
}

function createLimiter({
  windowMs,
  limit,
  identifier,
  message,
  skip
}) {
  return rateLimit({
    windowMs,
    limit,
    identifier,

    standardHeaders: 'draft-8',
    legacyHeaders: false,

    ipv6Subnet: 56,

    skip(req) {
      return req.method === 'OPTIONS' ||
        Boolean(skip && skip(req));
    },

    handler(req, res) {
      return res.status(429).json({
        success: false,
        status: 'error',
        message,
        request_id: req.id || null
      });
    }
  });
}

const rateLimiter = createLimiter({
  windowMs: boundedInteger(
    config.rateLimit.windowMs,
    'windowMs',
    1000,
    86400000,
    900000
  ),

  limit: boundedInteger(
    config.rateLimit.max,
    'max',
    10,
    100000,
    100
  ),

  identifier: 'public-api',

  skip: req => isAdminPath(req.path),

  message:
    'Too many requests. Please try again later.'
});

const adminLimiter = createLimiter({
  windowMs: 5 * 60 * 1000,
  limit: 300,
  identifier: 'admin-api',

  message:
    'Too many administrator requests. Please try again later.'
});

const enquiryLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  identifier: 'public-enquiry',

  message:
    'Too many enquiry submissions. Please try again later.'
});

module.exports = rateLimiter;
module.exports.rateLimiter = rateLimiter;
module.exports.adminLimiter = adminLimiter;
module.exports.enquiryLimiter = enquiryLimiter;
module.exports.createLimiter = createLimiter;
module.exports.isAdminPath = isAdminPath;
module.exports.boundedInteger = boundedInteger;
