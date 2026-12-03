
export function resolveApiBaseUrl(explicit, hostname = '') {
  const host = String(hostname).toLowerCase().replace(/\.$/, '');

  const configured =
    typeof explicit === 'string' ? explicit.trim() : '';

  const productionHost =
    host === 'dgatehomes.com' ||
    host.endsWith('.dgatehomes.com');

  const candidate = configured || (
    productionHost
      ? 'https://api.dgatehomes.com/api'
      : 'http://localhost:5001/api'
  );

  let url;

  try {
    url = new URL(candidate);
  } catch {
    throw new Error('Invalid API base URL configuration.');
  }

  const loopback = [
    'localhost',
    '127.0.0.1',
    '[::1]'
  ].includes(url.hostname);

  if (productionHost && loopback) {
    throw new Error(
      'Production website cannot use a localhost API.'
    );
  }

  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && loopback)
    )
  ) {
    throw new Error('Unsafe API base URL configuration.');
  }

  if (!configured && host && !productionHost &&
      !['localhost', '127.0.0.1', '[::1]'].includes(host)) {
    throw new Error('API base URL must be configured for this hostname.');
  }

  return url.href.replace(/\/+$/, '');
}

export const API_BASE_URL = resolveApiBaseUrl(
  import.meta.env?.VITE_API_BASE_URL,
  typeof window !== 'undefined'
    ? window.location.hostname
    : ''
);
