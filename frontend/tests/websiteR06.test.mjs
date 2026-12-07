import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatPricePerSqft } from '../src/utils/pricePerSqft.js';
import { validatePropertyField } from '../src/utils/propertyFieldValidation.js';
import { CONTACT } from '../src/config/contact.js';
import { createPropertyFormDefaults } from '../src/utils/adminPropertyFormDefaults.js';
test('R06: optional rate format and empty values', () => {
  assert.equal(formatPricePerSqft('8500.25'), '₹8,500.25 / sq.ft.');
  for (const value of [null, undefined, '', 0, -1, 'abc', true]) assert.equal(formatPricePerSqft(value), '');
});
test('R06: optional rate field validation', () => {
  for (const value of ['', '8500', '8500.25']) assert.equal(validatePropertyField('price_per_sqft', value), '');
  for (const value of ['0', '-1', '1.234', 'abc']) assert.notEqual(validatePropertyField('price_per_sqft', value), '');
  assert.equal(createPropertyFormDefaults().show_price_per_sqft, false);
});
test('R06: contact hours and map link', () => {
  assert.equal(CONTACT.supportHours, 'Mon - Sat: 9:30 AM - 6:30 PM IST');
  assert.equal(new URL(CONTACT.getMapsUrl()).searchParams.get('query'), "JP Royale Complex, Malleshwaram, Bengaluru");
});
