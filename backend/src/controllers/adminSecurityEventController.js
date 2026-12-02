const { logFailure } = require('../utils/safeServerLogger');
const adminSecurityEventService = require('../services/adminSecurityEventService');

/**
 * GET /api/admin/security-events
 * Retrieves paginated security events.
 * Protected by requireSuperAdmin.
 */
async function getSecurityEvents(req, res) {
  try {
    const result = await adminSecurityEventService.listSecurityEvents(req.query);
    return res.status(200).json({
      success: true,
      data: result.events,
      pagination: result.pagination,
    });
  } catch (error) {
    if (error.isOperational === true && error.statusCode === 400) {
      return res.status(400).json({
        success: false,
        message: error.message,
        request_id: req.id || null
      });
    }
    logFailure('security_query', error, req, error.statusCode || 500);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve security events.',
    });
  }
}

/**
 * GET /api/admin/security-events/filters
 * Retrieves distinct event types and severities for filter dropdowns.
 */
async function getSecurityEventFilters(req, res) {
  try {
    const filters = await adminSecurityEventService.getFilterOptions();
    return res.status(200).json({
      success: true,
      data: filters,
    });
  } catch (error) {
    logFailure('security_query', error, req, error.statusCode || 500);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve security filter options.',
    });
  }
}

module.exports = {
  getSecurityEvents,
  getSecurityEventFilters,
};
