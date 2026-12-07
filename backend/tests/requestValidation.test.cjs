const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { validateEnquiryPayload } =
  require('../src/utils/enquiryValidator');

const { validatePropertyQueryParams } =
  require('../src/utils/propertyValidator');

const {
  validateAdminPropertyPayload,
  validateStatusUpdatePayload
} = require('../src/utils/adminPropertyValidator');

const AppError = require('../src/utils/appError');

function accepted(result) {
  assert.equal(
    result.isValid,
    true,
    JSON.stringify(result.errors || [])
  );

  return result.data;
}

function rejected(result) {
  assert.equal(result.isValid, false);
  assert.ok(Array.isArray(result.errors));
  assert.ok(result.errors.length > 0);
}

function enquiry(overrides = {}) {
  return {
    property_id: null,
    name: 'Test Customer',
    phone: '+91 9876543210',
    email: 'customer@example.invalid',
    message: 'Interested in the property',
    ...overrides
  };
}

// Public enquiry validation

test('ENQUIRY: valid general enquiry accepted', () => {
  const result = accepted(
    validateEnquiryPayload(enquiry())
  );

  assert.equal(result.property_id, null);
  assert.equal(result.source, 'website');
});

test('ENQUIRY: property identifier normalized', () => {
  const result = accepted(
    validateEnquiryPayload(
      enquiry({ property_id: '91' })
    )
  );

  assert.equal(result.property_id, 91);
});

test('ENQUIRY: optional email and message accepted', () => {
  const result = accepted(
    validateEnquiryPayload(
      enquiry({ email: '', message: '' })
    )
  );

  assert.equal(result.email, null);
  assert.equal(result.message, null);
});

test('ENQUIRY: email normalized', () => {
  const result = accepted(
    validateEnquiryPayload(
      enquiry({ email: '  TEST@EXAMPLE.INVALID  ' })
    )
  );

  assert.equal(result.email, 'test@example.invalid');
});

test('ENQUIRY: international phone accepted', () => {
  accepted(
    validateEnquiryPayload(
      enquiry({ phone: '+1 (202) 555-0101' })
    )
  );
});

test('ENQUIRY: valid idempotency key accepted', () => {
  const result = accepted(
    validateEnquiryPayload(
      enquiry({
        idempotency_key: 'mock-enquiry-key-12345'
      })
    )
  );

  assert.equal(
    result.idempotency_key,
    'mock-enquiry-key-12345'
  );
});

test('ENQUIRY: message boundary accepted', () => {
  accepted(
    validateEnquiryPayload(
      enquiry({ message: 'A'.repeat(2000) })
    )
  );
});

const invalidEnquiries = [
  ['empty name', { name: '' }],
  ['whitespace name', { name: '   ' }],
  ['short name', { name: 'A' }],
  ['long name', { name: 'A'.repeat(151) }],
  ['non-string name', { name: 123 }],
  ['empty phone', { phone: '' }],
  ['alphabetic phone', { phone: 'abcde' }],
  ['short phone', { phone: '1234' }],
  ['excessive phone digits', { phone: '1'.repeat(16) }],
  ['invalid email', { email: 'invalid-email' }],
  ['long message', { message: 'A'.repeat(2001) }],
  ['invalid message type', { message: {} }],
  ['invalid control character', { message: 'A\u0000B' }],
  ['zero property ID', { property_id: 0 }],
  ['negative property ID', { property_id: -1 }],
  ['fractional property ID', { property_id: 1.5 }],
  ['invalid property ID', { property_id: 'invalid' }],
  ['unsafe property ID', { property_id: 9007199254740992 }],
  ['invalid idempotency key', { idempotency_key: 'short' }],
  ['invalid key characters', { idempotency_key: 'invalid key with spaces' }]
];

for (const [name, change] of invalidEnquiries) {
  test('ENQUIRY: rejects ' + name, () => {
    rejected(
      validateEnquiryPayload(enquiry(change))
    );
  });
}

test('ENQUIRY: missing property ID rejected', () => {
  const body = enquiry();
  delete body.property_id;

  rejected(validateEnquiryPayload(body));
});

test('ENQUIRY: non-object payload rejected', () => {
  rejected(validateEnquiryPayload(null));
  rejected(validateEnquiryPayload([]));
  rejected(validateEnquiryPayload('invalid'));
});

// Public property query validation

test('SEARCH: default pagination accepted', () => {
  const data = accepted(
    validatePropertyQueryParams({})
  );

  assert.equal(data.pagination.page, 1);
  assert.equal(data.pagination.limit, 12);
  assert.equal(data.pagination.offset, 0);
  assert.equal(data.sort, 'newest');
});

test('SEARCH: pagination offset calculated', () => {
  const data = accepted(
    validatePropertyQueryParams({
      page: '3',
      limit: '20'
    })
  );

  assert.equal(data.pagination.offset, 40);
});

