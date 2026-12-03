const { test } = require('node:test');
const assert = require('node:assert/strict');

const databaseModule =
  require('../src/utils/databaseEnvironmentGuard');

const mediaModule =
  require('../src/utils/mediaEnvironmentGuard');

function resolveGuard(moduleValue, name) {
  if (typeof moduleValue === 'function') {
    return moduleValue;
  }

  if (typeof moduleValue[name] === 'function') {
    return moduleValue[name];
  }

  const functions = Object.values(moduleValue)
    .filter(value => typeof value === 'function');

  assert.equal(
    functions.length,
    1,
    'Environment guard export is ambiguous'
  );

  return functions[0];
}

const assertDatabaseEnvironment = resolveGuard(
  databaseModule,
  'assertDatabaseEnvironment'
);

const assertMediaEnvironment = resolveGuard(
  mediaModule,
  'assertMediaEnvironment'
);

function development() {
  return {
    nodeEnv: 'development',
    db: {
      host: 'localhost',
      database: 'dgatehomes',
      user: 'local_test_user'
    },
    cloudinary: {
      cloudName: 'gfpqtstn'
    }
  };
}

function production() {
  return {
    nodeEnv: 'production',
    db: {
      host: 'database.example.invalid',
      database: 'u162418363_dgatehomes',
      user: 'production_test_user'
    },
    cloudinary: {
      cloudName: 'dgatehomes'
    }
  };
}

function allowed(name, guard, factory, modify = () => {}) {
  test(name, () => {
    const config = factory();
    modify(config);
    assert.doesNotThrow(() => guard(config));
  });
}

function blocked(name, guard, factory, modify) {
  test(name, () => {
    const config = factory();
    modify(config);
    assert.throws(() => guard(config));
  });
}

// Database environment isolation

allowed(
  'DB: local development permitted',
  assertDatabaseEnvironment,
  development
);

allowed(
  'DB: IPv4 loopback permitted',
  assertDatabaseEnvironment,
  development,
  c => c.db.host = '127.0.0.1'
);

allowed(
  'DB: IPv6 loopback permitted',
  assertDatabaseEnvironment,
  development,
  c => c.db.host = '::1'
);

allowed(
  'DB: valid production configuration permitted',
  assertDatabaseEnvironment,
  production
);

allowed(
  'DB: independent of Cloudinary configuration',
  assertDatabaseEnvironment,
  development,
  c => delete c.cloudinary
);

blocked(
  'DB: development remote host rejected',
  assertDatabaseEnvironment,
  development,
  c => c.db.host = 'remote.example.invalid'
);

blocked(
  'DB: development production database rejected',
  assertDatabaseEnvironment,
  development,
  c => c.db.database = 'u162418363_dgatehomes'
);

blocked(
  'DB: production development database rejected',
  assertDatabaseEnvironment,
  production,
  c => c.db.database = 'dgatehomes'
);

blocked(
  'DB: unexpected database rejected',
  assertDatabaseEnvironment,
  development,
  c => c.db.database = 'unexpected_database'
);

blocked(
  'DB: unknown environment rejected',
  assertDatabaseEnvironment,
  development,
  c => c.nodeEnv = 'staging'
);

blocked(
  'DB: missing environment rejected',
  assertDatabaseEnvironment,
  development,
  c => delete c.nodeEnv
);

blocked(
  'DB: missing database name rejected',
  assertDatabaseEnvironment,
  development,
  c => delete c.db.database
);

blocked(
  'DB: missing production host rejected',
  assertDatabaseEnvironment,
  production,
  c => delete c.db.host
);

// Cloudinary environment isolation

allowed(
  'MEDIA: development environment permitted',
  assertMediaEnvironment,
  development
);

allowed(
  'MEDIA: production environment permitted',
  assertMediaEnvironment,
  production
);

allowed(
  'MEDIA: IPv4 loopback permitted',
  assertMediaEnvironment,
  development,
  c => c.db.host = '127.0.0.1'
);

allowed(
  'MEDIA: IPv6 loopback permitted',
  assertMediaEnvironment,
  development,
  c => c.db.host = '::1'
);

blocked(
  'MEDIA: development using production cloud rejected',
  assertMediaEnvironment,
  development,
  c => c.cloudinary.cloudName = 'dgatehomes'
);

blocked(
  'MEDIA: development using production database rejected',
  assertMediaEnvironment,
  development,
  c => c.db.database = 'u162418363_dgatehomes'
);

blocked(
  'MEDIA: development remote database rejected',
  assertMediaEnvironment,
  development,
  c => c.db.host = 'remote.example.invalid'
);

blocked(
  'MEDIA: production using development cloud rejected',
  assertMediaEnvironment,
  production,
  c => c.cloudinary.cloudName = 'gfpqtstn'
);

blocked(
  'MEDIA: production using development database rejected',
  assertMediaEnvironment,
  production,
  c => c.db.database = 'dgatehomes'
);

blocked(
  'MEDIA: unknown environment rejected',
  assertMediaEnvironment,
  development,
  c => c.nodeEnv = 'staging'
);

blocked(
  'MEDIA: missing Cloudinary configuration rejected',
  assertMediaEnvironment,
  development,
  c => delete c.cloudinary
);

blocked(
  'MEDIA: unexpected Cloudinary account rejected',
  assertMediaEnvironment,
  development,
  c => c.cloudinary.cloudName = 'unknown_cloud'
);
