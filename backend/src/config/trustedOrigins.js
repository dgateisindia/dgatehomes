
const PRODUCTION_ORIGINS = [
  'https://dgatehomes.com',
  'https://www.dgatehomes.com'
];

const DEVELOPMENT_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:5173',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
  'http://127.0.0.1:5173'
];

function normalizeOrigin(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }

  try {
    const url = new URL(value.trim());

    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      return null;
    }

    return url.origin;
  } catch {
    return null;
  }
}

function isLocalOrigin(origin) {
  const host = new URL(origin).hostname;

  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '[::1]' ||
    host === '0.0.0.0' ||
    host.startsWith('127.')
  );
}

function createTrustedOrigins(
  nodeEnv,
  configured = ''
) {
  const production = nodeEnv === 'production';

  const origins = new Set(
    production
      ? PRODUCTION_ORIGINS
      : [...PRODUCTION_ORIGINS, ...DEVELOPMENT_ORIGINS]
  );

  for (const raw of String(configured).split(',')) {
    if (!raw.trim()) continue;

    const origin = normalizeOrigin(raw);

    if (!origin) {
      throw new Error('Invalid configured client origin.');
    }

    if (production) {
      if (isLocalOrigin(origin)) continue;

      if (!origin.startsWith('https://')) {
        throw new Error(
          'Production client origins must use HTTPS.'
        );
      }
    }

    origins.add(origin);
  }

  return [...origins];
}

function createCorsOriginCheck(origins) {
  const trusted = new Set(origins);

  return (origin, callback) => {
    if (!origin) return callback(null, true);

    const normalized = normalizeOrigin(origin);

    return callback(
      null,
      Boolean(
        normalized &&
        trusted.has(normalized)
      )
    );
  };
}

module.exports = {
  normalizeOrigin,
  createTrustedOrigins,
  createCorsOriginCheck
};
