const { propertyMediaFolder } = require('../utils/mediaEnvironmentGuard');
const { parseMediaId } = require('../utils/adminMediaMutation');
const { runMediaMutation } = require('../utils/adminMediaMutation');
const AppError = require('../utils/appError');
const videoUploadRegistryRepository = require('../repositories/videoUploadRegistryRepository');
const { validateVideoIdentity, validateVideoMetadata } = require('../utils/videoAssetValidator');
const config = require('../config/env');
const {
  createSignedVideoUploadParams,
  verifyCloudinaryVideoAsset,
  generateOptimizedVideoUrls,
} = require('../config/cloudinary');
const adminPropertyImageRepository = require('../repositories/adminPropertyImageRepository');
const adminPropertyVideoRepository = require('../repositories/adminPropertyVideoRepository');

/**
 * Validates propertyId and checks that the property exists.
 */
async function ensurePropertyExists(rawPropertyId, connection = undefined) {
  if (
    !['string', 'number'].includes(typeof rawPropertyId) ||
    !/^[1-9][0-9]*$/.test(String(rawPropertyId))
  ) {
    throw new AppError(
      'propertyId must be a valid positive integer',
      400
    );
  }

  const propertyId = Number(rawPropertyId);
  if (!Number.isSafeInteger(propertyId) || propertyId < 1) {
    throw new AppError('propertyId must be a valid positive integer', 400);
  }

  const property = await adminPropertyImageRepository.findActivePropertyById(propertyId, connection);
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

  if (adminContext?.idempotencyKey != null) {
    const reservation =
      await videoUploadRegistryRepository.reserveIdempotentVideoUpload(
        propertyId,
        adminContext.actorClerkId,
        adminContext.idempotencyKey
      );

    const signParams = createSignedVideoUploadParams(
      propertyId,
      reservation.publicId
    );

    return {
      ...signParams,
      uploadToken: reservation.token,
      maxSizeBytes: config.media?.maxVideoSizeBytes || 50 * 1024 * 1024,
      allowedTypes: config.media?.allowedVideoTypes ||
        ["video/mp4", "video/quicktime", "video/webm"],
    };
  }

  const maxVideosPerProperty = config.media?.maxVideosPerProperty || 3;
  const currentCount = await adminPropertyVideoRepository.countVideosByPropertyId(propertyId);

  if (currentCount >= maxVideosPerProperty) {
    throw new AppError(
      `Property already has ${currentCount} video(s). Maximum allowed is ${maxVideosPerProperty} videos per property.`,
      400
    );
  }

  const reservation =
    await videoUploadRegistryRepository.reserveVideoUpload(
      propertyId,
      adminContext.actorClerkId
    );

  const signParams = createSignedVideoUploadParams(
    propertyId,
    reservation.publicId
  );

  return {
    ...signParams,
    uploadToken: reservation.token,
    maxSizeBytes: config.media?.maxVideoSizeBytes || 50 * 1024 * 1024,
    allowedTypes: config.media?.allowedVideoTypes || ['video/mp4', 'video/quicktime', 'video/webm'],
  };
}

/**
 * Verifies newly uploaded Cloudinary video asset and saves record in MySQL.
 * Compensation logic cleans up the Cloudinary video asset if DB persistence fails.
 */
