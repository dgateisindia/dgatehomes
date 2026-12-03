import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePropertyField as validate }
  from '../src/utils/propertyFieldValidation.js';

const valid = [
  ['title', 'Luxury Villa'],
  ['property_type_id', '1'],
  ['listing_type', 'sale'],
  ['listing_type', 'rent'],
  ['location', 'Whitefield'],
  ['address', 'ITPL Main Road'],
  ['description', 'A spacious residential villa'],
  ['price', '45000.50'],
  ['area', '2500.25'],
  ['area', ''],
  ['bathrooms', '0'],
  ['bathrooms', '100'],
  ['units_available', '0'],
  ['units_available', '']
];

const invalid = [
  ['title', '  '],
  ['title', 'AB'],
  ['title', 'A'.repeat(201)],
  ['property_type_id', '0'],
  ['listing_type', 'other'],
  ['location', ' '],
  ['location', 'A'.repeat(151)],
  ['address', ''],
  ['address', 'A'.repeat(501)],
  ['description', 'short'],
  ['price', ''],
  ['price', '-1'],
  ['price', '0'],
  ['price', '12.345'],
  ['price', 'Infinity'],
  ['price', '10000000000000'],
  ['area', '-1'],
  ['area', '0'],
  ['area', '10.123'],
  ['bathrooms', '1.5'],
  ['bathrooms', '101'],
  ['units_available', '-1'],
  ['units_available', '4294967296']
];

for (const [name, value] of valid) {
  test('Valid ' + name + ' accepted: ' + value, () => {
    assert.equal(validate(name, value), '');
  });
}

for (const [name, value] of invalid) {
  test('Invalid ' + name + ' rejected: ' + value, () => {
    assert.ok(validate(name, value));
  });
}
