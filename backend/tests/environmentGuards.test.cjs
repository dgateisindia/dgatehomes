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
      cloudName: 'dgatehomes', rootFolder: 'development'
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
      cloudName: 'dgatehomes', rootFolder: 'production'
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
  'MEDIA: development using production folder rejected',
  assertMediaEnvironment,
  development,
  c => c.cloudinary.rootFolder = 'production'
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

blocked('MEDIA: missing root rejected', assertMediaEnvironment, development, c => delete c.cloudinary.rootFolder);
blocked('MEDIA: production using development folder rejected', assertMediaEnvironment, production, c => c.cloudinary.rootFolder = 'development');
blocked('MEDIA: old development cloud rejected', assertMediaEnvironment, development, c => c.cloudinary.cloudName = 'gfpqtstn');
test('MEDIA: strict property and media type boundary in both directions', () => {
  const { propertyMediaFolder, assertMediaPublicId } = mediaModule;
  for (const factory of [development, production]) {
    const c = factory();
    const root = c.cloudinary.rootFolder;
    const other = root === 'production' ? 'development' : 'production';
    const folder = propertyMediaFolder(c, 91);
    assert.equal(folder, root + '/properties/91');
    assert.equal(assertMediaPublicId(c, folder + '/a-1', 'image', 91), folder + '/a-1');
    assert.equal(assertMediaPublicId(c, folder + '/videos/a-1', 'video', 91), folder + '/videos/a-1');
    for (const id of [other + '/properties/91/a-1', folder + '/videos/a-1', folder + '/a-1\n', folder + '//a', root + '/properties/911/a-1', 'dgate-homes/properties/91/a']) {
      assert.throws(() => assertMediaPublicId(c, id, 'image', 91));
    }
    assert.throws(() => propertyMediaFolder(c, '../production'));
  }
});
