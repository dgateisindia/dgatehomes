
const PHONE_REGEX = /^\+?[0-9 ()-]+$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KEY_REGEX = /^[A-Za-z0-9_-]{16,100}$/;

function validateEnquiryPayload(body) {
  const errors = [];

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body)
  ) {
    return {
      isValid: false,
      errors: ['Request payload must be a JSON object']
    };
  }

  function readText(field, max, required = false, min = 1) {
    const raw = body[field];

    if (raw == null) {
      if (required) errors.push(field + ' is required');
      return null;
    }

    if (typeof raw !== 'string') {
      errors.push(field + ' must be a string');
      return null;
    }

    const value = raw.trim();

    if (!value) {
      if (required) errors.push(field + ' is required');
      return null;
    }

    if ([...value].length < min) {
      errors.push(field + ' is too short');
    }

    if ([...value].length > max) {
      errors.push(field + ' must not exceed ' + max + ' characters');
    }

    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)) {
      errors.push(field + ' contains unsupported characters');
    }

    return value;
  }

  let propertyId = null;

  if (!Object.hasOwn(body, 'property_id')) {
    errors.push('property_id must be provided');
  } else if (body.property_id !== null) {
    const raw = body.property_id;

    const validType =
      typeof raw === 'number' ||
      (
        typeof raw === 'string' &&
        /^[1-9][0-9]*$/.test(raw)
      );

    if (
      !validType ||
      !Number.isSafeInteger(Number(raw)) ||
      Number(raw) <= 0
    ) {
      errors.push('property_id must be a positive safe integer or null');
    } else {
      propertyId = Number(raw);
    }
  }

  const name = readText('name', 150, true, 2);
  const phone = readText('phone', 30, true);
  const email = readText('email', 254);
  const message = readText('message', 2000);
  const source = readText('source', 100) || 'website';
  const key = readText('idempotency_key', 100);

  if (phone) {
    const digitCount = phone.replace(/[^0-9]/g, '').length;

    if (
      !PHONE_REGEX.test(phone) ||
      digitCount < 5 ||
      digitCount > 15
    ) {
      errors.push('phone must contain between 5 and 15 digits');
    }
  }

  if (email && !EMAIL_REGEX.test(email)) {
    errors.push('email must be a valid email address');
  }

  if (
    body.idempotency_key != null &&
    (!key || !KEY_REGEX.test(key))
  ) {
    errors.push('Invalid idempotency_key');
  }

  if (errors.length) {
    return {
      isValid: false,
      errors
    };
  }

  return {
    isValid: true,
    data: {
      property_id: propertyId,
      name,
      phone,
      email: email ? email.toLowerCase() : null,
      message,
      source,
      idempotency_key: key
    }
  };
}

module.exports = { validateEnquiryPayload };
