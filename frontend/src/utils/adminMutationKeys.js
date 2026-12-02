
import { captureMutationSession } from './adminSessionRecovery.js';

const active = new Set();

export function isAdminMutation(url, method, apiBase) {
  const verb = String(method || 'GET').toUpperCase();

  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(verb)) {
    return false;
  }

  const base = new URL(apiBase);
  const target = new URL(url, base);

  if (
    target.origin !== base.origin ||
    target.username ||
    target.password ||
    target.hash ||
    target.search
  ) {
    return false;
  }

  const prefix = base.pathname.replace(/\/+$/, '');
  const adminPrefix = prefix + '/admin/';

  if (!target.pathname.startsWith(adminPrefix)) {
    return false;
  }

  const p = target.pathname.slice(adminPrefix.length);
  const id = '[1-9][0-9]*';

  const rules = [
    ['POST', /^(properties|amenities|property-types|tags|projects)$/],
    ['PUT', new RegExp('^(properties|amenities|property-types|tags|projects)/' + id + '$')],
    ['PATCH', new RegExp('^(properties|amenities|property-types|tags|projects)/' + id + '/status$')],
    ['POST', new RegExp('^projects/' + id + '/unit-types$')],
    ['PUT', new RegExp('^projects/' + id + '/unit-types/' + id + '$')],
    ['PATCH', new RegExp('^enquiries/' + id + '/(status|assign)$')],
    ['POST', new RegExp('^enquiries/' + id + '/(follow-up|note)$')],
    ['PATCH', new RegExp('^properties/' + id + '/images/(reorder|' + id + '(/cover)?)$')],
    ['DELETE', new RegExp('^properties/' + id + '/images/' + id + '$')],
    ['POST', new RegExp('^properties/' + id + '/videos(/sign-upload)?$')],
    ['PATCH', new RegExp('^properties/' + id + '/videos/(reorder|' + id + ')$')],
    ['DELETE', new RegExp('^properties/' + id + '/videos/' + id + '$')]
  ];

  return rules.some(([m, pattern]) =>
    verb === m && pattern.test(p)
  );
}

export function canonicalMutationBody(body) {
  if (body == null) return 'no-body';

  if (typeof body !== 'string') {
    throw new Error('Unsupported mutation payload.');
  }

  function normalize(value) {
    if (Array.isArray(value)) {
      return value.map(normalize);
    }

    if (value !== null && typeof value === 'object') {
      const result = Object.create(null);

      for (const key of Object.keys(value).sort()) {
        result[key] = normalize(value[key]);
      }

      return result;
    }

    return value;
  }

  return 'json:' + JSON.stringify(normalize(JSON.parse(body)));
}

async function digest(value) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Secure mutation protection is unavailable.');
  }

  const bytes = new TextEncoder().encode(value);
  const result = await globalThis.crypto.subtle.digest('SHA-256', bytes);

  return Array.from(new Uint8Array(result))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
}

function createKey() {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('Secure mutation key generation is unavailable.');
  }

  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);

  return Array.from(bytes)
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function prepareAdminMutation(
  url,
  options,
  apiBase,
  storage
) {
  const method = String(options.method || 'GET').toUpperCase();

  if (!isAdminMutation(url, method, apiBase)) {
    return null;
  }

  return prepareMutation(
    url,
    options,
    apiBase,
    storage,
    canonicalMutationBody
  );
}

async function prepareMutation(
  url,
  options,
  apiBase,
  storage,
  fingerprintBody
) {
  const method = String(options.method || 'GET').toUpperCase();

  const session = captureMutationSession(options.headers);

  if (!session) {
    throw new Error('An authorized administrator session is required.');
  }

  const headers = new Headers(options.headers);

  if (headers.has('Idempotency-Key')) {
    throw new Error('Unexpected caller-supplied mutation key.');
  }

  const fingerprint = await digest(JSON.stringify([
    session.userId,
    session.sessionId,
    method,
    new URL(url, apiBase).href,
    await fingerprintBody(options.body)
  ]));

  if (!session.isCurrent()) {
    throw new Error('Administrator session changed.');
  }

  if (options.signal?.aborted) {
    throw new Error('Mutation request cancelled.');
  }

  const registry = storage || globalThis.sessionStorage;
  const slot = 'dgate_admin_mutation_v1_' + fingerprint;

  if (!registry) {
    throw new Error('Safe mutation retry storage is unavailable.');
  }

  if (active.has(slot)) {
    throw new Error('This operation is already in progress.');
  }

  let key = registry.getItem(slot);

  if (key !== null && !/^[a-f0-9]{48}$/.test(key)) {
    throw new Error('Invalid stored mutation identity.');
  }

  if (key === null) {
    key = createKey();
    registry.setItem(slot, key);
  }

  headers.set('Idempotency-Key', key);

  active.add(slot);

  let released = false;

  return {
    headers,
    isCurrent: session.isCurrent,

    confirm() {
      if (!released && registry.getItem(slot) === key) {
        registry.removeItem(slot);
      }
    },

    release() {
      if (!released) {
        released = true;
        active.delete(slot);
      }
    }
  };
}


