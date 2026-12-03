import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMasterData as validate }
  from '../src/utils/masterDataValidation.js';

const unit = {
  name: '3 BHK Premium',
  bedrooms: '3',
  bathrooms: '3',
  area: '1650.25',
  area_unit: 'sqft',
  base_price: '12500000.50',
  units_total: '40',
  units_available: '12',
  possession_date: '2028-12-03'
};

test('Valid project unit type is accepted', () => {
  assert.deepEqual(validate('unitType', unit), {});
});

const invalidUnits = [
  ['name', 'A'],
  ['name', 'A'.repeat(121)],
  ['area', ''],
  ['area', '-10'],
  ['area', '12.345'],
  ['area', '10000000000'],
  ['bedrooms', '101'],
  ['bedrooms', '1.5'],
  ['bathrooms', '-1'],
  ['bathrooms', '101'],
  ['area_unit', 'invalid'],
  ['base_price', '-1'],
  ['base_price', '10.123'],
  ['base_price', '10000000000000'],
  ['units_total', '-1'],
  ['units_total', '4294967296'],
  ['units_available', '41'],
  ['units_available', '1.5'],
  ['possession_date', '2028-02-30']
];

for (const [field, value] of invalidUnits) {
  test('Unit type rejects invalid ' + field, () => {
    assert.ok(
      validate('unitType', {
        ...unit,
        [field]: value
      })[field]
    );
  });
}

test('Zero price and available units are allowed', () => {
  assert.deepEqual(validate('unitType', {
    ...unit,
    base_price: '0',
    units_available: '0'
  }), {});
});

test('Optional unit fields remain optional', () => {
  assert.deepEqual(validate('unitType', {
    ...unit,
    units_total: '',
    units_available: '',
    possession_date: '',
    base_price: ''
  }), {});
});

test('Selected administrator is accepted', () => {
  assert.deepEqual(validate('enquiryAssign', {
    assigned_to_clerk_user_id: 'user_test',
    note: ''
  }), {});
});

test('Assignment requires administrator', () => {
  assert.ok(validate('enquiryAssign', {
    assigned_to_clerk_user_id: '',
    note: ''
  }).assigned_to_clerk_user_id);
});

test('Assignment note length limited to 1000', () => {
  assert.ok(validate('enquiryAssign', {
    assigned_to_clerk_user_id: 'user_test',
    note: 'A'.repeat(1001)
  }).note);
});

test('Valid follow-up date and time accepted', () => {
  assert.deepEqual(validate('enquiryFollowUp', {
    next_follow_up_at: '2028-12-03T10:30',
    note: ''
  }), {});
});

test('Missing follow-up date rejected', () => {
  assert.ok(validate('enquiryFollowUp', {
    next_follow_up_at: ''
  }).next_follow_up_at);
});

test('Invalid follow-up calendar date rejected', () => {
  assert.ok(validate('enquiryFollowUp', {
    next_follow_up_at: '2028-02-30T10:30'
  }).next_follow_up_at);
});

test('Follow-up note length limited to 2000', () => {
  assert.ok(validate('enquiryFollowUp', {
    next_follow_up_at: '2028-12-03T10:30',
    note: 'A'.repeat(2001)
  }).note);
});

test('Valid internal note accepted', () => {
  assert.deepEqual(validate('enquiryNote', {
    content: 'Client requested a site visit.'
  }), {});
});

test('Whitespace internal note rejected', () => {
  assert.ok(validate('enquiryNote', {
    content: '   '
  }).content);
});

test('Internal note length limited to 2000', () => {
  assert.ok(validate('enquiryNote', {
    content: 'A'.repeat(2001)
  }).content);
});

test('Status note length limited to 2000', () => {
  assert.ok(validate('enquiryStatus', {
    note: 'A'.repeat(2001)
  }).note);
});
