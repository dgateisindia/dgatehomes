const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { assertMediaEnvironment, assertMediaPublicId } =
  require('../src/utils/mediaEnvironmentGuard');

const workerSource = fs.readFileSync(
  path.join(__dirname, '../src/services/mediaCleanupWorker.js'),
  'utf8'
);

function fixture(options = {}) {
  const config = {
    nodeEnv: 'development',
    db: {
      host: 'localhost',
      database: 'dgatehomes'
    },
    cloudinary: {
      cloudName: 'dgatehomes', rootFolder: 'development'
    }
  };

  if (options.unsafeEnvironment) {
    config.cloudinary.rootFolder = 'production';
  }

  const job = {
    id: 1,
    registry_id: null,
    property_id: 91,
    resource_type: 'image',
    cloud_name: 'dgatehomes',
    cloudinary_public_id:
      'development/properties/91/mock-test-asset',
    attempt_count: 0,
    max_attempts: 5,
    ...options.job
  };

  const state = {
    connections: 0,
    begins: 0,
    commits: 0,
    rollbacks: 0,
    releases: 0,
    deletes: [],
    updates: [],
    registryUpdates: 0,
    previewQueries: 0
  };

  const connection = {
    async beginTransaction() {
      state.begins++;
    },

    async commit() {
      state.commits++;
    },

    async rollback() {
      state.rollbacks++;
    },

    release() {
      state.releases++;
    },

    async query(sql, params = []) {
      if (/^SELECT id, registry_id/i.test(sql)) {
        return [options.empty ? [] : [job]];
      }

      if (/^SELECT id FROM property_(images|videos)/i.test(sql)) {
        return [options.referenced ? [{ id: 99 }] : []];
      }

      if (/^SELECT id, status, property_id/i.test(sql)) {
        return [options.registry ? [options.registry] : []];
      }

      if (/^UPDATE media_upload_registry/i.test(sql)) {
        state.registryUpdates++;

        return [{
          affectedRows: options.registryUpdateFailure ? 0 : 1
        }];
      }

      if (/^UPDATE media_cleanup_jobs/i.test(sql)) {
        state.updates.push({
          status: params[0],
          attempts: params[1],
          message: params[2],
          delay: params[3],
          id: params[5]
        });

        return [{
          affectedRows: options.databaseFailure ? 0 : 1
        }];
      }

      throw new Error('Unexpected SQL blocked');
    }
  };

  async function simulatedDeletion(type, publicId) {
    state.deletes.push({ type, publicId });

    if (options.storageFailure) {
      throw new Error('Simulated storage failure');
    }

    if (Object.hasOwn(options, 'response')) {
      return options.response;
    }

    return { result: 'ok' };
  }

  const dependencies = {
    '../config/db': {
      pool: {
        async getConnection() {
          state.connections++;
          return connection;
        },

        async query(sql) {
          assert.match(sql, /^SELECT/i);
          state.previewQueries++;
          return [[]];
        }
      }
    },

    '../config/env': config,

    '../utils/mediaEnvironmentGuard': {
      assertMediaEnvironment, assertMediaPublicId
    },

    '../config/cloudinary': {
      deleteFromCloudinary: id =>
        simulatedDeletion('image', id),

      deleteVideoFromCloudinary: id =>
        simulatedDeletion('video', id)
    }
  };

  const moduleObject = { exports: {} };

  vm.runInNewContext(workerSource, {
    module: moduleObject,
    exports: moduleObject.exports,
    Buffer,

    require(name) {
      if (!Object.hasOwn(dependencies, name)) {
        throw new Error('Unexpected dependency blocked: ' + name);
      }

      return dependencies[name];
    },

    console: {
      log() {},
      warn() {},
      error() {}
    }
  }, {
    filename: 'mediaCleanupWorker.js',
    timeout: 1000
  });

  return {
    worker: moduleObject.exports,
    job,
    state
  };
}

async function verify(options, expected, deleteCount) {
  const f = fixture(options);

  const result = await f.worker.processOneImageCleanup();

  assert.equal(result, expected);
  assert.equal(f.state.connections, 1);
  assert.equal(f.state.begins, 1);
  assert.equal(f.state.commits, 1);
  assert.equal(f.state.rollbacks, 0);
  assert.equal(f.state.releases, 1);
  assert.equal(f.state.deletes.length, deleteCount);

  if (expected !== 'idle') {
    assert.equal(f.state.updates.length, 1);
    assert.equal(f.state.updates[0].status, expected);
    assert.equal(f.state.updates[0].id, f.job.id);
  } else {
    assert.equal(f.state.updates.length, 0);
  }

  return f;
}

test('CLEANUP: empty queue remains idle', async () => {
  await verify({ empty: true }, 'idle', 0);
});

test('CLEANUP: unsafe environment blocks database access', async () => {
  const f = fixture({ unsafeEnvironment: true });

  await assert.rejects(
    () => f.worker.processOneImageCleanup()
  );

  assert.equal(f.state.connections, 0);
  assert.equal(f.state.deletes.length, 0);
});

