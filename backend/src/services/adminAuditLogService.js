const { normalizeFilters } = require('../utils/auditFilterValidator');
const adminAuditLogRepository = require('../repositories/adminAuditLogRepository');

/**
 * Service to retrieve audit logs with sanitized filters.
 *
 * @param {Object} queryParams
 * @returns {Promise<Object>}
 */
async function listAuditLogs(queryParams = {}) {
  const filters = normalizeFilters(queryParams, 'audit');

  return adminAuditLogRepository.getAuditLogs(filters);
}

/**
 * Service to retrieve distinct filter options for audit log search.
 *
 * @returns {Promise<Object>}
 */
async function getFilterOptions() {
  return adminAuditLogRepository.getAuditLogFilterOptions();
}

module.exports = {
  listAuditLogs,
  getFilterOptions,
};
