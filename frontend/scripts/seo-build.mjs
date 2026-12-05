import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { routeSeo, sitemapXml, sitemapPaths } from '../src/utils/seo.js';
const dist = new URL('../dist/', import.meta.url);
const original = await readFile(new URL('index.html', dist), 'utf8');
const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function html(meta) {
  return original.replace(/<title>.*?<\/title>/s, () => '<title>' + escape(meta.title) + '</title>')
    .replace(/<meta name="description"[^>]*>/, () => '<meta name="description" content="' + escape(meta.description) + '" />')
    .replace('</head>', () => (meta.canonical ? '<link rel="canonical" href="' + escape(meta.canonical) + '" />\n<meta property="og:url" content="' + escape(meta.canonical) + '" />\n' : '') +
      '<meta property="og:title" content="' + escape(meta.title) + '" />\n<meta property="og:description" content="' + escape(meta.description) + '" />\n</head>');
}
await mkdir(new URL('seo-pages/', dist), {recursive:true});
for (const path of sitemapPaths) {
  const url = new URL(path, 'https://dgatehomes.com');
  const name = url.pathname === '/' ? 'home' : url.searchParams.has('property_type_id') ? 'type-' + url.searchParams.get('property_type_id') : url.pathname.slice(1);
  await writeFile(new URL('seo-pages/' + name + '.html', dist), html(routeSeo(url.pathname, url.search)));
}
// Keep generic SPA shell without a homepage canonical for arbitrary routes.
const api = process.env.SEO_API_BASE_URL;
let properties = [];
if (api) {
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
await mkdir(new URL('seo-pages/property/', dist), {recursive:true});
for (const property of properties) {
  if (property.status !== 'published' || property.listing_type !== 'sale' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(property.slug || '')) continue;
  await writeFile(new URL('seo-pages/property/' + property.slug + '.html', dist), html(routeSeo('/properties/' + property.slug, '', property)));
}
await writeFile(new URL('sitemap.xml', dist), sitemapXml(properties));
console.log('SEO sitemap generated with ' + properties.length + ' public property records.');
