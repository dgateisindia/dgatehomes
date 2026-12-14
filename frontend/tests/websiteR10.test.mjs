import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatPricePerSqft } from '../src/utils/pricePerSqft.js';

test('R10: public rate replaces overall price; missing rate preserves overall price', () => {
  assert.equal(formatPricePerSqft('4200.00') || '₹4,200', '₹4,200 / sq.ft.');
  assert.equal(formatPricePerSqft('3500') || '₹56 L', '₹3,500 / sq.ft.');
  for (const value of [null, undefined, '', 0, -1, 'invalid']) {
    assert.equal(formatPricePerSqft(value) || '₹56 L', '₹56 L');
  }
});
test('R10: all three public primary price elements use exclusive display', () => {
  for (const [path, expression] of [
    ['components/home/FeaturedPropertiesScroll.jsx', 'formatPricePerSqft(prop.price_per_sqft) || summary.displayPrice'],
    ['components/property/PropertyCard.jsx', 'formatPricePerSqft(property.price_per_sqft) || displayPrice'],
    ['pages/PropertyDetailPage.jsx', 'formatPricePerSqft(property.price_per_sqft) || (unitConfigurations.length > 1'],
  ]) {
    const source = readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');
    assert.ok(source.includes(expression), path);
    assert.equal((source.match(/formatPricePerSqft\(/g) || []).length, 1, path);
  }
});