test('SEARCH: normalized filters accepted', () => {
  const data = accepted(
    validatePropertyQueryParams({
      listing_type: 'SALE',
      property_type_id: '1',
      location: ' Whitefield ',
      sort: 'PRICE_ASC',
      bedrooms: '2BHK',
      bathrooms: '0',
      min_price: '10000.50',
      max_price: '50000.25',
      featured: 'false'
    })
  );

  assert.equal(data.filters.listing_type, 'sale');
  assert.equal(data.filters.property_type_id, 1);
  assert.equal(data.filters.location, 'Whitefield');
  assert.equal(data.filters.bedrooms, '2 BHK');
  assert.equal(data.filters.bathrooms, 0);
  assert.equal(data.filters.featured, false);
  assert.equal(data.filters.min_price, 10000.5);
  assert.equal(data.filters.max_price, 50000.25);
  assert.equal(data.sort, 'price_asc');
});

const invalidQueries = [
  ['zero page', { page: '0' }],
  ['negative page', { page: '-1' }],
  ['fractional page', { page: '1.5' }],
  ['unsafe offset', { page: '1000000' }],
  ['zero limit', { limit: '0' }],
  ['excessive limit', { limit: '51' }],
  ['array parameter', { page: ['1', '2'] }],
  ['object parameter', { location: {} }],
  ['invalid sort', { sort: 'invalid' }],
  ['invalid listing type', { listing_type: 'invalid' }],
  ['invalid property type', { property_type_id: '0' }],
  ['long location', { location: 'A'.repeat(151) }],
  ['negative price', { min_price: '-1' }],
  ['invalid decimal precision', { max_price: '12.345' }],
  ['nonfinite price', { min_price: 'Infinity' }],
  ['inverted price range', {
    min_price: '500',
    max_price: '100'
  }],
  ['invalid BHK', { bedrooms: 'invalid' }],
  ['negative bathrooms', { bathrooms: '-1' }],
  ['fractional bathrooms', { bathrooms: '1.5' }],
  ['invalid featured', { featured: 'maybe' }]
];

for (const [name, query] of invalidQueries) {
  test('SEARCH: rejects ' + name, () => {
    rejected(validatePropertyQueryParams(query));
  });
}

// Admin property payload

function property(overrides = {}) {
  return {
    title: 'Regression Test Villa',
    description: 'A valid spacious residential property.',
    property_type_id: 1,
    listing_type: 'sale',
    location: 'Whitefield',
    address: 'Test Road Bengaluru',
    price: '45000.50',
    area: '2500.25',
    area_unit: 'sqft',
    bathrooms: 2,
    units_available: 0,
    ...overrides
  };
}

test('PROPERTY: valid decimal values accepted', () => {
  const data = accepted(
    validateAdminPropertyPayload(property())
  );

  assert.equal(data.price, 45000.5);
  assert.equal(data.area, 2500.25);
  assert.equal(data.units_available, 0);
});

test('PROPERTY: optional values accepted', () => {
  accepted(
    validateAdminPropertyPayload(
      property({
        area: '',
        units_available: '',
        listing_date: '',
        possession_date: ''
      })
    )
  );
});

const invalidProperties = [
  ['missing title', { title: '' }],
  ['short title', { title: 'AB' }],
  ['long title', { title: 'A'.repeat(201) }],
  ['short description', { description: 'short' }],
  ['empty location', { location: '' }],
  ['empty address', { address: '' }],
  ['invalid property type', { property_type_id: 0 }],
  ['invalid listing type', { listing_type: 'invalid' }],
  ['missing price', { price: '' }],
  ['negative price', { price: -1 }],
  ['zero price', { price: 0 }],
  ['invalid price precision', { price: '100.123' }],
  ['excessive price', { price: '10000000000000' }],
  ['invalid area', { area: -1 }],
  ['invalid area precision', { area: '123.456' }],
  ['invalid area unit', { area_unit: 'invalid' }],
  ['negative bathrooms', { bathrooms: -1 }],
  ['fractional bathrooms', { bathrooms: 1.5 }],
  ['excessive bathrooms', { bathrooms: 101 }],
  ['negative available units', { units_available: -1 }],
  ['available units overflow', {
    units_available: '4294967296'
  }],
  ['invalid project identifier', { project_id: 0 }],
  ['invalid amenity ID', { amenity_ids: [-1] }],
  ['invalid tag ID', { tag_ids: [-1] }],
  ['invalid date', { listing_date: 'invalid-date' }]
];

for (const [name, change] of invalidProperties) {
  test('PROPERTY: rejects ' + name, () => {
    rejected(
      validateAdminPropertyPayload(property(change))
    );
  });
}

// Property status validation

for (const status of [
  'draft',
  'published',
  'archived'
]) {
  test('STATUS: accepts ' + status, () => {
    const data = accepted(
      validateStatusUpdatePayload({ status })
    );

    assert.equal(data.status, status);
  });
}

test('STATUS: unsupported status rejected', () => {
  rejected(
    validateStatusUpdatePayload({
      status: 'invalid'
    })
  );
});

test('STATUS: excessive reason rejected', () => {
  rejected(
    validateStatusUpdatePayload({
      status: 'archived',
      reason: 'A'.repeat(501)
    })
  );
});

// Error handler with isolated dependencies

