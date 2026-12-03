const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const middlewareSource = fs.readFileSync(
  path.join(
    __dirname,
    '../src/middleware/adminAuth.js'
  ),
  'utf8'
);

function fixture(options = {}) {
  const state = {
    nextCalls: 0,
    authorizationCalls: 0,
    securityEvents: [],
    authOptions: null
  };

  const validAuth = {
    isAuthenticated: true,
    userId: 'user_Test123',
    sessionId: 'sess_Test123'
  };

  const validAdmin = {
    clerkUserId: 'user_Test123',
    role: 'admin'
  };

  const auth = Object.hasOwn(options, 'auth')
    ? options.auth
    : validAuth;

  const authorization = Object.hasOwn(
    options, 'authorization'
  )
    ? options.authorization
    : {
        authorized: true,
        admin: validAdmin
      };

  const moduleObject = { exports: {} };

  const dependencies = {
    '@clerk/express': {
      getAuth(req, settings) {
        state.authOptions = settings;

        if (options.authFailure) {
          throw new Error('Mock session failure');
        }

        return auth;
      }
    },

    '../services/adminAuthService': {
      async authorizeAdminUser(userId) {
        state.authorizationCalls++;

        assert.equal(
          userId,
          'user_Test123'
        );

        if (options.serviceFailure) {
          throw new Error('Mock service failure');
        }

        return authorization;
      }
    },

    '../utils/securityLogger': {
      async logSecurityEvent(event) {
        state.securityEvents.push(event);
        return true;
      }
    }
  };

  const context = {
    module: moduleObject,
    exports: moduleObject.exports,

    require(name) {
      if (!Object.hasOwn(dependencies, name)) {
        throw new Error(
          'Unexpected dependency blocked: ' + name
        );
      }

      return dependencies[name];
    },

    console: {
      error() {},
      log() {},
      warn() {}
    }
  };

  vm.runInNewContext(
    middlewareSource,
    context,
    {
      filename: 'adminAuth.js',
      timeout: 1000
    }
  );

  const req = {
    id: 'test_request_1',
    originalUrl: '/api/admin/properties',
    method: 'GET',
    headers: {},
    ip: '127.0.0.1'
  };

  const res = {
    statusCode: null,
    body: null,

    status(code) {
      this.statusCode = code;
      return this;
    },

    json(body) {
      this.body = body;
      return this;
    }
  };

  return {
    middleware: moduleObject.exports,
    req,
    res,
    state,
    next() {
      state.nextCalls++;
    }
  };
}

function denied(f, status, code) {
  assert.equal(f.res.statusCode, status);
  assert.equal(f.res.body.success, false);
  assert.equal(f.res.body.code, code);
  assert.equal(f.state.nextCalls, 0);
}

const validAuth = {
  isAuthenticated: true,
  userId: 'user_Test123',
  sessionId: 'sess_Test123'
};

const invalidAuthCases = [
  ['missing authentication', null],
  ['anonymous session', {
    ...validAuth,
    isAuthenticated: false
  }],
  ['missing user identity', {
    ...validAuth,
    userId: null
  }],
  ['malformed user identity', {
    ...validAuth,
    userId: 'invalid-user'
  }],
  ['missing session identity', {
    ...validAuth,
    sessionId: null
  }],
  ['malformed session identity', {
    ...validAuth,
    sessionId: 'invalid-session'
  }],
  ['oversized user identity', {
    ...validAuth,
    userId: 'user_' + 'A'.repeat(260)
  }],
  ['oversized session identity', {
    ...validAuth,
    sessionId: 'sess_' + 'A'.repeat(260)
  }]
];

for (const [name, auth] of invalidAuthCases) {
  test('AUTH: rejects ' + name, async () => {
    const f = fixture({ auth });

    await f.middleware.requireAuth(
      f.req, f.res, f.next
    );

    denied(f, 401, 'AUTHENTICATION_REQUIRED');

    assert.equal(
      f.state.authorizationCalls,
      0
    );
  });
}

test('AUTH: session verification failure returns 401', async () => {
  const f = fixture({ authFailure: true });

  await f.middleware.requireAuth(
    f.req, f.res, f.next
  );

  denied(f, 401, 'AUTHENTICATION_REQUIRED');
  assert.equal(f.state.authorizationCalls, 0);
});

