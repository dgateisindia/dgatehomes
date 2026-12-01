const AppError = require('../utils/appError');
const config = require('../config/env');
const {
  createSignedVideoUploadParams,
  verifyCloudinaryVideoAsset,
  generateOptimizedVideoUrls,
  deleteVideoFromCloudinary,
} = require('../config/cloudinary');
const adminPropertyImageRepository = require('../repositories/adminPropertyImageRepository');
const adminPropertyVideoRepository = require('../repositories/adminPropertyVideoRepository');

/**
 * Validates propertyId and checks that the property exists.
 */
async function ensurePropertyExists(rawPropertyId) {
  const propertyId = Number(rawPropertyId);
  if (!Number.isInteger(propertyId) || propertyId < 1) {
    throw new AppError('propertyId must be a valid positive integer', 400);
  }

  const property = await adminPropertyImageRepository.findActivePropertyById(propertyId);
  if (!property) {
    throw new AppError('Property not found', 404);
  }

  return { propertyId, property };
}

/**
 * Generates signed upload authorization parameters for direct client upload to Cloudinary.
 */
async function getVideoUploadSignature(rawPropertyId, adminContext) {
  const { propertyId } = await ensurePropertyExists(rawPropertyId);

  const maxVideosPerProperty = config.media?.maxVideosPerProperty || 3;
  const currentCount = await adminPropertyVideoRepository.countVideosByPropertyId(propertyId);

  if (currentCount >= maxVideosPerProperty) {
    throw new AppError(
      `Property already has ${currentCount} video(s). Maximum allowed is ${maxVideosPerProperty} videos per property.`,
      400
    );
  }

  const signParams = createSignedVideoUploadParams(propertyId);

  return {
    ...signParams,
    maxSizeBytes: config.media?.maxVideoSizeBytes || 50 * 1024 * 1024,
    allowedTypes: config.media?.allowedVideoTypes || ['video/mp4', 'video/quicktime', 'video/webm'],
  };
}

/**
 * Verifies newly uploaded Cloudinary video asset and saves record in MySQL.
 * Compensation logic cleans up the Cloudinary video asset if DB persistence fails.
 */
async function savePropertyVideo(rawPropertyId, rawBody = {}, adminContext) {
  const { propertyId } = await ensurePropertyExists(rawPropertyId);

  const maxVideosPerProperty = config.media?.maxVideosPerProperty || 3;
  const currentCount = await adminPropertyVideoRepository.countVideosByPropertyId(propertyId);

  if (currentCount >= maxVideosPerProperty) {
    throw new AppError(
      `Property already has ${currentCount} video(s). Maximum allowed is ${maxVideosPerProperty} videos per property.`,
      400
    );
  }

  const publicId = String(rawBody.public_id || '').trim();
  if (!publicId) {
    throw new AppError('public_id is required', 400);
  }

  const expectedFolder = `dgate-homes/properties/${propertyId}/videos`;

  // 1. Verify asset with Cloudinary Admin API
  const asset = await verifyCloudinaryVideoAsset(publicId, expectedFolder);

  // 2. Validate file size (max 50 MB by default)
  const maxBytes = config.media?.maxVideoSizeBytes || 50 * 1024 * 1024;
  if (asset.bytes > maxBytes) {
    // Delete oversized video asset from Cloudinary
    await deleteVideoFromCloudinary(publicId).catch(() => {});
    throw new AppError(
      `Video file size (${(asset.bytes / (1024 * 1024)).toFixed(2)} MB) exceeds the limit of ${(maxBytes / (1024 * 1024)).toFixed(0)} MB.`,
      400
    );
  }

  // 3. Generate mobile-compatible delivery URLs (H.264/AAC MP4 & JPG poster)
  const { videoUrl, thumbnailUrl } = generateOptimizedVideoUrls(publicId);

  const rawTitle = rawBody.title ? String(rawBody.title).trim() : '';

  try {
    // 4. Insert into database
    await adminPropertyVideoRepository.insertPropertyVideoTransaction(
      propertyId,
      {
        title: rawTitle ? rawTitle.slice(0, 255) : null,
        video_url: videoUrl || asset.secure_url,
        cloudinary_public_id: publicId,
        thumbnail_url: thumbnailUrl || null,
        duration_seconds: asset.duration,
        file_size_bytes: asset.bytes,
        width_px: asset.width,
        height_px: asset.height,
        format: asset.format,
      },
      adminContext
    );

    return adminPropertyVideoRepository.findVideosByPropertyId(propertyId);
  } catch (dbError) {
    // Compensation logic: clean up video asset from Cloudinary
    console.warn(
      `[Video Compensation] Deleting Cloudinary asset ${publicId} after DB failure for property ${propertyId}`
    );
    await deleteVideoFromCloudinary(publicId).catch((err) =>
      console.error('[Video Compensation Error]', err.message)
    );
    throw dbError;
  }
}

