
export function resolveEnquiryProperty(property) {
  if (property == null) return null;

  const raw = property.id;

  const validType =
    typeof raw === 'number' ||
    (
      typeof raw === 'string' &&
      /^[1-9][0-9]*$/.test(raw)
    );

  const id = Number(raw);

  if (!validType || !Number.isSafeInteger(id) || id <= 0) {
    throw new Error('The selected property is unavailable.');
  }

  return id;
}

export function validateEnquiryFields(form = {}) {
  const errors = {};

  const name = String(form.name ?? '').trim();
  const phone = String(form.phone ?? '').trim();
  const email = String(form.email ?? '').trim();
  const message = String(form.message ?? '').trim();

  if ([...name].length < 2 || [...name].length > 150) {
    errors.name = 'Name must contain between 2 and 150 characters.';
  }

  const digits = phone.replace(/[^0-9]/g, '').length;

  if (
    !/^\+?[0-9 ()-]+$/.test(phone) ||
    phone.length > 30 ||
    digits < 5 ||
    digits > 15
  ) {
    errors.phone = 'Enter a valid phone number with 5 to 15 digits.';
  }

  if (
    email &&
    (
      [...email].length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    )
  ) {
    errors.email = 'Enter a valid email address.';
  }

  if ([...message].length > 2000) {
    errors.message = 'Message must not exceed 2000 characters.';
  }

const unsupportedCharacters =
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

  for (const [field, value] of Object.entries({
    name, phone, email, message
  })) {
    if (unsupportedCharacters.test(value)) {
      errors[field] = 'Remove unsupported characters from this field.';
    }
  }

  return errors;
}

export function getSubmissionKey(
  previous,
  payload,
  random = globalThis.crypto
) {
  const fingerprint = JSON.stringify(payload);

  if (previous?.fingerprint === fingerprint && previous.key) {
    return previous;
  }

  if (!random?.getRandomValues) {
    throw new Error('Secure submission requires a supported browser.');
  }

  const bytes = new Uint8Array(24);

  random.getRandomValues(bytes);

  const key = Array.from(
    bytes,
    byte => byte.toString(16).padStart(2, '0')
  ).join('');

  return {
    fingerprint,
    key
  };
}

export function requireEnquiryReceipt(response) {
  const raw = response?.data?.enquiryId;

  const validType =
    typeof raw === 'number' ||
    (
      typeof raw === 'string' &&
      /^[1-9][0-9]*$/.test(raw)
    );

  const id = Number(raw);

  if (
    response?.success !== true ||
    !validType ||
    !Number.isSafeInteger(id) ||
    id <= 0
  ) {
    throw new Error(
      response?.message ||
      'Server did not confirm the enquiry. Retry the same submission.'
    );
  }

  return id;
}

export function requireAdminEnquiryBundle(data) {
  if (
    !data ||
    !data.enquiry ||
    data.enquiry.id == null ||
    !Array.isArray(data.activities)
  ) {
    throw new Error('Invalid enquiry response from server.');
  }

  return data;
}