const unauthorizedCases = [
  ['authorization denied', {
    authorized: false
  }],
  ['missing administrator record', {
    authorized: true,
    admin: null
  }],
  ['mismatched user identity', {
    authorized: true,
    admin: {
      role: 'admin',
      clerkUserId: 'user_Other123'
    }
  }],
  ['unsupported role', {
    authorized: true,
    admin: {
      role: 'customer',
      clerkUserId: 'user_Test123'
    }
  }]
];

for (
  const [name, authorization]
  of unauthorizedCases
) {
  test('AUTH: rejects ' + name, async () => {
    const f = fixture({ authorization });

    await f.middleware.requireAuth(
      f.req, f.res, f.next
    );

    denied(f, 403, 'ADMIN_ACCESS_DENIED');
    assert.equal(f.req.admin, undefined);
  });
}

test('AUTH: dependency failure returns 503', async () => {
  const f = fixture({ serviceFailure: true });

  await f.middleware.requireAuth(
    f.req, f.res, f.next
  );

  denied(f, 503, 'AUTHORIZATION_UNAVAILABLE');
});

for (const role of ['admin', 'super_admin']) {
  test('AUTH: accepts authorized ' + role, async () => {
    const f = fixture({
      authorization: {
        authorized: true,
        admin: {
          role,
          clerkUserId: 'user_Test123'
        }
      }
    });

    await f.middleware.requireAuth(
      f.req, f.res, f.next
    );

    assert.equal(f.state.nextCalls, 1);
    assert.equal(f.req.admin.role, role);
    assert.equal(f.res.statusCode, null);

    assert.equal(
      f.state.authOptions.acceptsToken,
      'session_token'
    );

    assert.equal(
      f.state.authOptions.treatPendingAsSignedOut,
      true
    );
  });
}

test('ROLE: missing admin context returns 401', () => {
  const f = fixture();

  f.middleware.requireAdmin(
    f.req, f.res, f.next
  );

  denied(f, 401, 'AUTHENTICATION_REQUIRED');
});

test('ROLE: unsupported admin role returns 403', () => {
  const f = fixture();

  f.req.admin = {
    clerkUserId: 'user_Test123',
    role: 'customer'
  };

  f.middleware.requireAdmin(
    f.req, f.res, f.next
  );

  denied(f, 403, 'ADMIN_ROLE_REQUIRED');
});

for (const role of ['admin', 'super_admin']) {
  test('ROLE: requireAdmin permits ' + role, () => {
    const f = fixture();

    f.req.admin = {
      role,
      clerkUserId: 'user_Test123'
    };

    f.middleware.requireAdmin(
      f.req, f.res, f.next
    );

    assert.equal(f.state.nextCalls, 1);
    assert.equal(f.res.statusCode, null);
  });
}

test('ROLE: missing super-admin context returns 401', () => {
  const f = fixture();

  f.middleware.requireSuperAdmin(
    f.req, f.res, f.next
  );

  denied(f, 401, 'AUTHENTICATION_REQUIRED');
});

test('ROLE: normal administrator cannot access Super Admin operation', () => {
  const f = fixture();

  f.req.admin = {
    role: 'admin',
    clerkUserId: 'user_Test123'
  };

  f.middleware.requireSuperAdmin(
    f.req, f.res, f.next
  );

  denied(f, 403, 'SUPER_ADMIN_ROLE_REQUIRED');
});

test('ROLE: Super Admin operation permitted', () => {
  const f = fixture();

  f.req.admin = {
    role: 'super_admin',
    clerkUserId: 'user_Test123'
  };

  f.middleware.requireSuperAdmin(
    f.req, f.res, f.next
  );

  assert.equal(f.state.nextCalls, 1);
  assert.equal(f.res.statusCode, null);
});

test('ROLE: unknown role cannot access Super Admin operation', () => {
  const f = fixture();

  f.req.admin = {
    role: 'unknown',
    clerkUserId: 'user_Test123'
  };

  f.middleware.requireSuperAdmin(
    f.req, f.res, f.next
  );

  denied(f, 403, 'SUPER_ADMIN_ROLE_REQUIRED');
});