/**
 * Lists all videos for a property.
 */
async function getPropertyVideos(rawPropertyId) {
  const { propertyId } = await ensurePropertyExists(rawPropertyId);
  return adminPropertyVideoRepository.findVideosByPropertyId(propertyId);
}

/**
 * Updates video title.
 */
async function updatePropertyVideoTitle(rawPropertyId, rawVideoId, rawBody = {}, adminContext) {
  const { propertyId } = await ensurePropertyExists(rawPropertyId);

  const videoId = Number(rawVideoId);
  if (!Number.isInteger(videoId) || videoId < 1) {
    throw new AppError('videoId must be a valid positive integer', 400);
  }

  const existing = await adminPropertyVideoRepository.findVideoByIdAndPropertyId(
    videoId,
    propertyId
  );
  if (!existing) {
    throw new AppError('Video not found for this property', 404);
  }

  const rawTitle = rawBody.title !== undefined ? String(rawBody.title).trim() : '';
  await adminPropertyVideoRepository.updateVideoTitleTransaction(
    videoId,
    propertyId,
    rawTitle ? rawTitle.slice(0, 255) : null,
    adminContext
  );

  return adminPropertyVideoRepository.findVideosByPropertyId(propertyId);
}

/**
 * Reorders property videos.
 */
async function reorderPropertyVideos(rawPropertyId, rawBody = {}, adminContext) {
  const { propertyId } = await ensurePropertyExists(rawPropertyId);

  if (!Array.isArray(rawBody.videos) || rawBody.videos.length === 0) {
    throw new AppError('videos array is required for reordering', 400);
  }

  await adminPropertyVideoRepository.reorderVideosTransaction(
    propertyId,
    rawBody.videos,
    adminContext
  );

  return adminPropertyVideoRepository.findVideosByPropertyId(propertyId);
}

/**
 * Deletes a video from MySQL and Cloudinary.
 */
async function deletePropertyVideo(rawPropertyId, rawVideoId, adminContext) {
  const { propertyId } = await ensurePropertyExists(rawPropertyId);

  const videoId = Number(rawVideoId);
  if (!Number.isInteger(videoId) || videoId < 1) {
    throw new AppError('videoId must be a valid positive integer', 400);
  }

  const existing = await adminPropertyVideoRepository.findVideoByIdAndPropertyId(
    videoId,
    propertyId
  );
  if (!existing) {
    throw new AppError('Video not found for this property', 404);
  }

  // 1. Delete from database
  await adminPropertyVideoRepository.deleteVideoTransaction(
    videoId,
    propertyId,
    adminContext
  );

  // 2. Delete from Cloudinary using resource_type: 'video'
  if (existing.cloudinary_public_id) {
    await deleteVideoFromCloudinary(existing.cloudinary_public_id).catch((err) =>
      console.warn(`[Cloudinary Warning] Video deletion failed for ${existing.cloudinary_public_id}:`, err.message)
    );
  }

  return adminPropertyVideoRepository.findVideosByPropertyId(propertyId);
}

module.exports = {
  getVideoUploadSignature,
  savePropertyVideo,
  getPropertyVideos,
  updatePropertyVideoTitle,
  reorderPropertyVideos,
  deletePropertyVideo,
};
