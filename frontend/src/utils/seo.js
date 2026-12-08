export const SITE = 'https://dgatehomes.com';
export const HOME_TITLE = 'Dgate Homes | Luxury Real Estate & Premium Properties';
export const HOME_DESCRIPTION = 'Discover premium verified properties, luxury villas, and high-rise apartments with Dgate Homes. Handcrafted real estate experiences.';
import { DEFAULT_PROPERTY_TYPES } from '../config/propertyTypes.js';
export function categoryMap(types = DEFAULT_PROPERTY_TYPES) {
  return Object.fromEntries(types.filter(t => /^[1-9]\d*$/.test(String(t.id)) && Number.isSafeInteger(Number(t.id)) && typeof t.name === 'string' && t.name.trim()).map(t => {
    const name = t.name.trim();
    const label = ({ apartment: 'Apartments', villa: 'Villas', plot: 'Plots', 'independent house': 'Independent Houses', 'farm house': 'Farm Houses', 'commercial site': 'Commercial Sites', 'commercial building': 'Commercial Buildings' })[name.toLowerCase()] || name;
    return [String(t.id), label];
  }));
}
export const CATEGORIES = categoryMap();
const clean = (value) => String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const page = (title, description, path, noindex = false) => ({
  title, description, canonical: path ? SITE + path : null, noindex
});
export function routeSeo(pathname, search = '', property = null, categories = CATEGORIES) {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return page(HOME_TITLE, HOME_DESCRIPTION, '/');
  if (path === '/about-us') return page('About Us | Dgate Homes', 'Learn about Dgate Homes and our approach to premium real estate in Bangalore.', path);
  if (path === '/properties') {
    const query = new URLSearchParams(search);
    const type = query.get('property_type_id');
    const category = Object.hasOwn(categories, type) ? categories[type] : null;
    const canonical = path + (category ? '?property_type_id=' + type : '');
    const complex = [...query].some(([key, value]) =>
      !((key === 'property_type_id' && category && query.getAll(key).length === 1) ||
        (key === 'listing_type' && value === 'sale') ||
        (key === 'page' && value === '1') ||
        (key === 'sort' && value === 'newest') ||
        /^utm_/i.test(key) || ['gclid', 'fbclid'].includes(key)));
    return page(category ? category + ' for Sale in Bangalore | Dgate Homes' : 'Properties for Sale in Bangalore | Dgate Homes',
      category ? 'Explore ' + category.toLowerCase() + ' for sale in Bangalore with Dgate Homes. View property details and enquire about available listings.' : 'Explore properties for sale in Bangalore, including apartments, villas and plots. Find your ideal property with Dgate Homes.', complex ? null : canonical, complex);
  }
  if (/^\/properties\/[^/]+$/.test(path)) {
    if (property && property.status === 'published' && property.listing_type === 'sale' && property.slug && path === '/properties/' + encodeURIComponent(property.slug)) {
      const title = clean(property.title);
      const location = clean(property.location);
      return page([title, location].filter(Boolean).join(' in ') + ' | Dgate Homes',
        (clean(property.description) || ('Explore ' + title + ' with Dgate Homes. View property details and enquire.')).slice(0, 160), path);
    }
    return page('Property Details | Dgate Homes', 'Explore property details with Dgate Homes.', null);
  }
  if (/^\/(admin(?:\/|$)|sign-?up(?:\/|$))/.test(path)) return page('Admin Portal | Dgate Homes', '', null, true);
  return page('Page Not Found | Dgate Homes', 'The requested page could not be found.', null, true);
}
export const sitemapPaths = ['/', '/properties', '/about-us'];
export function publishedSale(p) {
  return p?.status === 'published' && p.listing_type === 'sale' && typeof p.slug === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(p.slug);
}
export function seoPaths(properties = [], categories = CATEGORIES) {
  const paths = new Set(sitemapPaths);
  for (const p of properties) {
    if (publishedSale(p) && Object.hasOwn(categories, String(p.property_type_id))) paths.add('/properties?property_type_id=' + p.property_type_id);
  }
  return [...paths];
}
export function sitemapXml(properties = [], categories = CATEGORIES) {
  const paths = new Set(seoPaths(properties, categories));
  for (const p of properties) {
    if (publishedSale(p)) paths.add('/properties/' + encodeURIComponent(p.slug));
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    [...paths].map(path => '  <url><loc>' + SITE + path.replace(/&/g, '&amp;') + '</loc></url>').join('\n') + '\n</urlset>\n';
}
