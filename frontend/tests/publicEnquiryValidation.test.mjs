import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEnquiryFields } from '../src/utils/enquirySubmission.js';

const valid = {
  name: 'Rahul Sharma',
  phone: '+91 98765 43210',
  email: 'rahul@example.com',
  message: 'Interested in a property.'
};

test('Valid enquiry accepted', () => {
  assert.deepEqual(validateEnquiryFields(valid), {});
});

test('Optional email and message accepted', () => {
  assert.deepEqual(validateEnquiryFields({
    ...valid, email: '', message: ''
  }), {});
});

test('Whitespace around valid values accepted', () => {
  assert.deepEqual(validateEnquiryFields({
    ...valid, name: ' Rahul Sharma ', email: ' rahul@example.com '
  }), {});
});

const invalid = [
  ['name', ''],
  ['name', ' '],
  ['name', 'A'],
  ['name', 'A'.repeat(151)],
  ['name', 'Rahul\u0000Sharma'],
  ['name', 'Rahul\u001FSharma'],
  ['phone', ''],
  ['phone', '1234'],
  ['phone', '1234567890123456'],
  ['phone', 'abcdefgh'],
  ['phone', '(-----)'],
  ['phone', '+91+9876543210'],
  ['email', 'rahul'],
  ['email', 'rahul@example'],
  ['email', 'rahul @example.com'],
  ['email', 'a'.repeat(250) + '@example.com'],
  ['email', 'rahul\u0000@example.com'],
  ['message', 'A'.repeat(2001)],
  ['message', 'Text\u0000Message'],
  ['message', 'Text\u007FMessage']
];

invalid.forEach(([field, value], index) => {
  test('Reject invalid ' + field + ' case ' + index, () => {
    assert.ok(validateEnquiryFields({
      ...valid, [field]: value
    })[field]);
  });
});

test('Maximum name length accepted', () => {
  assert.deepEqual(validateEnquiryFields({
    ...valid, name: 'A'.repeat(150)
  }), {});
});

test('Maximum message length accepted', () => {
  assert.deepEqual(validateEnquiryFields({
    ...valid, message: 'A'.repeat(2000)
  }), {});
});

test('International telephone number accepted', () => {
  assert.deepEqual(validateEnquiryFields({
    ...valid, phone: '+44 20 7946 0958'
  }), {});
});

test('Normal multiline message accepted', () => {
  assert.deepEqual(validateEnquiryFields({
    ...valid, message: 'Hello\nPlease arrange a visit.'
  }), {});
});
