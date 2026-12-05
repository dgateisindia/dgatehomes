import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { routeSeo } from '../../utils/seo.js';

export function useSeo(metadata, enabled = true) {
  const { title, description, canonical, noindex } = metadata;
  useEffect(() => {
    if (!enabled) return;
    document.title = title;
    function meta(attribute, name, value) {
      let node = document.head.querySelector(`meta[${attribute}="${name}"]`);
      if (!value) { node?.remove(); return; }
      if (!node) {
        node = document.createElement('meta');
        node.setAttribute(attribute, name);
        document.head.append(node);
      }
      node.content = value;
    }
    meta('name', 'description', description);
    meta('name', 'robots', noindex ? 'noindex, follow' : null);
    meta('property', 'og:title', title);
    meta('property', 'og:description', description);
    meta('property', 'og:url', canonical);
    let link = document.head.querySelector('link[rel="canonical"]');
    if (!canonical) link?.remove();
    else {
      if (!link) {
        link = document.createElement('link');
        link.rel = 'canonical';
        document.head.append(link);
      }
      link.href = canonical;
    }
  }, [title, description, canonical, noindex, enabled]);
}

export default function RouteSeo() {
  const { pathname, search } = useLocation();
  useSeo(routeSeo(pathname, search), !/^\/properties\/[^/]+\/?$/.test(pathname));
  return null;
}
