import test from 'node:test';
import assert from 'node:assert/strict';

import {
  propertyFormSnapshot,
  hasUnsavedPropertyChanges,
  shouldProtectPropertyNavigation
} from '../src/utils/propertyUnsavedChanges.js';

const initial = {
  title: 'Luxury Villa',
  price: '4500000',
  amenity_ids: [1, 2],
  tag_ids: [10],
  configurations: [
    { bhk_type: '2 BHK', units_available: '0' }
  ]
};

const saved = propertyFormSnapshot(initial);

test('Unchanged property is clean', () => {
  assert.equal(
    hasUnsavedPropertyChanges(
      saved,
      propertyFormSnapshot(initial)
    ),
    false
  );
});

test('Changed title is dirty', () => {
  assert.equal(
    hasUnsavedPropertyChanges(
      saved,
      propertyFormSnapshot({ ...initial, title: 'New title' })
    ),
    true
  );
});

test('Changed price is dirty', () => {
  assert.equal(
    hasUnsavedPropertyChanges(
      saved,
      propertyFormSnapshot({ ...initial, price: '5000000' })
    ),
    true
  );
});

test('Reverting a field restores clean state', () => {
  const edited = { ...initial, title: 'New title' };
  edited.title = initial.title;

  assert.equal(
    hasUnsavedPropertyChanges(saved, propertyFormSnapshot(edited)),
    false
  );
});

test('Reordering selected amenities is not a data change', () => {
  assert.equal(
    hasUnsavedPropertyChanges(
      saved,
      propertyFormSnapshot({ ...initial, amenity_ids: [2, 1] })
    ),
    false
  );
});

test('Removing an amenity is dirty', () => {
  assert.equal(
    hasUnsavedPropertyChanges(
      saved,
      propertyFormSnapshot({ ...initial, amenity_ids: [1] })
    ),
    true
  );
});

test('Adding a tag is dirty', () => {
  assert.equal(
    hasUnsavedPropertyChanges(
      saved,
      propertyFormSnapshot({ ...initial, tag_ids: [10, 11] })
    ),
    true
  );
});

test('Changing BHK configuration is dirty', () => {
  assert.equal(
    hasUnsavedPropertyChanges(
      saved,
      propertyFormSnapshot({
        ...initial,
        configurations: [
          { bhk_type: '2 BHK', units_available: '1' }
        ]
      })
    ),
    true
  );
});

test('No baseline before loading does not produce false warning', () => {
  assert.equal(
    hasUnsavedPropertyChanges(null, saved),
    false
  );
});

test('Dirty property blocks navigation', () => {
  assert.equal(
    shouldProtectPropertyNavigation({
      savedSnapshot: saved,
      currentSnapshot: 'changed'
    }),
    true
  );
});

test('Clean property allows navigation', () => {
  assert.equal(
    shouldProtectPropertyNavigation({
      savedSnapshot: saved,
      currentSnapshot: saved
    }),
    false
  );
});

test('Approved successful save can navigate immediately', () => {
  assert.equal(
    shouldProtectPropertyNavigation({
      savedSnapshot: saved,
      currentSnapshot: 'changed',
      submitting: true,
      approvedNavigation: true
    }),
    false
  );
});

test('Pending save protects navigation', () => {
  assert.equal(
    shouldProtectPropertyNavigation({
      savedSnapshot: saved,
      currentSnapshot: saved,
      submitting: true
    }),
    true
  );
});

test('Initial loading does not block navigation', () => {
  assert.equal(
    shouldProtectPropertyNavigation({
      savedSnapshot: saved,
      currentSnapshot: 'changed',
      loading: true
    }),
    false
  );
});

test('Dependency loading error does not produce false warning', () => {
  assert.equal(
    shouldProtectPropertyNavigation({
      savedSnapshot: saved,
      currentSnapshot: 'changed',
      dependencyError: true
    }),
    false
  );
});
