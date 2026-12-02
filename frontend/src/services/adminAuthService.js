import { fetchWithApiTimeout } from './apiTransport.js';
import { validateAdminProfile } from '../utils/adminAuthorizationState';
import { API_BASE_URL } from '../config/api.js';

/**
 * Fetches the authenticated administrator's profile from the backend.
 *
 * @param {string} token - Clerk session Bearer token
 * @returns {Promise<{ clerkUserId: string, displayName: string, role: string }>}
 */

export async function getAdminMe(
  token,
  { signal, expectedUserId } = {}
) {
  if (!token) {
    const error = new Error('Authentication token required.');

    error.status = 401;

    throw error;
  }

  const response = await fetchWithApiTimeout(
    API_BASE_URL + '/admin/me',
    {
      method: 'GET',
      signal,
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token
      }
    }
  );

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error('Authorization request failed.');

    error.status = response.status;

    throw error;
  }

  return validateAdminProfile(data, expectedUserId);
}
