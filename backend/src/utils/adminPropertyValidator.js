const ALLOWED_ADMIN_SORT_VALUES = ['newest', 'oldest', 'price_asc', 'price_desc', 'updated_desc'];
const ALLOWED_STATUSES = ['draft', 'published', 'archived'];
const ALLOWED_LISTING_TYPES = ['sale', 'rent'];
const ALLOWED_AREA_UNITS = ['sqft', 'sqm', 'acre', 'gunta'];
const ALLOWED_BHK_TYPES = ['1 RK', '1 BHK', '2 BHK', '2.5 BHK', '3 BHK', '3.5 BHK', '4 BHK', '5+ BHK'];

/**
 * Validates and sanitizes query parameters for GET /api/admin/properties.
 *
 * @param {Record<string, any>} query
 * @returns {{ isValid: boolean, errors?: string[], data?: Object }}
 */
function validateAdminPropertyListQuery(query = {}) {
  const errors = [];
  const filters = {};
  const pagination = {
    page: 1,
    limit: 12,
    offset: 0,
  };
  let sort = 'newest';

  // 1. Page
  if (query.page !== undefined && query.page !== '') {
    const parsedPage = Number(query.page);
    if (!Number.isInteger(parsedPage) || parsedPage < 1) {
      errors.push('page must be an integer greater than or equal to 1');
    } else {
      pagination.page = parsedPage;
    }
  }

  // 2. Limit (1..50, default 12)
  if (query.limit !== undefined && query.limit !== '') {
    const parsedLimit = Number(query.limit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
      errors.push('limit must be an integer between 1 and 50');
    } else {
      pagination.limit = parsedLimit;
    }
  }

  pagination.offset = (pagination.page - 1) * pagination.limit;

  // 3. Sort
  if (query.sort !== undefined && query.sort !== '') {
    const sortVal = String(query.sort).toLowerCase().trim();
    if (!ALLOWED_ADMIN_SORT_VALUES.includes(sortVal)) {
      errors.push(`sort must be one of: ${ALLOWED_ADMIN_SORT_VALUES.join(', ')}`);
    } else {
      sort = sortVal;
    }
  }

  // 4. Search (title or location)
  if (query.search !== undefined && query.search !== '') {
    const searchStr = String(query.search).trim();
    if (searchStr.length > 200) {
      errors.push('search query must not exceed 200 characters');
    } else if (searchStr.length > 0) {
      filters.search = searchStr;
    }
  }

  // 5. Status ('draft' | 'published' | 'archived')
  if (query.status !== undefined && query.status !== '') {
    const statusStr = String(query.status).toLowerCase().trim();
    if (!ALLOWED_STATUSES.includes(statusStr)) {
      errors.push(`status must be one of: ${ALLOWED_STATUSES.join(', ')}`);
    } else {
      filters.status = statusStr;
    }
  }

  // 6. property_type_id
  if (query.property_type_id !== undefined && query.property_type_id !== '') {
    const ptId = Number(query.property_type_id);
    if (!Number.isInteger(ptId) || ptId < 1) {
      errors.push('property_type_id must be a positive integer');
    } else {
      filters.property_type_id = ptId;
    }
  }

  // 7. listing_type ('sale' | 'rent')
  if (query.listing_type !== undefined && query.listing_type !== '') {
    const lt = String(query.listing_type).toLowerCase().trim();
    if (!ALLOWED_LISTING_TYPES.includes(lt)) {
      errors.push("listing_type must be either 'sale' or 'rent'");
    } else {
      filters.listing_type = lt;
    }
  }

  // 8. featured
  if (query.featured !== undefined && query.featured !== '') {
    const featStr = String(query.featured).toLowerCase().trim();
    if (featStr === 'true' || featStr === '1') {
      filters.featured = 1;
    } else if (featStr === 'false' || featStr === '0') {
      filters.featured = 0;
    } else {
      errors.push('featured must be a boolean (true/false or 1/0)');
    }
  }

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    data: {
      filters,
      pagination,
      sort,
    },
  };
}

/**
 * Helper to validate YYYY-MM-DD date string or ISO date string.
 */
function parseOptionalDate(val, fieldName, errors, isDateTime = false) {
  if (val === undefined || val === null || String(val).trim() === '') {
    return null;
  }

  const str = String(val).trim();
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) {
    errors.push(`${fieldName} must be a valid date`);
    return null;
  }

  if (isDateTime) {
    // Format as YYYY-MM-DD HH:MM:SS for MySQL DATETIME
    return parsed.toISOString().slice(0, 19).replace('T', ' ');
  }

  // Format as YYYY-MM-DD for MySQL DATE
  return parsed.toISOString().slice(0, 10);
}

