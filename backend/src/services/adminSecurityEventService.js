const { normalizeFilters } = require('../utils/auditFilterValidator');
const adminSecurityEventRepository = require('../repositories/adminSecurityEventRepository');

/**
 * Service to retrieve security events with sanitized filters.
 *
 * @param {Object} queryParams
 * @returns {Promise<Object>}
 */
async function listSecurityEvents(queryParams = {}) {
  const filters = normalizeFilters(queryParams, 'security');

  return adminSecurityEventRepository.getSecurityEvents(filters);
}

/**
 * Service to retrieve distinct filter options for security events.
 *
 * @returns {Promise<Object>}
 */
async function getFilterOptions() {
  return adminSecurityEventRepository.getSecurityEventFilterOptions();
}

module.exports = {
  listSecurityEvents,
  getFilterOptions,
};
