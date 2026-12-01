const adminPropertyVideoService = require('../services/adminPropertyVideoService');

function buildAdminContext(req) {
  return {
    actorClerkId: req.auth?.userId || req.adminUser?.clerk_id || null,
    ipAddress: req.ip || req.headers['x-forwarded-for'] || null,
    userAgent: req.headers['user-agent'] || null,
  };
}

async function getVideoUploadSignature(req, res, next) {
  try {
    const { propertyId } = req.params;
    const adminContext = buildAdminContext(req);
    const result = await adminPropertyVideoService.getVideoUploadSignature(
      propertyId,
      adminContext
    );

    return res.status(200).json({
      success: true,
      message: 'Upload signature generated successfully',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

async function saveVideo(req, res, next) {
  try {
    const { propertyId } = req.params;
    const adminContext = buildAdminContext(req);
    const videos = await adminPropertyVideoService.savePropertyVideo(
      propertyId,
      req.body,
      adminContext
    );

    return res.status(201).json({
      success: true,
      message: 'Video metadata saved successfully',
      data: videos,
    });
  } catch (error) {
    return next(error);
  }
}

async function listVideos(req, res, next) {
  try {
    const { propertyId } = req.params;
    const videos = await adminPropertyVideoService.getPropertyVideos(propertyId);

    return res.status(200).json({
      success: true,
      data: videos,
    });
  } catch (error) {
    return next(error);
  }
}

async function updateVideoTitle(req, res, next) {
  try {
    const { propertyId, videoId } = req.params;
    const adminContext = buildAdminContext(req);
    const videos = await adminPropertyVideoService.updatePropertyVideoTitle(
      propertyId,
      videoId,
      req.body,
      adminContext
    );

    return res.status(200).json({
      success: true,
      message: 'Video title updated successfully',
      data: videos,
    });
  } catch (error) {
    return next(error);
  }
}

async function reorderVideos(req, res, next) {
  try {
    const { propertyId } = req.params;
    const adminContext = buildAdminContext(req);
    const videos = await adminPropertyVideoService.reorderPropertyVideos(
      propertyId,
      req.body,
      adminContext
    );

    return res.status(200).json({
      success: true,
      message: 'Videos reordered successfully',
      data: videos,
    });
  } catch (error) {
    return next(error);
  }
}

async function deleteVideo(req, res, next) {
  try {
    const { propertyId, videoId } = req.params;
    const adminContext = buildAdminContext(req);
    const videos = await adminPropertyVideoService.deletePropertyVideo(
      propertyId,
      videoId,
      adminContext
    );

    return res.status(200).json({
      success: true,
      message: 'Video deleted successfully',
      data: videos,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getVideoUploadSignature,
  saveVideo,
  listVideos,
  updateVideoTitle,
  reorderVideos,
  deleteVideo,
};