/**
 * Validates and sanitizes request body for POST /api/admin/properties and PUT /api/admin/properties/:id.
 *
 * @param {Record<string, any>} body
 * @returns {{ isValid: boolean, errors?: string[], data?: Object }}
 */


const AREA_FACTORS = {
    sqft: 1,
    sqm: 1 / 0.09290304,
    acre: 43560,
    gunta: 1089
};

function summarizeConfigurations(configs, unit = 'sqft') {

    const number = (v, min) => {
        if (
            v === null ||
            v === undefined ||
            (typeof v === 'string' && v.trim() === '')
        ) return null;

        if (!['number', 'string'].includes(typeof v)) {
            return null;
        }

        const n = Number(v);

        return Number.isFinite(n) && n >= min
            ? n
            : null;
    };

    const area = (v, from) => {
        const n = number(v, 0.01);

        if (
            n === null ||
            !Object.hasOwn(AREA_FACTORS, from) ||
            !Object.hasOwn(AREA_FACTORS, unit)
        ) return null;

        return n * AREA_FACTORS[from] / AREA_FACTORS[unit];
    };

    const values = fn => configs
        .map(fn)
        .filter(v => v !== null);

    const min = a => a.length
        ? Math.min(...a)
        : null;

    const max = a => a.length
        ? Math.max(...a)
        : null;

    const round = n => n === null
        ? null
        : Number(n.toFixed(2));

    const prices = values(
        c => number(c.price, 0.01)
    );

    const maxPrices = values(
        c => number(c.max_price, 0.01)
            ?? number(c.price, 0.01)
    );

    const minAreas = values(
        c => area(c.min_area, c.area_unit || unit)
    );

    const maxAreas = values(
        c => area(c.max_area, c.area_unit || unit)
            ?? area(c.min_area, c.area_unit || unit)
    );

    const baths = values(
        c => number(c.bathrooms, 0)
    );

    const units = values(
        c => number(c.units_available, 0)
    );

    return {
        minPrice: min(prices),
        maxPrice: max(maxPrices),
        minArea: round(min(minAreas)),
        maxArea: round(max(maxAreas)),
        minBath: min(baths),
        unitsKnown: units.length,

        totalUnits:
            configs.length &&
            units.length === configs.length
                ? units.reduce((a, b) => a + b, 0)
                : null
    };
}


function validatePropertyNumericFields(body, errors) {
    const moneyMax = 9999999999999.99;
    const areaMax = 9999999999.99;
    const unitsMax = 4294967295;

    function check(value, field, min, max, decimals = 0) {

        if (
            value === null ||
            value === undefined ||
            (
                typeof value === 'string' &&
                value.trim() === ''
            )
        ) {
            return;
        }

        const text =
            typeof value === 'string'
                ? value.trim()
                : String(value);

        const pattern =
            decimals === 2
                ? /^[0-9]+(?:\.[0-9]{1,2})?$/
                : /^[0-9]+$/;

        if (
            !['number', 'string'].includes(typeof value) ||
            !pattern.test(text) ||
            !Number.isFinite(Number(text)) ||
            Number(text) < min ||
            Number(text) > max
        ) {
            errors.push(
                field + ' must be a valid number within supported limits'
            );
        }
    }

    // Property-level validation.

    check(body.price, 'price', 0.01, moneyMax, 2);
    check(body.price_per_sqft, 'price_per_sqft', 0.01, moneyMax, 2);
    if (body.show_price_per_sqft !== undefined && typeof body.show_price_per_sqft !== 'boolean') {
      errors.push('show_price_per_sqft must be a boolean');
    }
    if (body.show_price_per_sqft === true && (body.price_per_sqft == null || String(body.price_per_sqft).trim() === '')) {
      errors.push('price_per_sqft is required when display is enabled');
    }
    check(body.area, 'area', 0.01, areaMax, 2);
    check(body.bedrooms, 'bedrooms', 0, 100);
    check(body.bathrooms, 'bathrooms', 0, 100);
    check(body.units_available, 'units_available', 0, unitsMax);

    // Foreign-key identifiers.

    for (const key of [
        'property_type_id',
        'project_id',
        'project_unit_type_id'
    ]) {
        check(
            body[key],
            key,
            1,
            Number.MAX_SAFE_INTEGER
        );
    }

    // Relationship IDs.

    for (const key of ['amenity_ids', 'tag_ids']) {

        if (!Array.isArray(body[key])) continue;

        body[key].forEach((value, index) => {

            if (
                value === null ||
                value === undefined ||
                (
                    typeof value === 'string' &&
                    value.trim() === ''
                )
            ) {
                errors.push(
                    key + '[' + index + '] must be a positive integer'
                );
            } else {
                check(
                    value,
                    key + '[' + index + ']',
                    1,
                    Number.MAX_SAFE_INTEGER
                );
            }

        });
    }

    // BHK-level validation.

    if (Array.isArray(body.configurations)) {

        for (const [i, config] of body.configurations.entries()) {

            if (!config || typeof config !== 'object') {
                continue;
            }

            const prefix = 'configurations[' + i + '].';

            check(
                config.price,
                prefix + 'price',
                0.01,
                moneyMax,
                2
            );

            check(
                config.max_price,
                prefix + 'max_price',
                0.01,
                moneyMax,
                2
            );

            check(
                config.min_area,
                prefix + 'min_area',
                0.01,
                areaMax,
                2
            );

            check(
                config.max_area,
                prefix + 'max_area',
                0.01,
                areaMax,
                2
            );

            check(
                config.bathrooms,
                prefix + 'bathrooms',
                0,
                50
            );

            check(
                config.units_available,
                prefix + 'units_available',
                0,
                unitsMax
            );
        }
    }
}

