const { adminIdentityLimiter, adminMediaLimiter } = require('../middleware/adminRateLimiter');
const config = require('../config/env');
const express = require('express');
const { clerkMiddleware } = require('@clerk/express');
const { requireAuth, requireAdmin, requireSuperAdmin } = require('../middleware/adminAuth');
const { uploadPropertyImagesMiddleware } = require('../middleware/uploadMiddleware');
const adminAuthController = require('../controllers/adminAuthController');
const adminDashboardController = require('../controllers/adminDashboardController');
const adminPropertyController = require('../controllers/adminPropertyController');
const adminPropertyImageController = require('../controllers/adminPropertyImageController');
const adminPropertyVideoController = require('../controllers/adminPropertyVideoController');
const adminEnquiryController = require('../controllers/adminEnquiryController');
const adminMasterDataController = require('../controllers/adminMasterDataController');
const adminSettingsController = require('../controllers/adminSettingsController');
const adminAuditLogController = require('../controllers/adminAuditLogController');
const adminSecurityEventController = require('../controllers/adminSecurityEventController');

const router = express.Router();

// Apply Clerk middleware to parse session cookies or Authorization: Bearer JWTs
router.use(clerkMiddleware({
  authorizedParties: config.clerk.authorizedParties
}));

/**
 * GET /api/admin/me
 * Protected endpoint returning the authenticated and authorized admin's profile.
 */
router.get('/me', requireAuth, adminIdentityLimiter, adminAuthController.getCurrentAdmin);

/**
 * GET /api/admin/dashboard/summary
 * Protected endpoint returning aggregate metrics and recent activities for the admin dashboard.
 */
router.get(
  '/dashboard/summary',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminDashboardController.getDashboardSummary
);

/**
 * Admin Selector Endpoints
 */
router.get('/admins', requireAuth, requireAdmin, adminIdentityLimiter, adminEnquiryController.listActiveAdmins);

/**
 * Admin Master Data Management Endpoints
 */
// 1. Amenities
router.get('/amenities', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.listAmenities);
router.post('/amenities', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.createAmenity);
router.put('/amenities/:id', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.updateAmenity);
router.patch('/amenities/:id/status', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.toggleAmenityStatus);

// 2. Property Types
router.get('/property-types', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.listPropertyTypes);
router.post('/property-types', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.createPropertyType);
router.put('/property-types/:id', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.updatePropertyType);
router.patch('/property-types/:id/status', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.togglePropertyTypeStatus);

// 3. Property Tags
router.get('/tags', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.listTags);
router.post('/tags', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.createTag);
router.put('/tags/:id', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.updateTag);
router.patch('/tags/:id/status', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.toggleTagStatus);

// 4. Projects & Nested Unit Types
router.get('/projects', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.listProjects);
router.get('/projects/:id', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.getProjectById);
router.post('/projects', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.createProject);
router.put('/projects/:id', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.updateProject);
router.patch('/projects/:id/status', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.updateProjectStatus);

router.get('/projects/:projectId/unit-types', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.listProjectUnitTypes);
router.post('/projects/:projectId/unit-types', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.createProjectUnitType);
router.put('/projects/:projectId/unit-types/:unitTypeId', requireAuth, requireAdmin, adminIdentityLimiter, adminMasterDataController.updateProjectUnitType);

/**
 * Admin Property Management Endpoints
 */
router.get('/properties', requireAuth, requireAdmin, adminIdentityLimiter, adminPropertyController.listProperties);
router.get('/properties/:id', requireAuth, requireAdmin, adminIdentityLimiter, adminPropertyController.getPropertyById);
router.post('/properties', requireAuth, requireAdmin, adminIdentityLimiter, adminPropertyController.createProperty);
router.put('/properties/:id', requireAuth, requireAdmin, adminIdentityLimiter, adminPropertyController.updateProperty);
router.patch(
  '/properties/:id/status',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminPropertyController.updatePropertyStatus
);

/**
 * Admin Property Image Management Endpoints
 * Note: /reorder is mounted before /:imageId to prevent route parameter collision.
 */
router.post(
  '/properties/:propertyId/images',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminMediaLimiter, uploadPropertyImagesMiddleware,
  adminPropertyImageController.uploadImages
);
router.patch(
  '/properties/:propertyId/images/reorder',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminMediaLimiter, adminPropertyImageController.reorderImages
);
router.patch(
  '/properties/:propertyId/images/:imageId',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminMediaLimiter, adminPropertyImageController.updateImageMetadata
);
router.patch(
  '/properties/:propertyId/images/:imageId/cover',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminMediaLimiter, adminPropertyImageController.setCoverImage
);
router.delete(
  '/properties/:propertyId/images/:imageId',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminMediaLimiter, adminPropertyImageController.deleteImage
);

/**
 * Admin Property Video Management Endpoints
 * Note: /reorder and /sign-upload are mounted before /:videoId to prevent route parameter collision.
 */
router.post(
  '/properties/:propertyId/videos/sign-upload',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminMediaLimiter, adminPropertyVideoController.getVideoUploadSignature
);
router.post(
  '/properties/:propertyId/videos',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminMediaLimiter, adminPropertyVideoController.saveVideo
);
router.get(
  '/properties/:propertyId/videos',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminPropertyVideoController.listVideos
);
router.patch(
  '/properties/:propertyId/videos/reorder',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminMediaLimiter, adminPropertyVideoController.reorderVideos
);
router.patch(
  '/properties/:propertyId/videos/:videoId',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminMediaLimiter, adminPropertyVideoController.updateVideoTitle
);
router.delete(
  '/properties/:propertyId/videos/:videoId',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminMediaLimiter, adminPropertyVideoController.deleteVideo
);

/**
 * Admin Enquiry Management Endpoints
 */
router.get('/enquiries', requireAuth, requireAdmin, adminIdentityLimiter, adminEnquiryController.listEnquiries);
router.get('/enquiries/:id', requireAuth, requireAdmin, adminIdentityLimiter, adminEnquiryController.getEnquiryById);
router.patch(
  '/enquiries/:id/status',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminEnquiryController.updateEnquiryStatus
);
router.patch(
  '/enquiries/:id/assign',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminEnquiryController.assignEnquiry
);
router.post(
  '/enquiries/:id/follow-up',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminEnquiryController.addEnquiryFollowUp
);
router.post(
  '/enquiries/:id/note',
  requireAuth,
  requireAdmin,
  adminIdentityLimiter, adminEnquiryController.addEnquiryNote
);

/**
 * Admin Application Settings Endpoint (Read-only configuration)
 */
router.get('/settings', requireAuth, requireAdmin, adminIdentityLimiter, adminSettingsController.getSettings);

/**
 * Super Admin Operational & Observability Endpoints
 */
// Audit Logs (admin_activity_logs)
router.get('/audit-logs', requireAuth, requireSuperAdmin, adminIdentityLimiter, adminAuditLogController.getAuditLogs);
router.get(
  '/audit-logs/filters',
  requireAuth,
  requireSuperAdmin,
  adminIdentityLimiter, adminAuditLogController.getAuditLogFilters
);

// Security Events (security_events)
router.get(
  '/security-events',
  requireAuth,
  requireSuperAdmin,
  adminIdentityLimiter, adminSecurityEventController.getSecurityEvents
);
router.get(
  '/security-events/filters',
  requireAuth,
  requireSuperAdmin,
  adminIdentityLimiter, adminSecurityEventController.getSecurityEventFilters
);

module.exports = router;

