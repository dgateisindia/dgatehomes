
import {
  formatPrice,
  formatPriceRange,
  formatArea,
  formatAreaRange,
  formatBhk
} from './formatters.js';

import { summarizeConfigurations } from './configurationSummary.js';

function numeric(value) {
  if (
    value === null ||
    value === undefined ||
    !['number', 'string'].includes(typeof value) ||
    String(value).trim() === ''
  ) {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number) && number >= 0
    ? number
    : null;
}

function positive(value) {
  const number = numeric(value);
  return number !== null && number > 0 ? number : null;
}

function priceLabel(value, listingType) {
  if (value === 0) {
    return formatPrice(1, listingType).replace('1', '0');
  }

  return formatPrice(value, listingType);
}

function priceRange(min, max, listingType) {
  if (min === null) {
    return 'Price on Request';
  }

  if (min === 0) {
    return max !== null && max > min
      ? priceLabel(min, listingType) + ' - ' + priceLabel(max, listingType)
      : priceLabel(min, listingType);
  }

  return formatPriceRange(min, max, listingType);
}

export function getPropertyCardSummary(property = {}, listingType = 'sale') {
  const all = Array.isArray(property.configurations)
    ? property.configurations
    : [];

  const hasProjection = Object.hasOwn(property, 'matched_price');

  const configured =
    property.price_match_scope === 'configuration' ||
    all.length > 0;

  const configurations = configured
    ? (
        hasProjection
          ? (
              Array.isArray(property.matched_configurations)
                ? property.matched_configurations
                : []
            )
          : all
      )
    : [];

  const unit = property.area_unit || 'sqft';

  const areaSummary = summarizeConfigurations(configurations, unit);

  const starts = configurations
    .map(item => numeric(item.price))
    .filter(value => value !== null);

  const ends = configurations
    .filter(item => numeric(item.price) !== null)
    .map(item => numeric(item.max_price) ?? numeric(item.price));

  const minPrice = hasProjection
    ? numeric(property.matched_price)
    : (
        configured
          ? (starts.length ? Math.min(...starts) : null)
          : numeric(property.price)
      );

  const maxPrice = hasProjection
    ? numeric(property.matched_max_price)
    : (
        configured
          ? (ends.length ? Math.max(...ends) : null)
          : minPrice
      );

  const bhks = configured
    ? [
        ...new Set(
          configurations
            .map(item => item.bhk_type)
            .filter(value => typeof value === 'string' && value.trim())
        )
      ]
    : (
        Array.isArray(property.bhk_configurations)
          ? property.bhk_configurations
          : []
      );

  const bedrooms = configured ? null : numeric(property.bedrooms);

  const baths = configurations.map(item => numeric(item.bathrooms));

  let displayBathrooms = 'N/A';

  if (configured) {
    if (
      baths.length > 0 &&
      baths.every(value => value !== null)
    ) {
      const min = Math.min(...baths);
      const max = Math.max(...baths);

      displayBathrooms = min === max
        ? String(min)
        : String(min) + ' - ' + String(max);
    }
  } else {
    const bathroomCount = numeric(property.bathrooms);
    if (bathroomCount !== null) {
      displayBathrooms = String(bathroomCount);
    }
  }

  const minArea = configured
    ? areaSummary.minArea
    : positive(property.area);

  const maxArea = configured
    ? areaSummary.maxArea
    : minArea;

  const displayArea = minArea === null
    ? 'N/A'
    : (
        maxArea !== null && maxArea > minArea
          ? formatAreaRange(minArea, maxArea, unit)
          : formatArea(minArea, unit)
      );

  return {
    configurations,
    configured,
    minPrice,
    maxPrice,
    bedrooms,
    bhks,
    minArea,
    maxArea,
    displayPrice: priceRange(minPrice, maxPrice, listingType),
    displayBhk: formatBhk(bedrooms, bhks),
    displayBathrooms,
    displayArea
  };
}
