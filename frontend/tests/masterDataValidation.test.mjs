import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMasterData as validate }
  from '../src/utils/masterDataValidation.js';

const samples = {
  amenity: {
    name: 'Swimming Pool',
    slug: '',
    category: 'Recreation',
    icon_key: '',
    sort_order: '0'
  },
  propertyType: {
    name: 'Apartment',
    slug: '',
    segment: 'residential',
    sort_order: '0'
  },
  tag: {
    name: 'Featured',
    slug: '',
    sort_order: '0'
  },
  project: {
    name: 'Test Residence',
    location: 'Whitefield',
    status: 'draft',
    launch_date: '2026-12-03',
    possession_date: '2028-12-03'
  }
};

for (const [kind, sample] of Object.entries(samples)) {
  test(kind + ' valid form accepted', () => {
    assert.deepEqual(validate(kind, sample), {});
  });

  test(kind + ' short name rejected', () => {
    assert.ok(validate(kind, { ...sample, name: 'A' }).name);
  });

  test(kind + ' whitespace name rejected', () => {
    assert.ok(validate(kind, { ...sample, name: ' ' }).name);
  });
}

const invalid = [
  ['amenity', 'name', 'A'.repeat(151)],
  ['amenity', 'slug', '!!!'],
  ['amenity', 'category', 'A'.repeat(101)],
  ['amenity', 'icon_key', 'A'.repeat(101)],
  ['amenity', 'sort_order', '-1'],
  ['amenity', 'sort_order', '1.5'],
  ['tag', 'sort_order', '4294967296'],
  ['tag', 'name', 'A'.repeat(121)],
  ['propertyType', 'segment', 'invalid'],
  ['project', 'name', 'A'.repeat(201)],
  ['project', 'location', 'A'],
  ['project', 'location', 'A'.repeat(151)],
  ['project', 'address', 'A'.repeat(501)],
  ['project', 'status', 'invalid'],
  ['project', 'launch_date', '2026-02-30'],
  ['project', 'possession_date', '2025-12-03']
];

for (const [kind, field, value] of invalid) {
  test(kind + ' rejects invalid ' + field + ': ' + value, () => {
    assert.ok(
      validate(kind, {
        ...samples[kind],
        [field]: value
      })[field]
    );
  });
}

test('Project optional dates remain optional', () => {
  assert.deepEqual(validate('project', {
    ...samples.project,
    launch_date: '',
    possession_date: ''
  }), {});
});

test('Same launch and possession date accepted', () => {
  assert.deepEqual(validate('project', {
    ...samples.project,
    launch_date: '2026-12-03',
    possession_date: '2026-12-03'
  }), {});
});

test('Changing launch date revalidates possession date', () => {
  assert.ok(validate('project', {
    ...samples.project,
    launch_date: '2029-01-01'
  }).possession_date);
});

test('Blank slug remains valid when name can generate it', () => {
  assert.deepEqual(validate('amenity', samples.amenity), {});
});
