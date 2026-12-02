const {
  buildConfigurationFilter
} = require('./propertyConfigurationFilter');

/*
 * Uses the existing configuration filter as the single source
 * of matching rules. The positive EXISTS predicate is shared by
 * price projection and configuration response selection.
 */

function buildMatchingConfiguration(filters = {}) {
  const result = buildConfigurationFilter(filters);

  if (!result.sql) {
    return {
      conditions: 'pbc.property_id = vw_public_properties.id',
      params: []
    };
  }

  const sql = result.sql;

  const start = /\bEXISTS\s*\(\s*SELECT\s+1\s+FROM\s+property_bhk_configurations\s+(?:AS\s+)?pbc\s+WHERE\s+/i.exec(sql);

  if (!start) {
    throw new Error('Configuration filter contract changed');
  }

  const begin = start.index + start[0].length;

  let end = begin;
  let depth = 1;
  let quote = null;

  for (; end < sql.length; end++) {
    const ch = sql[end];

    if (quote) {
      if (ch === quote) {
        if (sql[end + 1] === quote) {
          end++;
        } else {
          quote = null;
        }
      }

      continue;
    }

    if (ch === "'" || ch === '"' || ch.charCodeAt(0) === 96) {
      quote = ch;
      continue;
    }

    if (ch === '(') depth++;

    if (ch === ')') {
      depth--;

      if (depth === 0) break;
    }
  }

  if (depth !== 0) {
    throw new Error('Invalid configuration SQL contract');
  }

  const conditions = sql.slice(begin, end).trim();

  if (!/pbc\.property_id\s*=\s*vw_public_properties\.id/i.test(conditions)) {
    throw new Error('Missing property correlation');
  }

  if (conditions.includes(';')) {
    throw new Error('Invalid configuration predicate');
  }

  const preceding = sql.slice(0, begin);
  const offset = (preceding.match(/\?/g) || []).length;
  const count = (conditions.match(/\?/g) || []).length;

  const params = result.params.slice(offset, offset + count);

  if (params.length !== count) {
    throw new Error('Configuration parameter mismatch');
  }

  return { conditions, params };
}

function buildPriceProjection(filters = {}) {
  const matching = buildMatchingConfiguration(filters);

  const exists = [
    'EXISTS (SELECT 1',
    'FROM property_bhk_configurations existing_config',
    'WHERE existing_config.property_id = vw_public_properties.id)'
  ].join(' ');

  const minSql = [
    'CASE WHEN ' + exists + ' THEN',
    '(SELECT MIN(pbc.price)',
    'FROM property_bhk_configurations pbc',
    'WHERE ' + matching.conditions + ')',
    'ELSE vw_public_properties.price END AS matched_price'
  ].join(' ');

  const maxSql = [
    'CASE WHEN ' + exists + ' THEN',
    '(SELECT MAX(CASE WHEN pbc.price IS NOT NULL',
    'THEN COALESCE(pbc.max_price, pbc.price) END)',
    'FROM property_bhk_configurations pbc',
    'WHERE ' + matching.conditions + ')',
    'ELSE vw_public_properties.price END AS matched_max_price'
  ].join(' ');

  const childConditions = matching.conditions.replace(
    /pbc\.property_id\s*=\s*vw_public_properties\.id/gi,
    '1 = 1'
  );

  return {
    sql: minSql + ', ' + maxSql,
    params: [...matching.params, ...matching.params],
    childConditions,
    childParams: [...matching.params]
  };
}

function attachMatchedConfigurations(row, configurations) {
  const clean = [];
  const matched = [];

  for (const configuration of configurations || []) {
    const { matches_filters, ...publicConfiguration } = configuration;

    clean.push(publicConfiguration);

    if (Number(matches_filters) === 1) {
      matched.push(publicConfiguration);
    }
  }

  row.configurations = clean;
  row.matched_configurations = matched;
  row.matched_bhk_configurations = [
    ...new Set(matched.map(item => item.bhk_type))
  ];

  row.price_match_scope = clean.length
    ? 'configuration'
    : 'property';

  return row;
}

module.exports = {
  buildMatchingConfiguration,
  buildPriceProjection,
  attachMatchedConfigurations
};
