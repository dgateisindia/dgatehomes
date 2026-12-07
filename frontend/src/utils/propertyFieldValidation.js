export const PROPERTY_FIELD_NAMES = [
  'title',
  'property_type_id',
  'listing_type',
  'location',
  'address',
  'description',
  'price',
  'price_per_sqft',
  'bathrooms',
  'area',
  'units_available'
];

export function validatePropertyField(name, rawValue) {
  const value = String(rawValue ?? '').trim();

  const decimal = (min, max) =>
    /^[0-9]+(?:[.][0-9]{1,2})?$/.test(value) &&
    Number.isFinite(Number(value)) &&
    Number(value) >= min &&
    Number(value) <= max;

  const integer = (min, max) =>
    /^[0-9]+$/.test(value) &&
    Number.isSafeInteger(Number(value)) &&
    Number(value) >= min &&
    Number(value) <= max;

  switch (name) {
    case 'title':
      return value.length >= 3 && value.length <= 200
        ? ''
        : 'Enter a property title between 3 and 200 characters.';

    case 'property_type_id':
      return integer(1, Number.MAX_SAFE_INTEGER)
        ? ''
        : 'Please select a property type.';

    case 'listing_type':
      return ['sale', 'rent'].includes(value)
        ? ''
        : 'Please select Sale or Rent.';

    case 'location':
      return value.length > 0 && value.length <= 150
        ? ''
        : 'Enter a location using 1 to 150 characters.';

    case 'address':
      return value.length > 0 && value.length <= 500
        ? ''
        : 'Enter the full address using 1 to 500 characters.';

    case 'description':
      return value.length >= 10
        ? ''
        : 'Enter a description of at least 10 characters.';

    case 'price':
      return decimal(0.01, 9999999999999.99)
        ? ''
        : 'Enter a valid positive price with up to 2 decimal places.';

    case 'price_per_sqft':
      return !value || decimal(0.01, 9999999999999.99) ? '' : 'Enter a positive rate with up to 2 decimal places.';

    case 'area':
      return !value || decimal(0.01, 9999999999.99)
        ? ''
        : 'Enter a positive area with up to 2 decimal places.';

    case 'bathrooms':
      return !value || integer(0, 100)
        ? ''
        : 'Enter a whole number between 0 and 100.';

    case 'units_available':
      return !value || integer(0, 4294967295)
        ? ''
        : 'Enter a valid non-negative whole number.';

    default:
      return '';
  }
}