function isImageUploadEndpoint(url, apiBase) {
  const base = new URL(apiBase);
  const target = new URL(url, base);

  if (
    target.origin !== base.origin ||
    target.username ||
    target.password ||
    target.search ||
    target.hash
  ) {
    return false;
  }

  const prefix = base.pathname.replace(/\/+$/, '');
  const marker = prefix + '/admin/properties/';

  if (!target.pathname.startsWith(marker)) {
    return false;
  }

  return /^[1-9][0-9]*\/images$/.test(
    target.pathname.slice(marker.length)
  );
}

function snapshotImageFormData(formData) {
  if (!(formData instanceof FormData)) {
    throw new Error('Invalid image upload payload.');
  }

  const snapshot = new FormData();

  let fileCount = 0;
  let totalBytes = 0;

  const metadata = new Set();

  for (const [name, value] of formData.entries()) {
    if (name === 'images') {
      if (
        typeof value === 'string' ||
        typeof value.arrayBuffer !== 'function' ||
        !Number.isSafeInteger(value.size) ||
        value.size <= 0
      ) {
        throw new Error('Invalid image file content.');
      }

      fileCount += 1;
      totalBytes += value.size;

      // Preserve existing local image batch limits.
      if (
        fileCount > 10 ||
        value.size > 10 * 1024 * 1024 ||
        totalBytes > 100 * 1024 * 1024
      ) {
        throw new Error('Image upload exceeds the allowed batch size.');
      }

      snapshot.append(name, value, value.name);

    } else if (
      name === 'captions' ||
      name === 'alt_texts'
    ) {
      if (
        typeof value !== 'string' ||
        metadata.has(name) ||
        value.length > 100000
      ) {
        throw new Error('Invalid image metadata.');
      }

      const parsed = JSON.parse(value);

      if (
        !Array.isArray(parsed) ||
        parsed.some(item => typeof item !== 'string')
      ) {
        throw new Error('Invalid image metadata.');
      }

      metadata.add(name);
      snapshot.append(name, value);

    } else {
      throw new Error('Unexpected image upload field.');
    }
  }

  if (fileCount === 0) {
    throw new Error('At least one image is required.');
  }

  for (const field of ['captions', 'alt_texts']) {
    if (
      !metadata.has(field) ||
      JSON.parse(snapshot.get(field)).length !== fileCount
    ) {
      throw new Error('Image metadata does not match the file batch.');
    }
  }

  return snapshot;
}

export async function fingerprintImageFormData(formData) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Secure image fingerprinting is unavailable.');
  }

  const entries = [];

  for (const [name, value] of formData.entries()) {
    if (typeof value === 'string') {
      entries.push([
        'metadata',
        name,
        value
      ]);

    } else {
      const bytes = await value.arrayBuffer();

      const hash = await globalThis.crypto.subtle.digest(
        'SHA-256',
        bytes
      );

      const checksum = Array.from(new Uint8Array(hash))
        .map(byte => byte.toString(16).padStart(2, '0'))
        .join('');

      entries.push([
        'file',
        name,
        value.name,
        value.type,
        value.size,
        checksum
      ]);
    }
  }

  return 'multipart:' + JSON.stringify(entries);
}

export async function prepareImageUploadMutation(
  url,
  headers,
  formData,
  apiBase,
  storage
) {
  if (!isImageUploadEndpoint(url, apiBase)) {
    throw new Error('Untrusted image upload endpoint.');
  }

  const snapshot = snapshotImageFormData(formData);

  const mutation = await prepareMutation(
    url,
    {
      method: 'POST',
      headers,
      body: snapshot
    },
    apiBase,
    storage,
    fingerprintImageFormData
  );

  return {
    ...mutation,
    formData: snapshot
  };
}
