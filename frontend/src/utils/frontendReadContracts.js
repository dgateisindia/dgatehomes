
function invalid(message) {
  const error = new Error(message);
  error.name = 'ApiContractError';
  error.code = 'INVALID_ENDPOINT_RESPONSE';
  return error;
}

function isRecord(value) {
  return !!value &&
    typeof value === 'object' &&
    !Array.isArray(value);
}

function validId(value) {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value > 0
  ) || (
    typeof value === 'string' &&
    /^[1-9][0-9]*$/.test(value)
  );
}

export function requireCollection(response, label) {
  if (
    !isRecord(response) ||
    response.success !== true ||
    !Array.isArray(response.data)
  ) {
    throw invalid('Invalid ' + label + ' response.');
  }

  for (const item of response.data) {
    if (!isRecord(item)) {
      throw invalid('Invalid ' + label + ' record.');
    }
  }

  return response.data;
}

export function validateAmenities(response) {
  const records = requireCollection(response, 'amenities');
  const ids = new Set();

  for (const item of records) {
    if (
      !validId(item.id) ||
      typeof item.name !== 'string' ||
      !item.name.trim() ||
      ids.has(String(item.id))
    ) {
      throw invalid('Invalid amenity record.');
    }

    ids.add(String(item.id));
  }

  return records;
}

export function validatePropertyDetail(response, slug) {
  if (
    !isRecord(response) ||
    response.success !== true ||
    !isRecord(response.data)
  ) {
    throw invalid('Invalid property detail response.');
  }

  const data = response.data;
  const property = data.property;

  if (
    !isRecord(property) ||
    !validId(property.id) ||
    typeof property.title !== 'string' ||
    !property.title.trim() ||
    property.slug !== slug ||
    property.status !== 'published'
  ) {
    throw invalid('Invalid property identity.');
  }

  for (const field of [
    'images',
    'videos',
    'amenities',
    'tags',
    'configurations'
  ]) {
    if (
      !Array.isArray(data[field]) ||
      data[field].some(item => !isRecord(item))
    ) {
      throw invalid('Invalid property ' + field + '.');
    }
  }

  for (const field of ['project', 'unitType']) {
    if (
      data[field] !== null &&
      !isRecord(data[field])
    ) {
      throw invalid('Invalid property ' + field + '.');
    }
  }

  return response;
}

export function propertyDetailError(error) {
  if (error?.status === 404) {
    return {
      kind: 'not-found',
      title: 'Property Not Found',
      message: 'The requested property is no longer available.'
    };
  }

  return {
    kind: 'unavailable',
    title: 'Unable to Load Property',
    message: 'Please check your connection or try again shortly.'
  };
}

// Share concurrent public reads only.
// No persisted cache and no authentication information stored.
export function createSharedRead() {
  const pending = new Map();

  return function sharedRead(key, loader) {
    if (pending.has(key)) {
      return pending.get(key);
    }

    const request = Promise.resolve()
      .then(loader)
      .finally(() => {
        if (pending.get(key) === request) {
          pending.delete(key);
        }
      });

    pending.set(key, request);

    return request;
  };
}

export const sharedPublicRead = createSharedRead();
