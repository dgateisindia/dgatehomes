import { fetchWithApiTimeout } from './apiTransport.js';
import { validateDashboardSummary } from '../utils/dashboardSummaryValidator';
import { API_BASE_URL } from '../config/api.js';

/**
 * Fetches aggregate dashboard metrics, recent enquiries, and recent properties from backend.
 *
 * @param {string} token - Clerk session Bearer token
 * @returns {Promise<{ summary: Object, recentEnquiries: Array, recentProperties: Array }>}
 */
export async function getDashboardSummary(token, { signal } = {}) {
  if (!token) {
    throw new Error('Authentication token is required to fetch dashboard summary.');
  }

  const response = await fetchWithApiTimeout(`${API_BASE_URL}/admin/dashboard/summary`, {
    method: 'GET',
    signal,
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.message || `Request failed with status ${response.status}`);
    error.status = response.status;
    error.success = false;
    throw error;
  }

  return validateDashboardSummary(data);
}
