
const AppError = require('./appError');

function invalid(message) {
  throw new AppError(message, 400);
}

function parseMasterId(raw, label = 'ID') {
  const validType =
    typeof raw === 'number' ||
    (
      typeof raw === 'string' &&
      /^[1-9][0-9]*$/.test(raw)
    );

  const id = Number(raw);

  if (!validType || !Number.isSafeInteger(id) || id < 1) {
    invalid(label + ' must be a positive safe integer.');
  }

  return id;
}

function parseMasterBoolean(value, label = 'is_active') {
  if (value === true || value === 1 || value === '1' || value === 'true') {
    return true;
  }

  if (value === false || value === 0 || value === '0' || value === 'false') {
    return false;
  }

  invalid(label + ' must be a valid boolean.');
}

function parseMasterDate(value, label) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    invalid(label + ' must be in YYYY-MM-DD format.');
  }

  const [year, month, day] = value.split('-').map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));

  if (
    year < 1000 ||
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    invalid(label + ' must be a valid calendar date.');
  }

  return value;
}

function parseNumberField(value, label, options = {}) {
  const {
    min = 0,
    max = 4294967295,
    decimals = 0,
    nullable = true
  } = options;

  if (value === null || value === undefined || value === '') {
    if (nullable) return null;

    invalid(label + ' is required.');
  }

  if (
    typeof value !== 'number' &&
    typeof value !== 'string'
  ) {
    invalid(label + ' must be numeric.');
  }

  const text = String(value);

  const pattern = decimals === 0
    ? /^[0-9]+$/
    : new RegExp('^[0-9]+(?:\\.[0-9]{1,' + decimals + '})?$');

  if (!pattern.test(text)) {
    invalid(label + ' has an invalid numeric format or precision.');
  }

  const number = Number(value);

  if (
    !Number.isFinite(number) ||
    number < min ||
    number > max ||
    (decimals === 0 && !Number.isSafeInteger(number))
  ) {
    invalid(label + ' is outside the supported range.');
  }

  return number;
}

function validateMasterPayload(payload, type) {
  if (
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  ) {
    invalid('Request payload must be a JSON object.');
  }

  const result = { ...payload };

  const nameLimits = {
    amenity: 150,
    propertyType: 120,
    tag: 120,
    project: 200,
    unitType: 120
  };

  const slugLimits = {
    amenity: 160,
    propertyType: 140,
    tag: 140
  };

  if (!Object.hasOwn(nameLimits, type)) {
    invalid('Unsupported master data type.');
  }

  function text(field, max, required = false, min = 1) {
    if (!Object.hasOwn(result, field)) return;

    const raw = result[field];

    if (raw === null) {
      if (required) invalid(field + ' is required.');
      return;
    }

    if (typeof raw !== 'string') {
      invalid(field + ' must be a string.');
    }

    const value = raw.trim();

    if (required && [...value].length < min) {
      invalid(field + ' must contain at least ' + min + ' characters.');
    }

    if ([...value].length > max) {
      invalid(field + ' exceeds maximum length.');
    }

    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)) {
      invalid(field + ' contains unsupported characters.');
    }

    result[field] = value;
  }

  text('name', nameLimits[type], true, 2);

  if (Object.hasOwn(slugLimits, type)) {
    text('slug', slugLimits[type]);

    if (
      result.slug &&
      !/^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$/.test(result.slug)
    ) {
      invalid('Slug must contain letters, numbers and hyphens.');
    }
  }

  if (type === 'amenity') {
    text('category', 100);
    text('icon_key', 100);
  }

  if (Object.hasOwn(result, 'is_active')) {
    result.is_active = parseMasterBoolean(result.is_active);
  }

  if (Object.hasOwn(result, 'sort_order')) {
    result.sort_order = parseNumberField(
      result.sort_order,
      'sort_order',
      { nullable: false }
    );
  }

  if (
    type === 'propertyType' &&
    Object.hasOwn(result, 'segment')
  ) {
    text('segment', 20, true);

    if (
      !['residential', 'commercial', 'land'].includes(
        result.segment.toLowerCase()
      )
    ) {
      invalid('Invalid property type segment.');
    }
  }

  if (type === 'project') {
    text('location', 150, true, 2);
    text('address', 500);
    text('description', 65535);

    if (
      result.description &&
      Buffer.byteLength(result.description, 'utf8') > 65535
    ) {
      invalid('Description exceeds database size limit.');
    }

    for (const field of [
      'launch_date',
      'possession_date'
    ]) {
      if (Object.hasOwn(result, field)) {
        result[field] = parseMasterDate(result[field], field);
      }
    }

    if (Object.hasOwn(result, 'status')) {
      text('status', 20, true);

      if (
        !['draft', 'published', 'archived'].includes(
          result.status.toLowerCase()
        )
      ) {
        invalid('Invalid project status.');
      }
    }

    if (
      result.launch_date &&
      result.possession_date &&
      result.possession_date < result.launch_date
    ) {
      invalid('Possession date cannot precede launch date.');
    }
  }

  if (type === 'unitType') {
    const numeric = {
      bedrooms: { max: 100 },
      bathrooms: { max: 100 },
      area: {
        min: 0.01,
        max: 9999999999.99,
        decimals: 2
      },
      base_price: {
        max: 9999999999999.99,
        decimals: 2
      },
      units_total: {
        max: 4294967295
      },
      units_available: {
        max: 4294967295
      }
    };

    for (const [field, options] of Object.entries(numeric)) {
      if (Object.hasOwn(result, field)) {
        result[field] = parseNumberField(
          result[field],
          field,
          options
        );
      }
    }

    if (Object.hasOwn(result, 'area_unit')) {
      text('area_unit', 10, true);

      if (
        !['sqft', 'sqm', 'acre', 'gunta'].includes(
          result.area_unit.toLowerCase()
        )
      ) {
        invalid('Invalid area unit.');
      }
    }

    if (Object.hasOwn(result, 'possession_date')) {
      result.possession_date = parseMasterDate(
        result.possession_date,
        'possession_date'
      );
    }

    if (
      result.units_total != null &&
      result.units_available != null &&
      result.units_available > result.units_total
    ) {
      invalid('Available units cannot exceed total units.');
    }
  }

  return result;
}

function requireMasterActor(adminContext) {
  const id = adminContext?.clerkUserId;

  if (
    typeof id !== 'string' ||
    !/^user_[A-Za-z0-9]+$/.test(id) ||
    id.length > 255
  ) {
    throw new AppError(
      'Authenticated administrator required.',
      403
    );
  }
}

module.exports = {
  parseMasterId,
  parseMasterBoolean,
  parseMasterDate,
  parseNumberField,
  validateMasterPayload,
  requireMasterActor
};