function validateAdminPropertyPayload(body = {}) {
  const errors = [];

  if (!body || typeof body !== 'object') {
    return { isValid: false, errors: ['Invalid request body'] };
  }

  validatePropertyNumericFields(body, errors);

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  // 1. Title
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title) {
    errors.push('title is required');
  } else if (title.length < 3 || title.length > 200) {
    errors.push('title must be between 3 and 200 characters');
  }

  // 2. Description
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (!description) {
    errors.push('description is required');
  } else if (description.length < 10) {
    errors.push('description must be at least 10 characters');
  }

  // 3. Price
  let price = body.price !== undefined && body.price !== '' ? Number(body.price) : NaN;

  // 4. Location
  const location = typeof body.location === 'string' ? body.location.trim() : '';
  if (!location) {
    errors.push('location is required');
  } else if (location.length > 150) {
    errors.push('location must not exceed 150 characters');
  }

  // 5. Address
  const address = typeof body.address === 'string' ? body.address.trim() : '';
  if (!address) {
    errors.push('address is required');
  } else if (address.length > 500) {
    errors.push('address must not exceed 500 characters');
  }

  // 6. property_type_id
  const propertyTypeId =
    body.property_type_id !== undefined && body.property_type_id !== ''
      ? Number(body.property_type_id)
      : NaN;
  if (!Number.isInteger(propertyTypeId) || propertyTypeId < 1) {
    errors.push('property_type_id is required and must be a valid positive integer');
  }

  // 7. listing_type
  const listingType =
    typeof body.listing_type === 'string' ? body.listing_type.toLowerCase().trim() : '';
  if (!ALLOWED_LISTING_TYPES.includes(listingType)) {
    errors.push("listing_type is required and must be either 'sale' or 'rent'");
  }

  // 8. configurations & bhk_configurations
  let configurations = [];
  let bhkConfigurations = [];

  if (body.configurations !== undefined && body.configurations !== null) {
    if (!Array.isArray(body.configurations)) {
      errors.push('configurations must be an array of objects');
    } else {
      const parsedList = [];
      const seenBhks = new Set();
      for (let i = 0; i < body.configurations.length; i++) {
        const item = body.configurations[i];
        if (!item || typeof item !== 'object') {
          errors.push(`configurations[${i}] must be an object`);
          continue;
        }
        const bhkType = String(item.bhk_type || '').trim();
        if (!ALLOWED_BHK_TYPES.includes(bhkType)) {
          errors.push(
            `configurations[${i}].bhk_type contains invalid value: "${bhkType}". Allowed values: ${ALLOWED_BHK_TYPES.join(', ')}`
          );
          continue;
        }
        if (seenBhks.has(bhkType)) {
          errors.push(`Duplicate configuration for BHK type: "${bhkType}"`);
          continue;
        }
        seenBhks.add(bhkType);

        // bathrooms
        let configBaths = null;
        if (item.bathrooms !== undefined && item.bathrooms !== null && String(item.bathrooms).trim() !== '') {
          const num = Number(item.bathrooms);
          if (!Number.isInteger(num) || num < 0 || num > 50) {
            errors.push(`configurations[${i}].bathrooms must be a non-negative integer`);
          } else {
            configBaths = num;
          }
        }

        // min_area
        let minArea = null;
        if (item.min_area !== undefined && item.min_area !== null && String(item.min_area).trim() !== '') {
          const num = Number(item.min_area);
          if (!Number.isFinite(num) || num <= 0) {
            errors.push(`configurations[${i}].min_area must be a positive number`);
          } else {
            minArea = num;
          }
        }

        // max_area
        let maxArea = null;
        if (item.max_area !== undefined && item.max_area !== null && String(item.max_area).trim() !== '') {
          const num = Number(item.max_area);
          if (!Number.isFinite(num) || num <= 0) {
            errors.push(`configurations[${i}].max_area must be a positive number`);
          } else if (minArea !== null && num < minArea) {
            errors.push(`configurations[${i}].max_area must be greater than or equal to min_area`);
          } else {
            maxArea = num;
          }
        }

        // area_unit
        let configAreaUnit = 'sqft';
        if (item.area_unit !== undefined && item.area_unit !== null && String(item.area_unit).trim() !== '') {
          const u = String(item.area_unit).toLowerCase().trim();
          if (!ALLOWED_AREA_UNITS.includes(u)) {
            errors.push(`configurations[${i}].area_unit must be one of: ${ALLOWED_AREA_UNITS.join(', ')}`);
          } else {
            configAreaUnit = u;
          }
        }

        // price (starting price)
        let configPrice = null;
        if (item.price !== undefined && item.price !== null && String(item.price).trim() !== '') {
          const num = Number(item.price);
          if (!Number.isFinite(num) || num <= 0) {
            errors.push(`configurations[${i}].price must be a positive number`);
          } else {
            configPrice = num;
          }
        }

        // max_price
        let maxPrice = null;
        if (item.max_price !== undefined && item.max_price !== null && String(item.max_price).trim() !== '') {
          const num = Number(item.max_price);
          if (!Number.isFinite(num) || num <= 0) {
            errors.push(`configurations[${i}].max_price must be a positive number`);
          } else if (configPrice !== null && num < configPrice) {
            errors.push(`configurations[${i}].max_price must be greater than or equal to price`);
          } else {
            maxPrice = num;
          }
        }

        // units_available
        let configUnits = null;
        if (item.units_available !== undefined && item.units_available !== null && String(item.units_available).trim() !== '') {
          const num = Number(item.units_available);
          if (!Number.isInteger(num) || num < 0) {
            errors.push(`configurations[${i}].units_available must be a non-negative integer`);
          } else {
            configUnits = num;
          }
        }

        // variant_name
        let variantName = null;
        if (item.variant_name !== undefined && item.variant_name !== null && String(item.variant_name).trim() !== '') {
          variantName = String(item.variant_name).trim().slice(0, 100);
        }

        parsedList.push({
          bhk_type: bhkType,
          bathrooms: configBaths,
          min_area: minArea,
          max_area: maxArea,
          area_unit: configAreaUnit,
          price: configPrice,
          max_price: maxPrice,
          units_available: configUnits,
          variant_name: variantName,
          sort_order: ALLOWED_BHK_TYPES.indexOf(bhkType),
        });
      }

      parsedList.sort((a, b) => a.sort_order - b.sort_order);
      configurations = parsedList;
      bhkConfigurations = parsedList.map((c) => c.bhk_type);
    }
  } else if (body.bhk_configurations !== undefined && body.bhk_configurations !== null) {
    if (!Array.isArray(body.bhk_configurations)) {
      errors.push('bhk_configurations must be an array of strings');
    } else {
      const parsedConfigs = [];
      for (const item of body.bhk_configurations) {
        const val = String(item).trim();
        if (!ALLOWED_BHK_TYPES.includes(val)) {
          errors.push(
            `bhk_configurations contains invalid value: "${val}". Allowed values: ${ALLOWED_BHK_TYPES.join(', ')}`
          );
          break;
        }
        if (!parsedConfigs.includes(val)) {
          parsedConfigs.push(val);
        }
      }
      parsedConfigs.sort((a, b) => ALLOWED_BHK_TYPES.indexOf(a) - ALLOWED_BHK_TYPES.indexOf(b));
      bhkConfigurations = parsedConfigs;
      configurations = parsedConfigs.map((bhk, idx) => ({
        bhk_type: bhk,
        bathrooms: null,
        min_area: null,
        max_area: null,
        area_unit: 'sqft',
        price: null,
        max_price: null,
        units_available: null,
        variant_name: null,
        sort_order: idx,
      }));
    }
  }

  // Derive starting price from configurations if top-level price is missing/invalid
  const validConfigPrices = configurations.map((c) => c.price).filter((p) => p !== null && p > 0);
  if (validConfigPrices.length > 0) {
    price = Math.min(...validConfigPrices);
  }

  if (!Number.isFinite(price) || price <= 0) {
    errors.push('price is required and must be a positive number');
  }

  // 8b. bedrooms (optional legacy integer count)
  let bedrooms = null;
  if (body.bedrooms !== undefined && body.bedrooms !== null && String(body.bedrooms).trim() !== '') {
    const parsed = Number(body.bedrooms);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100) {
      errors.push('bedrooms must be a non-negative integer');
    } else {
      bedrooms = parsed;
    }
  } else if (bhkConfigurations.length > 0) {
    // Derive fallback numeric bedroom integer from the lowest numeric configuration
    for (const bhk of bhkConfigurations) {
      const match = bhk.match(/^(\d+)/);
      if (match) {
        bedrooms = parseInt(match[1], 10);
        break;
      }
    }
  }

  // 9. bathrooms (optional)
  let bathrooms = null;
  if (body.bathrooms !== undefined && body.bathrooms !== null && String(body.bathrooms).trim() !== '') {
    const parsed = Number(body.bathrooms);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100) {
      errors.push('bathrooms must be a non-negative integer');
    } else {
      bathrooms = parsed;
    }
  } else {
    // Fallback to lowest configuration bathrooms if not explicitly provided
    const validConfigBaths = configurations.map((c) => c.bathrooms).filter((b) => b !== null && b >= 0);
    if (validConfigBaths.length > 0) {
      bathrooms = Math.min(...validConfigBaths);
    }
  }

  // 10. area (optional)
  let area = null;
  if (body.area !== undefined && body.area !== null && String(body.area).trim() !== '') {
    const parsed = Number(body.area);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      errors.push('area must be a positive number');
    } else {
      area = parsed;
    }
  }

  // 11. area_unit (optional, defaults to 'sqft')
  let areaUnit = 'sqft';
  if (body.area_unit !== undefined && body.area_unit !== null && String(body.area_unit).trim() !== '') {
    const unitVal = String(body.area_unit).toLowerCase().trim();
    if (!ALLOWED_AREA_UNITS.includes(unitVal)) {
      errors.push(`area_unit must be one of: ${ALLOWED_AREA_UNITS.join(', ')}`);
    } else {
      areaUnit = unitVal;
    }
  }

  // 12. units_available (optional)
  let unitsAvailable = null;
  if (
    body.units_available !== undefined &&
    body.units_available !== null &&
    String(body.units_available).trim() !== ''
  ) {
    const parsed = Number(body.units_available);
    if (!Number.isInteger(parsed) || parsed < 0) {
      errors.push('units_available must be a non-negative integer');
    } else {
      unitsAvailable = parsed;
    }
  }

  const summary = summarizeConfigurations(
    configurations,
    areaUnit
  );

  if (summary.minArea !== null) {
    area = summary.minArea;
  }

  if (summary.minBath !== null) {
    bathrooms = summary.minBath;
  }

  if (summary.unitsKnown > 0) {
    unitsAvailable = summary.totalUnits;
  }

  if (
    area !== null &&
    (area < 0.01 || area > 9999999999.99)
  ) {
    errors.push(
      'Normalized area exceeds database precision or range'
    );
  }

  if (
    unitsAvailable !== null &&
    unitsAvailable > 4294967295
  ) {
    errors.push(
      'Total units_available exceeds database limit'
    );
  }

  // 13. Dates
  const listingDate = parseOptionalDate(body.listing_date, 'listing_date', errors, false);
  const possessionDate = parseOptionalDate(body.possession_date, 'possession_date', errors, false);
  const expiresAt = parseOptionalDate(body.expires_at, 'expires_at', errors, true);

  // 14. is_featured
  let isFeatured = 0;
  if (body.is_featured !== undefined && body.is_featured !== null) {
    isFeatured =
      body.is_featured === true ||
      body.is_featured === 1 ||
      String(body.is_featured).toLowerCase() === 'true' ||
      String(body.is_featured) === '1'
        ? 1
        : 0;
  }

  // 15. project_id (optional)
  let projectId = null;
  if (body.project_id !== undefined && body.project_id !== null && String(body.project_id).trim() !== '') {
    const parsed = Number(body.project_id);
    if (!Number.isInteger(parsed) || parsed < 1) {
      errors.push('project_id must be a positive integer');
    } else {
      projectId = parsed;
    }
  }

  // 16. project_unit_type_id (optional)
  let projectUnitTypeId = null;
  if (
    body.project_unit_type_id !== undefined &&
    body.project_unit_type_id !== null &&
    String(body.project_unit_type_id).trim() !== ''
  ) {
    const parsed = Number(body.project_unit_type_id);
    if (!Number.isInteger(parsed) || parsed < 1) {
      errors.push('project_unit_type_id must be a positive integer');
    } else {
      projectUnitTypeId = parsed;
    }
  }

  // 17. amenity_ids (array of positive integers)
  let amenityIds = [];
  if (body.amenity_ids !== undefined && body.amenity_ids !== null) {
    if (!Array.isArray(body.amenity_ids)) {
      errors.push('amenity_ids must be an array of positive integers');
    } else {
      const parsedIds = [];
      for (const rawId of body.amenity_ids) {
        const num = Number(rawId);
        if (!Number.isInteger(num) || num < 1) {
          errors.push('All values in amenity_ids must be positive integers');
          break;
        }
        parsedIds.push(num);
      }
      amenityIds = [...new Set(parsedIds)];
    }
  }

  // 18. tag_ids (array of positive integers)
  let tagIds = [];
  if (body.tag_ids !== undefined && body.tag_ids !== null) {
    if (!Array.isArray(body.tag_ids)) {
      errors.push('tag_ids must be an array of positive integers');
    } else {
      const parsedIds = [];
      for (const rawId of body.tag_ids) {
        const num = Number(rawId);
        if (!Number.isInteger(num) || num < 1) {
          errors.push('All values in tag_ids must be positive integers');
          break;
        }
        parsedIds.push(num);
      }
      tagIds = [...new Set(parsedIds)];
    }
  }

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    data: {
      title,
      description,
      price,
      ...(body.price_per_sqft !== undefined ? { price_per_sqft: body.price_per_sqft == null || String(body.price_per_sqft).trim() === '' ? null : Number(body.price_per_sqft) } : {}),
      ...(body.show_price_per_sqft !== undefined ? { show_price_per_sqft: body.show_price_per_sqft } : {}),
      location,
      address,
      property_type_id: propertyTypeId,
      listing_type: listingType,
      bedrooms,
      bhk_configurations: bhkConfigurations,
      configurations,
      bathrooms,
      area,
      area_unit: areaUnit,
      units_available: unitsAvailable,
      listing_date: listingDate,
      possession_date: possessionDate,
      expires_at: expiresAt,
      is_featured: isFeatured,
      project_id: projectId,
      project_unit_type_id: projectUnitTypeId,
      amenity_ids: amenityIds,
      tag_ids: tagIds,
    },
  };
}

/**
 * Validates request body for PATCH /api/admin/properties/:id/status.
 *
 * @param {Record<string, any>} body
 * @returns {{ isValid: boolean, errors?: string[], data?: { status: string, reason: string | null } }}
 */
function validateStatusUpdatePayload(body = {}) {
  const errors = [];
  if (!body || typeof body !== 'object') {
    return { isValid: false, errors: ['Invalid request body'] };
  }

  const status = typeof body.status === 'string' ? body.status.toLowerCase().trim() : '';
  if (!ALLOWED_STATUSES.includes(status)) {
    errors.push(`status is required and must be one of: ${ALLOWED_STATUSES.join(', ')}`);
  }

  let reason = null;
  if (body.reason !== undefined && body.reason !== null && String(body.reason).trim() !== '') {
    const str = String(body.reason).trim();
    if (str.length > 500) {
      errors.push('reason must not exceed 500 characters');
    } else {
      reason = str;
    }
  }

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    data: {
      status,
      reason,
    },
  };
}

module.exports = {
  validateAdminPropertyListQuery,
  validateAdminPropertyPayload,
  validateStatusUpdatePayload,
  ALLOWED_STATUSES,
  ALLOWED_BHK_TYPES,
};
