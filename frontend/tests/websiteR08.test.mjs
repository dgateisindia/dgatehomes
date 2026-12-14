import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { routeSeo, sitemapXml, SITE } from '../src/utils/seo.js';
import { buildPropertiesUrl } from '../src/utils/queryHelper.js';
const source = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');
test('R08: generic SEO is India-wide, existing canonical and property locations retained', () => {
  for (const query of ['', '?property_type_id=1']) {
    const meta = routeSeo('/properties', query);
    assert.match(meta.title, /India/);
    assert.doesNotMatch(meta.description, /Bangalore/);
    assert.equal(meta.canonical, SITE + '/properties' + query);
  }
  const property = {slug:'villa-one',title:'Villa One',location:'North Bangalore',status:'published',listing_type:'sale',property_type_id:2};
  assert.match(routeSeo('/properties/villa-one','',property).title, /North Bangalore/);
  assert.match(sitemapXml([property]), /properties\/villa-one/);
});
test('R08: North Bangalore replaces Hebbal in both location components and footer', () => {
  for (const path of ['components/home/FeaturedLocations.jsx','components/home/FeaturedLocationsCinematic.jsx','components/layout/Footer.jsx']) {
    const text = source(path);
    assert.match(text, /North Bangalore/);
    assert.doesNotMatch(text, /Hebbal/i);
  }
  assert.equal(new URL(buildPropertiesUrl({location:'North Bangalore'}), SITE).searchParams.get('location'), 'North Bangalore');
});
test('R08: shared menu hides Buy without removing Properties', () => {
  const nav = source('components/layout/Navbar.jsx');
  assert.doesNotMatch(nav, /^\s*\{ label: 'Buy'/m);
  assert.match(nav, /\{ label: 'Properties', href: '\/properties'/);
  assert.equal((nav.match(/navLinks\.map/g) || []).length, 2);
});
test('R08: About Us reuses the existing office map and homepage retains it', () => {
  for (const path of ['pages/AboutUsPage.jsx','pages/HomePage.jsx']) {
    const text = source(path);
    assert.match(text, /import OfficeLocation from/);
    assert.equal((text.match(/<OfficeLocation\s*\/>/g) || []).length, 1);
  }
});
test('R08: requested generic headings no longer restrict business to Bangalore', () => {
  assert.match(source('components/home/HeroCinematic.jsx'), /<span>Curated Luxury Real Estate<\/span>/);
  assert.match(source('components/home/FeaturedLocationsCinematic.jsx'), /Curated Addresses/);
  assert.match(source('components/home/InvestmentJvSection.jsx'), /Unlocking the True Potential of Real Estate Investment/);
  assert.match(source('pages/PropertiesPage.jsx'), /Find a Property That Matches/);
});
