import test from 'node:test';
import assert from 'node:assert/strict';
import { routeSeo, sitemapXml, SITE } from '../src/utils/seo.js';
test('R05: migrated category URLs keep separate canonicals', () => {
  for (const [id, name] of [['1','Apartments'],['2','Villas'],['5','Plots']]) {
    const result = routeSeo('/properties', '?property_type_id='+id);
    assert.equal(result.canonical, SITE+'/properties?property_type_id='+id);
    assert.match(result.title, new RegExp(name));
    assert.equal(result.noindex, false);
  }
});
test('R05: tracking is stripped, complex filters and private routes noindexed', () => {
  assert.equal(routeSeo('/properties','?property_type_id=1&utm_source=x&listing_type=sale').canonical,SITE+'/properties?property_type_id=1');
  for (const q of ['?page=2','?property_type_id=1&location=Whitefield','?property_type_id=99']) assert.equal(routeSeo('/properties',q).noindex,true);
  for (const path of ['/admin','/admin/login','/signup','/unknown']) assert.equal(routeSeo(path).noindex,true);
});
test('R05: property metadata requires matching public API slug and sitemap excludes drafts', () => {
  const p={slug:'test-villa',title:'Test Villa',location:'Bangalore',description:'<b>Nice villa</b>',status:'published',listing_type:'sale'};
  const result=routeSeo('/properties/test-villa','',p);
  assert.equal(result.canonical,SITE+'/properties/test-villa');
  assert.equal(result.description,'Nice villa');
  assert.equal(routeSeo('/properties/other','',p).canonical,null);
  const xml=sitemapXml([p,{...p,slug:'draft',status:'draft'},{...p,slug:'rent',listing_type:'rent'},p]);
  assert.equal(xml.match(/test-villa/g).length,1);
  assert.doesNotMatch(xml,/\/draft|\/rent/);
});
