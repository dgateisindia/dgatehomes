
import {
  ENABLE_RENT_LISTINGS,
  DEFAULT_PUBLIC_LISTING_TYPE
} from '../config/listingModes.js';

export function normalizeListingType(value, rentEnabled = ENABLE_RENT_LISTINGS) {
  const normalized = typeof value === 'string'
    ? value.trim().toLowerCase()
    : '';

  if (rentEnabled && normalized === 'rent') {
    return 'rent';
  }

  return DEFAULT_PUBLIC_LISTING_TYPE;
}

export function normalizeListingFilters(filters = {}, rentEnabled = ENABLE_RENT_LISTINGS) {
  return {
    ...filters,
    listing_type: normalizeListingType(filters.listing_type, rentEnabled)
  };
}

export function normalizeBhkFilter(value) {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return '';
  }

  const text = String(value).trim().toUpperCase().replace(/\s+/g, ' ');

  const allowed = [
    '1 RK',
    '1 BHK',
    '2 BHK',
    '2.5 BHK',
    '3 BHK',
    '3.5 BHK',
    '4 BHK',
    '5+ BHK'
  ];

  if (allowed.includes(text)) {
    return text;
  }

  if (text === '2.5' || text === '3.5' || text === '5+') {
    return text + ' BHK';
  }

  if (/^\d+$/.test(text)) {
    const number = Number(text);

    if (Number.isSafeInteger(number) && number <= 65535) {
      return String(number);
    }
  }

  return '';
}

export function validatePublicPropertyTypes(response) {
  if (
    !response ||
    response.success !== true ||
    !Array.isArray(response.data)
  ) {
    throw new Error('Unable to load property categories. Please try again.');
  }

  const seen = new Set();

  return response.data.map(item => {
    if (!item || typeof item !== 'object') {
      throw new Error('Invalid property category response.');
    }

    const id = typeof item.id === 'number' || typeof item.id === 'string'
      ? String(item.id)
      : '';

    if (
      !/^[1-9]\d*$/.test(id) ||
      !Number.isSafeInteger(Number(id)) ||
      typeof item.name !== 'string' ||
      !item.name.trim() ||
      seen.has(id)
    ) {
      throw new Error('Invalid property category response.');
    }

    if (
      Object.hasOwn(item, 'is_active') &&
      ![true, 1, '1', 'true'].includes(item.is_active)
    ) {
      throw new Error('Inactive category returned by public API.');
    }

    seen.add(id);

    return item;
  });
}

export function findPublicPropertyType(types, slug) {
  if (!Array.isArray(types)) return null;

  return types.find(item =>
    typeof item.slug === 'string' &&
    item.slug.toLowerCase() === String(slug).toLowerCase()
  ) || null;
}
