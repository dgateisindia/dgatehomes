import test from 'node:test';
import assert from 'node:assert/strict';

import {
  configurationFieldName as key,
  isAdvancedPropertyField,
  validateAdvancedPropertyField as validate
} from '../src/utils/advancedPropertyValidation.js';

const map = {
  [key('2 BHK', 'min_area')]: '1500',
  [key('2 BHK', 'price')]: '8500000',
  [key('3 BHK', 'min_area')]: '2000',
  [key('3 BHK', 'price')]: '10000000'
};

const lookup = name => map[name];

const cases = [
  [key('2 BHK', 'bathrooms'), '0', true],
  [key('2 BHK', 'bathrooms'), '50', true],
  [key('2 BHK', 'bathrooms'), '51', false],
  [key('2 BHK', 'bathrooms'), '1.5', false],

  [key('2 BHK', 'min_area'), '1500.25', true],
  [key('2 BHK', 'min_area'), '12.345', false],
  [key('2 BHK', 'min_area'), '-10', false],

  [key('2 BHK', 'max_area'), '1500', true],
  [key('2 BHK', 'max_area'), '1700.50', true],
  [key('2 BHK', 'max_area'), '1200', false],
  [key('3 BHK', 'max_area'), '1700', false],

  [key('2 BHK', 'price'), '8500000.50', true],
  [key('2 BHK', 'price'), '0', false],
  [key('2 BHK', 'max_price'), '9000000', true],
  [key('2 BHK', 'max_price'), '7500000', false],
  [key('3 BHK', 'max_price'), '9000000', false],

  [key('2 BHK', 'units_available'), '0', true],
  [key('2 BHK', 'units_available'), '5', true],
  [key('2 BHK', 'units_available'), '-5', false],
  [key('2 BHK', 'units_available'), '5.5', false],

  [key('2 BHK', 'area_unit'), 'sqft', true],
  [key('2 BHK', 'area_unit'), 'invalid', false],

  [key('2 BHK', 'price'), '', true],
  [key('2 BHK', 'max_area'), '', true],

  ['project_id', '', true],
  ['project_id', '1', true],
  ['project_id', '-1', false],
  ['project_unit_type_id', '1.5', false],

  ['area_unit', 'acre', true],
  ['area_unit', 'invalid', false],

  ['listing_date', '', true],
  ['listing_date', '2026-12-03', true],
  ['listing_date', '2026-02-30', false],
  ['possession_date', '2028-02-29', true],
  ['possession_date', '2027-02-29', false],
  ['expires_at', 'invalid', false]
];

for (const [field, value, expected] of cases) {
  test(field + ' validates "' + value + '"', () => {
    assert.equal(validate(field, value, lookup) === '', expected);
  });
}

test('BHK field names remain independent', () => {
  assert.notEqual(
    key('2 BHK', 'price'),
    key('3 BHK', 'price')
  );

  assert.ok(isAdvancedPropertyField(key('5+ BHK', 'price')));
  assert.equal(isAdvancedPropertyField('unknown'), false);
});
