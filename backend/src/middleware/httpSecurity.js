
const { randomUUID } = require('node:crypto');

function validRequestId(value) {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= 100 &&
    !/[^A-Za-z0-9_-]/.test(value)
  );
}

function generateRequestId() {
  return 'req_' + randomUUID();
}

function requestIdMiddleware(req, res, next) {
  const supplied = req.headers['x-request-id'];

  const requestId = validRequestId(supplied)
    ? supplied
    : generateRequestId();

  req.id = requestId;
  req.headers['x-request-id'] = requestId;

  res.setHeader(
    'X-Request-Id',
    requestId
  );

  next();
}

function createSecurityHeaders(nodeEnv) {
  const production =
    nodeEnv === 'production';

  return function securityHeaders(req, res, next) {
    res.setHeader(
      'X-Content-Type-Options',
      'nosniff'
    );

    res.setHeader(
      'X-Frame-Options',
      'DENY'
    );

    res.setHeader(
      'Referrer-Policy',
      'no-referrer'
    );

    res.setHeader(
      'X-Permitted-Cross-Domain-Policies',
      'none'
    );

    res.setHeader(
      'X-XSS-Protection',
      '0'
    );

    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    );

    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()'
    );

    if (production) {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000'
      );
    }

    if (
      /^\/api\/admin(?:\/|$)/i.test(
        req.path || ''
      )
    ) {
      res.setHeader(
        'Cache-Control',
        'private, no-store, max-age=0'
      );

      res.setHeader(
        'Pragma',
        'no-cache'
      );
    }

    next();
  };
}

function withRequestIdCors(config) {
  const existing =
    config.exposedHeaders || [];

  const headers = Array.isArray(existing)
    ? existing
    : String(existing)
        .split(',')
        .map(value => value.trim())
        .filter(Boolean);

  return {
    ...config,

    exposedHeaders: [
      ...new Set([
        ...headers,
        'X-Request-Id'
      ])
    ]
  };
}

module.exports = {
  validRequestId,
  generateRequestId,
  requestIdMiddleware,
  createSecurityHeaders,
  withRequestIdCors
};
