export const ADVANCED_PROPERTY_FIELDS = [
  'area_unit',
  'project_id',
  'project_unit_type_id',
  'listing_date',
  'possession_date',
  'expires_at'
];

const CONFIG_FIELDS = [
  'bathrooms',
  'min_area',
  'max_area',
  'area_unit',
  'price',
  'max_price',
  'units_available'
];

export function configurationFieldName(bhk, field) {
  return 'config:' + encodeURIComponent(bhk) + ':' + field;
}

function parseConfigurationName(name) {
  const parts = String(name || '').split(':');

  return parts.length === 3 &&
    parts[0] === 'config' &&
    CONFIG_FIELDS.includes(parts[2])
      ? { row: parts[1], field: parts[2] }
      : null;
}

export function isAdvancedPropertyField(name) {
  return ADVANCED_PROPERTY_FIELDS.includes(name) ||
    Boolean(parseConfigurationName(name));
}

export function validateAdvancedPropertyField(
  name,
  rawValue,
  lookup = () => ''
) {
  const value = String(rawValue ?? '').trim();

  const decimal = (v, min, max) =>
    /^[0-9]+(?:[.][0-9]{1,2})?$/.test(v) &&
    Number.isFinite(Number(v)) &&
    Number(v) >= min &&
    Number(v) <= max;

  const integer = (v, min, max) =>
    /^[0-9]+$/.test(v) &&
    Number.isSafeInteger(Number(v)) &&
    Number(v) >= min &&
    Number(v) <= max;

  const config = parseConfigurationName(name);
  const field = config ? config.field : name;

  if (!value) return '';

  if (field === 'area_unit') {
    return ['sqft', 'sqm', 'acre', 'gunta'].includes(value)
      ? ''
      : 'Please select a valid area unit.';
  }

  if (['project_id', 'project_unit_type_id'].includes(field)) {
    return integer(value, 1, Number.MAX_SAFE_INTEGER)
      ? ''
      : 'Please select a valid option.';
  }

  if (['listing_date', 'possession_date', 'expires_at'].includes(field)) {
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) {
      return 'Enter a valid calendar date.';
    }

    const date = new Date(value + 'T00:00:00Z');

    return Number.isFinite(date.getTime()) &&
      Number(value.slice(0, 4)) >= 1000 &&
      date.toISOString().slice(0, 10) === value
        ? ''
        : 'Enter a valid calendar date.';
  }

  if (!config) return '';

  const pairedValue = key =>
    String(
      lookup('config:' + config.row + ':' + key) ?? ''
    ).trim();

  if (field === 'bathrooms') {
    return integer(value, 0, 50)
      ? ''
      : 'Enter a whole number between 0 and 50.';
  }

  if (field === 'units_available') {
    return integer(value, 0, 4294967295)
      ? ''
      : 'Enter a valid non-negative whole number.';
  }

  if (field === 'min_area' || field === 'max_area') {
    if (!decimal(value, 0.01, 9999999999.99)) {
      return 'Enter a positive area with up to 2 decimal places.';
    }

    const minArea = pairedValue('min_area');

    if (
      field === 'max_area' &&
      decimal(minArea, 0.01, 9999999999.99) &&
      Number(value) < Number(minArea)
    ) {
      return 'Maximum area must be at least ' + minArea + '.';
    }

    return '';
  }

  if (field === 'price' || field === 'max_price') {
    if (!decimal(value, 0.01, 9999999999999.99)) {
      return 'Enter a positive price with up to 2 decimal places.';
    }

    const price = pairedValue('price');

    if (
      field === 'max_price' &&
      decimal(price, 0.01, 9999999999999.99) &&
      Number(value) < Number(price)
    ) {
      return 'Maximum price cannot be below starting price.';
    }

    return '';
  }

  return '';
}
