import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { routeSeo, sitemapXml, seoPaths, publishedSale, categoryMap } from '../src/utils/seo.js';
import { validatePublicPropertyTypes } from '../src/utils/publicListingPolicy.js';
const dist = new URL('../dist/', import.meta.url);
const original = await readFile(new URL('index.html', dist), 'utf8');
const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function html(meta) {
  return original.replace(/<title>.*?<\/title>/s, () => '<title>' + escape(meta.title) + '</title>')
    .replace(/<meta name="description"[^>]*>/, () => '<meta name="description" content="' + escape(meta.description) + '" />')
    .replace('</head>', () => (meta.canonical ? '<link rel="canonical" href="' + escape(meta.canonical) + '" />\n<meta property="og:url" content="' + escape(meta.canonical) + '" />\n' : '') +
      '<meta property="og:title" content="' + escape(meta.title) + '" />\n<meta property="og:description" content="' + escape(meta.description) + '" />\n</head>');
}
// Keep generic SPA shell without a homepage canonical for arbitrary routes.
const api = process.env.SEO_API_BASE_URL;
let properties = [];
let categories = categoryMap();
if (api) {
  const typesResponse = await fetch(api.replace(/\/$/, '') + '/property-types', {signal:AbortSignal.timeout(15000)});
  if (!typesResponse.ok) throw new Error('SEO category API failed: ' + typesResponse.status);
  categories = categoryMap(validatePublicPropertyTypes(await typesResponse.json()));
  const seen = new Set();
  for (let p=1; ; p++) {
    if (p > 2000) throw new Error('SEO pagination limit exceeded');
    const endpoint = new URL(api.replace(/\/$/, '') + '/properties');
    endpoint.search = new URLSearchParams({listing_type:'sale', page:String(p), limit:'50'});
    const response = await fetch(endpoint, {signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw new Error('SEO public API failed: ' + response.status);
    const result = await response.json();
    if (result.success !== true || !Array.isArray(result.data) || !Number.isSafeInteger(result.pagination?.totalPages) || result.pagination.page !== p) throw new Error('Invalid SEO public API response');
    for (const item of result.data) {
      if (seen.has(item.slug)) throw new Error('Duplicate SEO property slug');
      seen.add(item.slug); properties.push(item);
    }
    if (p >= result.pagination.totalPages) break;
  }
} else console.log('SEO_API_BASE_URL not configured; sitemap includes static public routes only.');
// Remove stale local snapshots only after all API reads succeed.
await rm(new URL('seo-pages/', dist), {recursive:true, force:true});
await mkdir(new URL('seo-pages/property/', dist), {recursive:true});
for (const path of seoPaths(properties, categories)) {
  const url = new URL(path, 'https://dgatehomes.com');
  const name = url.pathname === '/' ? 'home' : url.searchParams.has('property_type_id') ? 'type-' + url.searchParams.get('property_type_id') : url.pathname.slice(1);
  await writeFile(new URL('seo-pages/' + name + '.html', dist), html(routeSeo(url.pathname, url.search, null, categories)));
}
for (const property of properties) {
  if (!publishedSale(property)) continue;
  await writeFile(new URL('seo-pages/property/' + property.slug + '.html', dist), html(routeSeo('/properties/' + property.slug, '', property)));
}
await writeFile(new URL('sitemap.xml', dist), sitemapXml(properties, categories));
console.log('SEO sitemap generated with ' + properties.length + ' public property records.');
