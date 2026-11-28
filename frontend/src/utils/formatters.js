/**
 * Formats property price into Indian currency format (Lakhs / Crores).
 * @param {number|string} price - Numeric or string price
 * @param {'sale'|'rent'} [listingType='sale'] - Listing type to add /mo if rent
 * @returns {string} - Formatted price string (e.g. ₹1.45 Cr, ₹75 L, ₹45,000/mo)
 */
export function formatPrice(price, listingType = 'sale') {
  if (price === undefined || price === null || price === '') {
    return 'Price on Request';
  }

  const num = typeof price === 'string' ? parseFloat(price) : Number(price);

  if (Number.isNaN(num) || num <= 0) {
    return 'Price on Request';
  }

  const suffix = listingType === 'rent' ? '/mo' : '';

  // 1 Crore = 10,000,000
  if (num >= 10000000) {
    const inCrores = num / 10000000;
    return `₹${inCrores.toFixed(2).replace(/\.00$/, '')} Cr${suffix}`;
  }

  // 1 Lakh = 100,000
  if (num >= 100000) {
    const inLakhs = num / 100000;
    return `₹${inLakhs.toFixed(2).replace(/\.00$/, '')} L${suffix}`;
  }

  // Standard thousands
  return `₹${num.toLocaleString('en-IN')}${suffix}`;
}

/**
 * Formats property area with units.
 * @param {number|string} area
 * @param {string} [unit='sqft']
 * @returns {string}
 */
export function formatArea(area, unit = 'sqft') {
  if (!area) return 'N/A';
  const num = typeof area === 'string' ? parseFloat(area) : Number(area);
  if (Number.isNaN(num)) return `${area} ${unit}`;

  const unitMap = {
    sqft: 'sq.ft',
    sqm: 'sq.m',
    acre: 'Acres',
    gunta: 'Guntas',
  };

  const label = unitMap[unit] || unit;
  return `${num.toLocaleString('en-IN')} ${label}`;
}

/**
 * Formats BHK configurations and bedroom counters into clean display tags.
 * Supports multi-BHK configurations joined with " + " (e.g., "2 BHK + 3 BHK").
 *
 * @param {number|string|string[]} bedroomsOrConfigs
 * @param {string[]|string} [bhkConfigsOrPropertyType]
 * @param {string} [propertyTypeFallback]
 * @returns {string}
 */
export function formatBhk(bedroomsOrConfigs, bhkConfigsOrPropertyType, propertyTypeFallback) {
  // Case 1: First argument is an array of BHK configurations: ['1 BHK', '2 BHK']
  if (Array.isArray(bedroomsOrConfigs) && bedroomsOrConfigs.length > 0) {
    return bedroomsOrConfigs.join(' + ');
  }

  // Case 2: Second argument is an array of BHK configurations: formatBhk(bedrooms, bhkConfigs)
  if (Array.isArray(bhkConfigsOrPropertyType) && bhkConfigsOrPropertyType.length > 0) {
    return bhkConfigsOrPropertyType.join(' + ');
  }

  // Case 3: Single numeric or string bedroom value: formatBhk(3)
  if (bedroomsOrConfigs != null && bedroomsOrConfigs !== '' && bedroomsOrConfigs !== 0) {
    const str = String(bedroomsOrConfigs).trim();
    return str.toLowerCase().endsWith('bhk') || str.toLowerCase().endsWith('rk')
      ? str
      : `${str} BHK`;
  }

  // Fallback to property type string if provided
  const propType =
    typeof bhkConfigsOrPropertyType === 'string'
      ? bhkConfigsOrPropertyType
      : propertyTypeFallback;

  return propType || 'Property';
}

/**
 * Formats a price or price range into clean Indian currency format.
 * E.g., formatPriceRange(4500000, 6500000) => "₹45 L - ₹65 L"
 * If showStartingFrom is true and only minPrice is present: "Starting from ₹45 L"
 *
 * @param {number|string} minPrice
 * @param {number|string} [maxPrice]
 * @param {'sale'|'rent'} [listingType='sale']
 * @param {boolean} [showStartingFrom=false]
 * @returns {string}
 */
export function formatPriceRange(minPrice, maxPrice, listingType = 'sale', showStartingFrom = false) {
  const minValid = minPrice !== undefined && minPrice !== null && minPrice !== '' && !Number.isNaN(Number(minPrice)) && Number(minPrice) > 0;
  const maxValid = maxPrice !== undefined && maxPrice !== null && maxPrice !== '' && !Number.isNaN(Number(maxPrice)) && Number(maxPrice) > 0;

  if (!minValid && !maxValid) {
    return 'Price on Request';
  }

  if (minValid && maxValid && Number(maxPrice) > Number(minPrice)) {
    return `${formatPrice(minPrice, listingType)} - ${formatPrice(maxPrice, listingType)}`;
  }

  const baseFormatted = formatPrice(minValid ? minPrice : maxPrice, listingType);
  return showStartingFrom ? `Starting from ${baseFormatted}` : baseFormatted;
}

/**
 * Formats an area or area range with units.
 * E.g., formatAreaRange(600, 750, 'sqft') => "600 - 750 sq.ft"
 *
 * @param {number|string} minArea
 * @param {number|string} [maxArea]
 * @param {string} [unit='sqft']
 * @returns {string}
 */
export function formatAreaRange(minArea, maxArea, unit = 'sqft') {
  const minValid = minArea !== undefined && minArea !== null && minArea !== '' && !Number.isNaN(Number(minArea)) && Number(minArea) > 0;
  const maxValid = maxArea !== undefined && maxArea !== null && maxArea !== '' && !Number.isNaN(Number(maxArea)) && Number(maxArea) > 0;

  const unitMap = {
    sqft: 'sq.ft',
    sqm: 'sq.m',
    acre: 'Acres',
    gunta: 'Guntas',
  };
  const label = unitMap[unit] || unit;

  if (!minValid && !maxValid) {
    return 'N/A';
  }

  if (minValid && maxValid && Number(maxArea) > Number(minArea)) {
    return `${Number(minArea).toLocaleString('en-IN')} - ${Number(maxArea).toLocaleString('en-IN')} ${label}`;
  }

  const val = Number(minValid ? minArea : maxArea);
  return `${val.toLocaleString('en-IN')} ${label}`;
}
