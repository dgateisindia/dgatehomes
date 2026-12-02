import { fetchWithApiTimeout } from './apiTransport.js';
import { API_BASE_URL as BASE_URL } from '../config/api.js';

/**
 * Custom API client handling requests, query serialization, and standardized errors.
 */
export async function apiClient(endpoint, { method = 'GET', data, params, headers = {}, signal } = {}) {
  let url = `${BASE_URL.replace(/\/$/, '')}/${endpoint.replace(/^\//, '')}`;

  if (params && Object.keys(params).length > 0) {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '') {
        searchParams.append(key, String(val));
      }
    });
    const queryString = searchParams.toString();
    if (queryString) {
      url += `?${queryString}`;
    }
  }

  const options = {
    method,
    signal,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  };

  if (data && method !== 'GET') {
    options.body = JSON.stringify(data);
  }

  try {
    const response = await fetchWithApiTimeout(url, options);
    const result = await response.json().catch(() => null);

    if (!response.ok) {
      const errorMessage =
        result?.message || result?.error || `Request failed with status ${response.status}`;
      const error = new Error(errorMessage);
      error.status = response.status;
      error.data = result;
      throw error;
    }

    return result;
  } catch (error) {
    if (!error.status) {
      // Network, CORS, or SSL connection failure
      if (error.name === 'TypeError' && (error.message === 'Failed to fetch' || error.message === 'Load failed' || !error.message)) {
        error.message = 'Unable to connect to Dgate Homes server. Please check your connection or try again.';
      } else {
        error.message = error.message || 'Unable to connect to Dgate Homes server. Please check your connection.';
      }
    }
    throw error;
  }
}