async function savePropertyVideoInternal(rawPropertyId, rawBody = {}, adminContext, mutationInput = null) {
  const { propertyId } = await ensurePropertyExists(rawPropertyId);

  const maxVideosPerProperty = config.media?.maxVideosPerProperty || 3;
  const currentCount = await adminPropertyVideoRepository.countVideosByPropertyId(propertyId);

  if (currentCount >= maxVideosPerProperty) {
    throw new AppError(
      `Property already has ${currentCount} video(s). Maximum allowed is ${maxVideosPerProperty} videos per property.`,
      400
    );
  }

  const publicId = rawBody?.public_id;

  const uploadToken = rawBody?.upload_token;

  await videoUploadRegistryRepository.verifyVideoReservation(
    propertyId,
    adminContext.actorClerkId,
    uploadToken,
    publicId
  );
  if (!publicId) {
    throw new AppError('public_id is required', 400);
  }

  const expectedFolder = propertyMediaFolder(config, propertyId, 'video');

  // 1. Verify asset with Cloudinary Admin API
  validateVideoIdentity(publicId, expectedFolder);

  const verifiedAsset =
    await verifyCloudinaryVideoAsset(
      publicId,
      expectedFolder
    );

  // 2. Validate trusted Cloudinary metadata

  const asset = validateVideoMetadata(
    verifiedAsset,
    publicId,
    config.media?.maxVideoSizeBytes || 50 * 1024 * 1024,
    config.media?.allowedVideoTypes ||
      ['video/mp4', 'video/quicktime', 'video/webm']
  );

  // 3. Generate mobile-compatible delivery URLs (H.264/AAC MP4 & JPG poster)
  const { videoUrl, thumbnailUrl } = generateOptimizedVideoUrls(publicId);

  const rawTitle = rawBody.title ? String(rawBody.title).trim() : '';

  try {
    // 4. Insert into database
    const persistVideo = mutationInput
      ? (id, data, context) =>
          adminPropertyVideoRepository.insertIdempotentPropertyVideo(
            id, data, context, mutationInput
          )
      : (id, data, context) =>
          adminPropertyVideoRepository.insertPropertyVideoTransaction(
            id, data, context
          );

    await persistVideo(
      propertyId,
      {
        title: rawTitle ? rawTitle.slice(0, 255) : null,
        video_url: videoUrl || asset.secure_url,
        cloudinary_public_id: publicId,
        upload_token: uploadToken,
        secure_url: asset.secure_url,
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
    // Never delete an asset solely because metadata saving failed.
    // Durable video cleanup is handled by the registry workflow.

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
async function updatePropertyVideoTitleInternal(rawPropertyId, rawVideoId, rawBody = {}, adminContext, connection = undefined) {
  const { propertyId } = await ensurePropertyExists(rawPropertyId, connection);

  if (
    !['string', 'number'].includes(typeof rawVideoId) ||
    !/^[1-9][0-9]*$/.test(String(rawVideoId))
  ) {
    throw new AppError(
      'videoId must be a valid positive integer',
      400
    );
  }

  const videoId = Number(rawVideoId);
  if (!Number.isSafeInteger(videoId) || videoId < 1) {
    throw new AppError('videoId must be a valid positive integer', 400);
  }

  const existing = await adminPropertyVideoRepository.findVideoByIdAndPropertyId(
    videoId,
    propertyId,
    connection
  );
  if (!existing) {
    throw new AppError('Video not found for this property', 404);
  }

  const rawTitle = rawBody.title !== undefined ? String(rawBody.title).trim() : '';
  await adminPropertyVideoRepository.updateVideoTitleTransaction(
    videoId,
    propertyId,
    rawTitle ? rawTitle.slice(0, 255) : null,
    adminContext, connection
  );

  return adminPropertyVideoRepository.findVideosByPropertyId(propertyId, connection);
}

/**
 * Reorders property videos.
 */
async function reorderPropertyVideosInternal(rawPropertyId, rawBody = {}, adminContext, connection = undefined) {
  const { propertyId } = await ensurePropertyExists(rawPropertyId, connection);

  if (!Array.isArray(rawBody.videos) || rawBody.videos.length === 0) {
    throw new AppError('videos array is required for reordering', 400);
  }

  await adminPropertyVideoRepository.reorderVideosTransaction(
    propertyId,
    rawBody.videos,
    adminContext, connection
  );

  return adminPropertyVideoRepository.findVideosByPropertyId(propertyId, connection);
}

/**
 * Deletes a video from MySQL and Cloudinary.
 */
async function deletePropertyVideoInternal(rawPropertyId, rawVideoId, adminContext, connection = undefined) {
  const { propertyId } = await ensurePropertyExists(rawPropertyId, connection);

  if (
    !['string', 'number'].includes(typeof rawVideoId) ||
    !/^[1-9][0-9]*$/.test(String(rawVideoId))
  ) {
    throw new AppError(
      'videoId must be a valid positive integer',
      400
    );
  }

  const videoId = Number(rawVideoId);
  if (!Number.isSafeInteger(videoId) || videoId < 1) {
    throw new AppError('videoId must be a valid positive integer', 400);
  }

  const existing = await adminPropertyVideoRepository.findVideoByIdAndPropertyId(
    videoId,
    propertyId,
    connection
  );
  if (!existing) {
    throw new AppError('Video not found for this property', 404);
  }

  // 1. Delete from database
  await adminPropertyVideoRepository.deleteVideoTransaction(
    videoId,
    propertyId,
    adminContext, connection
  );

    // Cleanup is processed by the durable media outbox.

  return adminPropertyVideoRepository.findVideosByPropertyId(propertyId, connection);
}

async function updatePropertyVideoTitle(rawPropertyId, rawVideoId, rawBody = {}, adminContext) {
  return runMediaMutation({
    operation: "video.title",
    entityType: "property_video",
    propertyId: rawPropertyId,
    targetId: rawVideoId,
    body: rawBody,
    actorClerkId: adminContext.actorClerkId,
    adminContext
  },
    connection => updatePropertyVideoTitleInternal(rawPropertyId, rawVideoId, rawBody, adminContext, connection),
    propertyId => adminPropertyVideoRepository.findVideosByPropertyId(propertyId)
  );
}

async function reorderPropertyVideos(rawPropertyId, rawBody = {}, adminContext) {
  return runMediaMutation({
    operation: "video.reorder",
    entityType: "property_video",
    propertyId: rawPropertyId,
    targetId: null,
    body: rawBody,
    actorClerkId: adminContext.actorClerkId,
    adminContext
  },
    connection => reorderPropertyVideosInternal(rawPropertyId, rawBody, adminContext, connection),
    propertyId => adminPropertyVideoRepository.findVideosByPropertyId(propertyId)
  );
}

async function deletePropertyVideo(rawPropertyId, rawVideoId, adminContext) {
  return runMediaMutation({
    operation: "video.delete",
    entityType: "property_video",
    propertyId: rawPropertyId,
    targetId: rawVideoId,
    body: null,
    actorClerkId: adminContext.actorClerkId,
    adminContext
  },
    connection => deletePropertyVideoInternal(rawPropertyId, rawVideoId, adminContext, connection),
    propertyId => adminPropertyVideoRepository.findVideosByPropertyId(propertyId)
  );
}

async function savePropertyVideo(rawPropertyId, rawBody = {}, adminContext) {
  if (adminContext?.idempotencyKey == null) {
    return savePropertyVideoInternal(
      rawPropertyId, rawBody, adminContext
    );
  }

  const propertyId = parseMediaId(rawPropertyId);

  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new AppError("Invalid video attachment payload.", 400);
  }

  const input = {
    actorClerkId: adminContext.actorClerkId,
    operation: "video.attach",
    idempotencyKey: adminContext.idempotencyKey,
    payload: { propertyId, body: rawBody }
  };

  const completed =
    await adminPropertyVideoRepository.findCompletedVideoAttachment(
      input, propertyId
    );

  if (completed) {
    return adminPropertyVideoRepository.findVideosByPropertyId(propertyId);
  }

  try {
    return await savePropertyVideoInternal(
      rawPropertyId, rawBody, adminContext, input
    );
  } catch (error) {
    // Another concurrent request may have committed while
    // this request was checking the external video asset.
    // Recheck the durable receipt without repeating a write.
    const recovered =
      await adminPropertyVideoRepository.findCompletedVideoAttachment(
        input, propertyId
      );

    if (recovered) {
      return adminPropertyVideoRepository.findVideosByPropertyId(propertyId);
    }

    throw error;
  }
}

module.exports = {
  getVideoUploadSignature,
  savePropertyVideo,
  getPropertyVideos,
  updatePropertyVideoTitle,
  reorderPropertyVideos,
  deletePropertyVideo,
};