function errorFixture(headersSent = false) {
  const state = {
    status: null,
    body: null,
    logged: 0,
    nextError: null
  };

  const dependencies = {
    '../utils/databaseErrorMapper': {
      mapDatabaseError: error => error
    },

    '../utils/appError': AppError,

    '../utils/safeServerLogger': {
      logFailure() {
        state.logged++;
      },

      safeRequestId: value => value
    }
  };

  const moduleObject = { exports: {} };

  vm.runInNewContext(
    fs.readFileSync(
      path.join(
        __dirname,
        '../src/middleware/errorHandler.js'
      ),
      'utf8'
    ),
    {
      module: moduleObject,
      exports: moduleObject.exports,

      require(name) {
        if (!Object.hasOwn(dependencies, name)) {
          throw new Error(
            'Unexpected dependency: ' + name
          );
        }

        return dependencies[name];
      }
    },
    { timeout: 1000 }
  );

  const req = {
    id: 'regression_request_1',
    method: 'POST',
    originalUrl: '/api/test'
  };

  const res = {
    headersSent,

    status(code) {
      state.status = code;
      return this;
    },

    json(body) {
      state.body = body;
      return this;
    }
  };

  return {
    state,
    req,
    res,
    middleware: moduleObject.exports,

    next(error) {
      state.nextError = error;
    }
  };
}

function verifyError(error, expectedStatus, expectedMessage) {
  const f = errorFixture();

  f.middleware.errorHandler(
    error, f.req, f.res, f.next
  );

  assert.equal(f.state.status, expectedStatus);
  assert.equal(f.state.body.success, false);
  assert.equal(f.state.body.status, 'error');
  assert.equal(f.state.body.message, expectedMessage);
  assert.equal(
    f.state.body.request_id,
    'regression_request_1'
  );

  assert.equal(f.state.logged, 1);
}

test('ERROR: malformed JSON returns 400', () => {
  verifyError(
    { type: 'entity.parse.failed' },
    400,
    'Invalid JSON request body.'
  );
});

test('ERROR: oversized payload returns 413', () => {
  verifyError(
    { type: 'entity.too.large' },
    413,
    'Request payload is too large.'
  );
});

test('ERROR: operational client message preserved', () => {
  verifyError(
    new AppError('Invalid property title.', 400),
    400,
    'Invalid property title.'
  );
});

test('ERROR: internal information hidden', () => {
  verifyError(
    new Error('mock confidential SQL information'),
    500,
    'An unexpected server error occurred.'
  );
});

test('ERROR: internal operational error hidden', () => {
  verifyError(
    new AppError('mock private dependency information', 500),
    500,
    'An unexpected server error occurred.'
  );
});

test('ERROR: unavailable dependency returns safe 503', () => {
  verifyError(
    new ErrorWithStatus(503),
    503,
    'Service temporarily unavailable.'
  );
});

function ErrorWithStatus(statusCode) {
  const error = new Error('mock internal information');
  error.statusCode = statusCode;
  return error;
}

test('ERROR: invalid HTTP status falls back to 500', () => {
  verifyError(
    new ErrorWithStatus(200),
    500,
    'An unexpected server error occurred.'
  );
});

test('ERROR: unhandled route returns safe 404', () => {
  const f = errorFixture();

  f.middleware.notFoundHandler(
    f.req, f.res
  );

  assert.equal(f.state.status, 404);
  assert.equal(
    f.state.body.message,
    'Resource not found.'
  );
});

test('ERROR: sent headers delegate to next middleware', () => {
  const f = errorFixture(true);

  const error = new Error('mock failure');

  f.middleware.errorHandler(
    error, f.req, f.res, f.next
  );

  assert.equal(f.state.nextError, error);
  assert.equal(f.state.status, null);
  assert.equal(f.state.body, null);
});

test('R06: rate optional and legacy payload remains compatible', () => {
  const data = accepted(validateAdminPropertyPayload(property()));
  assert.equal(Object.hasOwn(data, 'price_per_sqft'), false);
  assert.equal(Object.hasOwn(data, 'show_price_per_sqft'), false);
});
test('R06: valid rate and display flag preserved', () => {
  const data = accepted(validateAdminPropertyPayload(property({price_per_sqft: '8500.25', show_price_per_sqft: true})));
  assert.equal(data.price_per_sqft, 8500.25);
  assert.equal(data.show_price_per_sqft, true);
});
test('R06: reject invalid rate and flags', () => {
  for (const rate of [0, -1, '1.234', 'abc', true, Infinity]) rejected(validateAdminPropertyPayload(property({price_per_sqft: rate})));
  rejected(validateAdminPropertyPayload(property({show_price_per_sqft: true, price_per_sqft: null})));
  rejected(validateAdminPropertyPayload(property({show_price_per_sqft: 'true', price_per_sqft: 100})));
});
test('R06: hidden or cleared rate accepted', () => {
  assert.equal(accepted(validateAdminPropertyPayload(property({price_per_sqft: null, show_price_per_sqft: false}))).price_per_sqft, null);
  assert.equal(accepted(validateAdminPropertyPayload(property({price_per_sqft: 8500, show_price_per_sqft: false}))).show_price_per_sqft, false);
});
