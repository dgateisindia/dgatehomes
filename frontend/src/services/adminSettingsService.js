import { fetchWithApiTimeout } from './apiTransport.js';
import { API_BASE_URL } from '../config/api.js';

/**
 * Fetches sanitized application settings and runtime configuration.
 * Requires admin authentication.
 *
 * @param {string} token - Clerk authorization JWT
 * @returns {Promise<Object>}
 */
export async function getAdminSettings(token) {
  if (!token) throw new Error('Authentication token is required.');

  const response = await fetchWithApiTimeout(`${API_BASE_URL}/admin/settings`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message || `Request failed with status ${response.status}`);
    error.status = response.status;
    throw error;
  }

  return data.data;
}
