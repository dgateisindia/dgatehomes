'use strict';

const ALLOWED_SORT_VALUES = [
  'newest',
  'price_asc',
  'price_desc'
];

const ALLOWED_LISTING_TYPES = [
  'sale',
  'rent'
];

const ALLOWED_BHK_VALUES = [
  '1 RK',
  '1 BHK',
  '2 BHK',
  '2.5 BHK',
  '3 BHK',
  '3.5 BHK',
  '4 BHK',
  '5+ BHK'
];

const MAX_OFFSET = 100000;
const MAX_PRICE = 9999999999999.99;

function validatePropertyQueryParams(query) {
  const errors = [];
  const filters = {};

  const pagination = {
    page: 1,
    limit: 12,
    offset: 0
  };

  let sort = 'newest';

  if (
    !query ||
    typeof query !== 'object' ||
    Array.isArray(query)
  ) {
    return {
      isValid: false,
      errors: ['Invalid query parameters']
    };
  }

  function scalar(name, allowNumber = false) {
    const value = query[name];

    if (
      value === undefined ||
      value === ''
    ) {
      return undefined;
    }

    if (
      typeof value !== 'string' &&
      !(allowNumber && typeof value === 'number')
    ) {
      errors.push(name + ' must be a single value');
      return undefined;
    }

    if (
      typeof value === 'number' &&
      !Number.isFinite(value)
    ) {
      errors.push(name + ' must be finite');
      return undefined;
    }

    const raw = String(value);

    if (/[\x00-\x1f\x7f]/.test(raw)) {
      errors.push(name + ' contains invalid characters');
      return undefined;
    }

    return raw.trim() || undefined;
  }

  function integer(name, minimum, maximum) {
    const value = scalar(name, true);

    if (value === undefined) {
      return undefined;
    }

    if (!/^(0|[1-9]\d*)$/.test(value)) {
      errors.push(name + ' must be an integer');
      return undefined;
    }

    const number = Number(value);

    if (
      !Number.isSafeInteger(number) ||
      number < minimum ||
      number > maximum
    ) {
      errors.push(
        name + ' must be between ' +
        minimum + ' and ' + maximum
      );

      return undefined;
    }

    return number;
  }

  function price(name) {
    const value = scalar(name, true);

    if (value === undefined) {
      return undefined;
    }

    if (!/^\d{1,13}(?:\.\d{1,2})?$/.test(value)) {
      errors.push(
        name + ' must be a non-negative price with at most two decimal places'
      );

      return undefined;
    }

    const number = Number(value);

    if (
      !Number.isFinite(number) ||
      number > MAX_PRICE
    ) {
      errors.push(
        name + ' exceeds the supported price range'
      );

      return undefined;
    }

    return number;
  }

  const page = integer(
    'page',
    1,
    Number.MAX_SAFE_INTEGER
  );

  const limit = integer('limit', 1, 50);

  if (page !== undefined) {
    pagination.page = page;
  }

  if (limit !== undefined) {
    pagination.limit = limit;
  }

  pagination.offset =
    (pagination.page - 1) *
    pagination.limit;

  if (
    !Number.isSafeInteger(pagination.offset) ||
    pagination.offset > MAX_OFFSET
  ) {
    errors.push(
      'Requested page exceeds the supported pagination range'
    );
  }

  const sortValue = scalar('sort');

  if (sortValue !== undefined) {
    const normalized = sortValue.toLowerCase();

    if (!ALLOWED_SORT_VALUES.includes(normalized)) {
      errors.push(
        'sort must be one of: ' +
        ALLOWED_SORT_VALUES.join(', ')
      );
    } else {
      sort = normalized;
    }
  }

  const location = scalar('location');

  if (location !== undefined) {
    if (location.length > 150) {
      errors.push(
        'location filter must not exceed 150 characters'
      );
    } else {
      filters.location = location;
    }
  }

  const typeId = integer(
    'property_type_id',
    1,
    Number.MAX_SAFE_INTEGER
  );

  if (typeId !== undefined) {
    filters.property_type_id = typeId;
  }

  const listingType = scalar('listing_type');

  if (listingType !== undefined) {
    const normalized =
      listingType.toLowerCase();

    if (
      !ALLOWED_LISTING_TYPES.includes(normalized)
    ) {
      errors.push(
        'listing_type must be either sale or rent'
      );
    } else {
      filters.listing_type = normalized;
    }
  }

  const minPrice = price('min_price');
  const maxPrice = price('max_price');

  if (minPrice !== undefined) {
    filters.min_price = minPrice;
  }

  if (maxPrice !== undefined) {
    filters.max_price = maxPrice;
  }

  if (
    minPrice !== undefined &&
    maxPrice !== undefined &&
    minPrice > maxPrice
  ) {
    errors.push(
      'min_price cannot be greater than max_price'
    );
  }

  const bedrooms = scalar('bedrooms', true);

  if (bedrooms !== undefined) {
    const normalized = bedrooms
      .toUpperCase()
      .replace(/ +/g, ' ');

    const canonical =
      normalized.replace(
        /^(\d+(?:\.5)?\+?)(BHK|RK)$/,
        '$1 $2'
      );

    if (
      ALLOWED_BHK_VALUES.includes(canonical)
    ) {
      filters.bedrooms = canonical;
    } else if (
      /^(0|[1-9]\d{0,4})$/.test(canonical) &&
      Number(canonical) <= 65535
    ) {
      filters.bedrooms = canonical;
    } else if (/^[23]\.5$/.test(canonical)) {
      filters.bedrooms = canonical + ' BHK';
    } else if (canonical === '5+') {
      filters.bedrooms = '5+ BHK';
    } else {
      errors.push(
        'bedrooms must be a valid BHK configuration or bedroom count'
      );
    }
  }

  const bathrooms = integer(
    'bathrooms',
    0,
    65535
  );

  if (bathrooms !== undefined) {
    filters.bathrooms = bathrooms;
  }

  if (
    typeof query.featured === 'boolean'
  ) {
    filters.featured = query.featured;
  } else {
    const featured = scalar(
      'featured',
      true
    );

    if (featured !== undefined) {
      const normalized =
        featured.toLowerCase();

      if (
        normalized === 'true' ||
        normalized === '1'
      ) {
        filters.featured = true;
      } else if (
        normalized === 'false' ||
        normalized === '0'
      ) {
        filters.featured = false;
      } else {
        errors.push(
          'featured must be true, false, 1 or 0'
        );
      }
    }
  }

  if (errors.length > 0) {
    return {
      isValid: false,
      errors
    };
  }

  return {
    isValid: true,
    data: {
      filters,
      pagination,
      sort
    }
  };
}

module.exports = {
  validatePropertyQueryParams,
  ALLOWED_SORT_VALUES,
  ALLOWED_LISTING_TYPES,
  ALLOWED_BHK_VALUES
};
