'use strict';

function hasValue(value) {
  return value !== undefined &&
    value !== null &&
    value !== '';
}

function buildConfigurationFilter(filters = {}) {
  const hasBedrooms = hasValue(filters.bedrooms);
  const hasBathrooms = hasValue(filters.bathrooms);
  const hasMinPrice = hasValue(filters.min_price);
  const hasMaxPrice = hasValue(filters.max_price);

  if (
    !hasBedrooms &&
    !hasBathrooms &&
    !hasMinPrice &&
    !hasMaxPrice
  ) {
    return {
      sql: '',
      params: []
    };
  }

  const configurationConditions = [
    'pbc.property_id = vw_public_properties.id'
  ];

  const configurationParams = [];

  const legacyConditions = [];
  const legacyParams = [];

  if (hasBedrooms) {
    const raw = String(filters.bedrooms).trim();

    const canonical =
      raw.toUpperCase().replace(/ +/g, ' ');

    if (canonical === '5+ BHK') {
      configurationConditions.push(
        "(pbc.bhk_type = ? OR " +
        "(pbc.bhk_type REGEXP '^[0-9]+ BHK$' " +
        "AND CASE WHEN pbc.bhk_type REGEXP '^[0-9]+ BHK$' " +
        "THEN CAST(SUBSTRING_INDEX(pbc.bhk_type, ' ', 1) AS UNSIGNED) " +
        "ELSE 0 END >= 5))"
      );

      configurationParams.push('5+ BHK');

      legacyConditions.push(
        'vw_public_properties.bedrooms >= ?'
      );

      legacyParams.push(5);

    } else if (
      /^(0|[1-9]\d*)$/.test(canonical)
    ) {
      const number = Number(canonical);

      configurationConditions.push(
        '(pbc.bhk_type = ? OR pbc.bhk_type = ?)'
      );

      configurationParams.push(
        canonical,
        canonical + ' BHK'
      );

      legacyConditions.push(
        'vw_public_properties.bedrooms = ?'
      );

      legacyParams.push(number);

    } else {
      configurationConditions.push(
        'pbc.bhk_type = ?'
      );

      configurationParams.push(canonical);

      const wholeBedroom =
        canonical.match(/^([1-9]\d*) BHK$/);

      if (wholeBedroom) {
        legacyConditions.push(
          'vw_public_properties.bedrooms = ?'
        );

        legacyParams.push(
          Number(wholeBedroom[1])
        );

      } else {
        // Fractional BHK and RK cannot be
        // inferred from legacy integer bedrooms.
        legacyConditions.push('1 = 0');
      }
    }
  }

  if (hasBathrooms) {
    configurationConditions.push(
      'pbc.bathrooms = ?'
    );

    configurationParams.push(
      filters.bathrooms
    );

    legacyConditions.push(
      'vw_public_properties.bathrooms = ?'
    );

    legacyParams.push(
      filters.bathrooms
    );
  }

  if (hasMinPrice || hasMaxPrice) {
    configurationConditions.push(
      'pbc.price IS NOT NULL'
    );
  }

  // Inclusive range overlap:
  // configuration maximum >= requested minimum.
  if (hasMinPrice) {
    configurationConditions.push(
      'COALESCE(pbc.max_price, pbc.price) >= ?'
    );

    configurationParams.push(
      filters.min_price
    );

    legacyConditions.push(
      'vw_public_properties.price >= ?'
    );

    legacyParams.push(
      filters.min_price
    );
  }

  // Configuration starting price <= requested maximum.
  if (hasMaxPrice) {
    configurationConditions.push(
      'pbc.price <= ?'
    );

    configurationParams.push(
      filters.max_price
    );

    legacyConditions.push(
      'vw_public_properties.price <= ?'
    );

    legacyParams.push(
      filters.max_price
    );
  }

  const sql = [
    '(',
    '  EXISTS (',
    '    SELECT 1',
    '    FROM property_bhk_configurations pbc',
    '    WHERE ' +
      configurationConditions.join(' AND '),
    '  )',
    '  OR (',
    '    NOT EXISTS (',
    '      SELECT 1',
    '      FROM property_bhk_configurations legacy_check',
    '      WHERE legacy_check.property_id = vw_public_properties.id',
    '    )',
    '    AND ' + legacyConditions.join(' AND '),
    '  )',
    ')'
  ].join('\n');

  return {
    sql,

    params: [
      ...configurationParams,
      ...legacyParams
    ]
  };
}

module.exports = {
  buildConfigurationFilter
};