test('CLEANUP: unsafe environment blocks preview', async () => {
  const f = fixture({ unsafeEnvironment: true });

  await assert.rejects(
    () => f.worker.previewCleanup()
  );

  assert.equal(f.state.previewQueries, 0);
  assert.equal(f.state.deletes.length, 0);
});

test('CLEANUP: safe preview is read-only', async () => {
  const f = fixture();

  await f.worker.previewCleanup();

  assert.ok(f.state.previewQueries > 0);
  assert.equal(f.state.connections, 0);
  assert.equal(f.state.deletes.length, 0);
  assert.equal(f.state.updates.length, 0);
});

const invalidJobs = [
  ['production public ID', { cloudinary_public_id: 'production/properties/91/mock-asset' }],
  ['legacy public ID', { cloudinary_public_id: 'dgate-homes/properties/91/mock-asset' }],
  ['video ID as image', { cloudinary_public_id: 'development/properties/91/videos/mock-asset' }],
  ['old cloud', {
    cloud_name: 'gfpqtstn'
  }],
  ['wrong property path', {
    cloudinary_public_id: 'development/properties/90/mock-asset'
  }],
  ['missing property identity', {
    property_id: null
  }],
  ['invalid public identity', {
    cloudinary_public_id: 'invalid?asset'
  }],
  ['unsupported resource type', {
    resource_type: 'raw'
  }],
  ['exhausted attempts', {
    attempt_count: 5,
    max_attempts: 5
  }]
];

for (const [name, job] of invalidJobs) {
  test('CLEANUP: blocks ' + name, async () => {
    await verify({ job }, 'dead_letter', 0);
  });
}

test('CLEANUP: attached image protected', async () => {
  await verify({ referenced: true }, 'cancelled', 0);
});

const videoJob = {
  resource_type: 'video',
  cloudinary_public_id:
    'development/properties/91/videos/mock-video'
};

test('CLEANUP: attached video protected', async () => {
  await verify({
    job: videoJob,
    referenced: true
  }, 'cancelled', 0);
});

test('CLEANUP: required registry must exist', async () => {
  await verify({
    job: { registry_id: 7 }
  }, 'dead_letter', 0);
});

const validRegistry = {
  id: 7,
  property_id: 91,
  status: 'cleanup_pending'
};

const invalidRegistries = [
  ['attached registry', { status: 'attached' }],
  ['wrong registry property', { property_id: 90 }],
  ['wrong registry identifier', { id: 8 }]
];

for (const [name, change] of invalidRegistries) {
  test('CLEANUP: blocks ' + name, async () => {
    await verify({
      job: { registry_id: 7 },
      registry: { ...validRegistry, ...change }
    }, 'dead_letter', 0);
  });
}

test('CLEANUP: unlinked registry protected', async () => {
  await verify({
    registry: validRegistry
  }, 'dead_letter', 0);
});

for (const result of ['ok', 'not_found', 'not found']) {
  test('CLEANUP: accepts storage response ' + result, async () => {
    const f = await verify({
      response: { result }
    }, 'completed', 1);

    assert.equal(f.state.updates[0].attempts, 1);

    assert.equal(
      f.state.deletes[0].publicId,
      f.job.cloudinary_public_id
    );
  });
}

test('CLEANUP: registered asset marked cleaned', async () => {
  const f = await verify({
    job: { registry_id: 7 },
    registry: validRegistry
  }, 'completed', 1);

  assert.equal(f.state.registryUpdates, 1);
});

test('CLEANUP: video uses correct storage operation', async () => {
  const f = await verify({
    job: videoJob
  }, 'completed', 1);

  assert.equal(f.state.deletes[0].type, 'video');
});

const retryCases = [
  ['unexpected response', { response: { result: 'unknown' } }],
  ['empty response', { response: {} }],
  ['null response', { response: null }],
  ['storage exception', { storageFailure: true }]
];

for (const [name, options] of retryCases) {
  test('CLEANUP: retry after ' + name, async () => {
    const f = await verify(options, 'retry', 1);

    assert.equal(f.state.updates[0].attempts, 1);
    assert.ok(f.state.updates[0].delay > 0);
  });
}

test('CLEANUP: final failed attempt becomes dead letter', async () => {
  const f = await verify({
    job: { attempt_count: 4, max_attempts: 5 },
    storageFailure: true
  }, 'dead_letter', 1);

  assert.equal(f.state.updates[0].attempts, 5);
  assert.equal(f.state.updates[0].delay, 0);
});

test('CLEANUP: database update failure rolls back', async () => {
  const f = fixture({ databaseFailure: true });

  await assert.rejects(
    () => f.worker.processOneImageCleanup()
  );

  assert.equal(f.state.commits, 0);
  assert.equal(f.state.rollbacks, 1);
  assert.equal(f.state.releases, 1);
});

test('CLEANUP: registry update failure rolls back', async () => {
  const f = fixture({
    job: { registry_id: 7 },
    registry: validRegistry,
    registryUpdateFailure: true
  });

  await assert.rejects(
    () => f.worker.processOneImageCleanup()
  );

  assert.equal(f.state.commits, 0);
  assert.equal(f.state.rollbacks, 1);
  assert.equal(f.state.releases, 1);
});
