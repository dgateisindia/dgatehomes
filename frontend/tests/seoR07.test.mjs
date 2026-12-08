import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryMap, routeSeo, seoPaths, sitemapXml, SITE } from '../src/utils/seo.js';
const types = categoryMap([{id:3,name:'Independent House'},{id:8,name:'Commercial Building'},{id:42,name:'Office'}]);
const p={slug:'office-one',status:'published',listing_type:'sale',property_type_id:42};
test('R07: dynamic category canonical and correct domain',()=>{
  for(const id of [3,8,42]) {
    const meta=routeSeo('/properties','?property_type_id='+id,null,types);
    assert.equal(meta.canonical,SITE+'/properties?property_type_id='+id);
    assert.equal(meta.noindex,false);
  }
  assert.equal(routeSeo('/properties','?property_type_id=1',null,types).noindex,true);
});
test('R07: only populated active categories and published sale properties in sitemap',()=>{
  const records=[p,{...p,slug:'draft',status:'draft',property_type_id:3},{...p,slug:'rent',listing_type:'rent',property_type_id:8}];
  assert.deepEqual(seoPaths(records,types),['/','/properties','/about-us','/properties?property_type_id=42']);
  const xml=sitemapXml(records,types);
  assert.match(xml,/office-one/);
  assert.doesNotMatch(xml,/dgateis\.com|\/draft|\/rent|property_type_id=3|property_type_id=8/);
});
test('R07: invalid or archived property cannot receive canonical',()=>{
  assert.equal(routeSeo('/properties/office-one','',{...p,status:'archived'}).canonical,null);
});
