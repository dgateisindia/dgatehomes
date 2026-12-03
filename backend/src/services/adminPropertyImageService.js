const { propertyMediaFolder } = require('../utils/mediaEnvironmentGuard');
const { parseMediaId } = require('../utils/adminMediaMutation');
const { createImageMutationIdentity } = require('../utils/imageMutationFingerprint');
const { runMediaMutation } = require('../utils/adminMediaMutation');
const AppError = require('../utils/appError');
const mediaUploadRegistryRepository = require('../repositories/mediaUploadRegistryRepository');
const { validateImageBatch } = require('../utils/imageUploadValidator');
const config = require('../config/env');
const {
  uploadBufferToCloudinary,
} = require('../config/cloudinary');
const adminPropertyImageRepository = require('../repositories/adminPropertyImageRepository');

/**
 * Validates propertyId parameter and ensures the property exists.
 */
async function ensurePropertyExists(rawPropertyId, connection = undefined) {
  const propertyId = Number(rawPropertyId);
  if (!Number.isInteger(propertyId) || propertyId < 1) {
    throw new AppError('propertyId must be a valid positive integer', 400);
  }

  const property = await adminPropertyImageRepository.findActivePropertyById(propertyId, connection);
  if (!property) {
    throw new AppError('Property not found', 404);
  }

  return { propertyId, property };
}

/**
 * Uploads one or more images to Cloudinary and persists references in MySQL.
 * Implements compensation cleanup if any upload or DB insert fails.
 */
async function uploadPropertyImagesInternal(rawPropertyId, files, rawBody = {}, adminContext, mutationIdentity = null) {
  validateImageBatch(files);

  const { propertyId, property } = await ensurePropertyExists(rawPropertyId);

  if (!Array.isArray(files) || files.length === 0) {
    throw new AppError('At least one image file is required for upload', 400);
  }

  // Validate property-level maximum images limit (configurable, default 20)
  const maxImagesPerProperty = config.media?.maxImagesPerProperty || 20;
  const currentCount = await adminPropertyImageRepository.countImagesByPropertyId(propertyId);
  if (currentCount + files.length > maxImagesPerProperty) {
    throw new AppError(
      `Property currently has ${currentCount} image(s). Uploading ${files.length} more would exceed the limit of ${maxImagesPerProperty} images per property.`,
      400
    );
  }

  // Parse optional per-file captions / alt_texts if provided
  let captions = [];
  let altTexts = [];
  try {
    if (typeof rawBody.captions === 'string') {
      captions = JSON.parse(rawBody.captions);
    } else if (Array.isArray(rawBody.captions)) {
      captions = rawBody.captions;
    }
  } catch {
    captions = [];
  }

  try {
    if (typeof rawBody.alt_texts === 'string') {
      altTexts = JSON.parse(rawBody.alt_texts);
    } else if (Array.isArray(rawBody.alt_texts)) {
      altTexts = rawBody.alt_texts;
    }
  } catch {
    altTexts = [];
  }

  const folder = propertyMediaFolder(config, propertyId);
  if (mutationIdentity) {
    const claim =
      await adminPropertyImageRepository.beginImageUploadMutation(
        mutationIdentity, propertyId
      );

    if (claim.replayed) {
      return adminPropertyImageRepository.findImagesByPropertyId(propertyId);
    }
  }

  const reservations = [];
  let failureReason = 'upload_failed';
  const uploadedAssets = [];

  try {
    // 1. Upload each file to Cloudinary sequentially to track every created public_id
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const reservation =
        await mediaUploadRegistryRepository.reserveImageUpload(
          propertyId,
          adminContext,
          mutationIdentity
        );

      reservations.push(reservation);

      const uploaded = await uploadBufferToCloudinary(
        file.buffer,
        folder,
        reservation.publicId
      );

      await mediaUploadRegistryRepository.markImageUploaded(
        reservation,
        uploaded
      );

      const rawCaption =
        captions[i] !== undefined
          ? String(captions[i]).trim()
          : rawBody.caption
          ? String(rawBody.caption).trim()
          : '';
      const rawAlt =
        altTexts[i] !== undefined
          ? String(altTexts[i]).trim()
          : rawBody.alt_text
          ? String(rawBody.alt_text).trim()
          : property.title;

      uploadedAssets.push({
        upload_token: reservation.token,
        secure_url: uploaded.secure_url,
        public_id: uploaded.public_id,
        width: uploaded.width,
        height: uploaded.height,
        caption: rawCaption ? rawCaption.slice(0, 255) : null,
        alt_text: rawAlt ? rawAlt.slice(0, 255) : null,
      });
    }

    // 2. Persist references in MySQL within a transaction
    failureReason = 'database_write_failed';
    await adminPropertyImageRepository.insertPropertyImagesTransaction(
      propertyId,
      uploadedAssets,
      adminContext,
      mutationIdentity
    );

    return adminPropertyImageRepository.findImagesByPropertyId(propertyId);
  } catch (error) {
    // Queue cleanup only for unattached reservations.

    const cleanupResults = await Promise.allSettled(
      reservations.map(reservation =>
        mediaUploadRegistryRepository.queueFailedImageUpload(
          reservation,
          failureReason
        )
      )
    );

    for (const result of cleanupResults) {
      if (result.status === 'rejected') {
        console.error(
          '[Media Registry] Cleanup scheduling failed; reconciliation required'
        );
      }
    }

    throw error;
  }
}

/**
 * Sets an image as the single cover image for a property.
 */
async function setPropertyCoverImageInternal(rawPropertyId, rawImageId, adminContext, connection = undefined) {
  const { propertyId } = await ensurePropertyExists(rawPropertyId, connection);
  const imageId = Number(rawImageId);
  if (!Number.isInteger(imageId) || imageId < 1) {
    throw new AppError('imageId must be a valid positive integer', 400);
  }

  const existingImage = await adminPropertyImageRepository.findImageByIdAndPropertyId(
    imageId,
    propertyId,
    connection
  );
  if (!existingImage) {
    throw new AppError('Image not found for this property', 404);
  }

  await adminPropertyImageRepository.setCoverImageTransaction(
    propertyId,
    imageId,
    adminContext, connection
  );

  return adminPropertyImageRepository.findImagesByPropertyId(propertyId, connection);
}

/**
 * Reorders images for a property inside a transaction.
 */
async function reorderPropertyImagesInternal(rawPropertyId, rawBody = {}, adminContext, connection = undefined) {
  const { propertyId } = await ensurePropertyExists(rawPropertyId, connection);

  if (!rawBody || !Array.isArray(rawBody.images) || rawBody.images.length === 0) {
    throw new AppError('images array is required and must not be empty', 400);
  }

  const seenIds = new Set();
  const seenSortOrders = new Set();
  const parsedItems = [];

  for (const item of rawBody.images) {
    if (!item || typeof item !== 'object') {
      throw new AppError('Each entry in images must be an object with id and sort_order', 400);
    }

    const id = Number(item.id);
    const sortOrder = Number(item.sort_order);

    if (!Number.isInteger(id) || id < 1) {
      throw new AppError('All image IDs in reorder payload must be positive integers', 400);
    }

    if (!Number.isInteger(sortOrder) || sortOrder < 0) {
      throw new AppError('All sort_order values must be non-negative integers', 400);
    }

    if (seenIds.has(id)) {
      throw new AppError(`Duplicate image id (${id}) in reorder request`, 400);
    }
    if (seenSortOrders.has(sortOrder)) {
      throw new AppError(
        `Duplicate sort_order (${sortOrder}) in reorder request is not allowed`,
        400
      );
    }

    seenIds.add(id);
    seenSortOrders.add(sortOrder);
    parsedItems.push({ id, sort_order: sortOrder });
  }

  // Sort by requested sort_order and normalize to 1..N sequence
  parsedItems.sort((a, b) => a.sort_order - b.sort_order);
  const normalizedItems = parsedItems.map((item, idx) => ({
    id: item.id,
    sort_order: idx + 1,
  }));

  try {
    await adminPropertyImageRepository.reorderImagesTransaction(
      propertyId,
      normalizedItems,
      adminContext, connection
    );
  } catch (err) {
    if (err.code === 'INVALID_IMAGE_OWNERSHIP') {
      throw new AppError(err.message, 400);
    }
    throw err;
  }

  return adminPropertyImageRepository.findImagesByPropertyId(propertyId, connection);
}

/**
 * Updates image metadata (caption and alt_text only).
 */
async function updatePropertyImageMetadataInternal(
  rawPropertyId,
  rawImageId,
  rawBody = {},
  adminContext, connection = undefined
) {
  const { propertyId } = await ensurePropertyExists(rawPropertyId, connection);
  const imageId = Number(rawImageId);
  if (!Number.isInteger(imageId) || imageId < 1) {
    throw new AppError('imageId must be a valid positive integer', 400);
  }

  if (!rawBody || typeof rawBody !== 'object') {
    throw new AppError('Invalid request body', 400);
  }

  // Reject attempts to modify immutable image reference fields
  const forbiddenFields = ['cloudinary_public_id', 'image_url', 'property_id'];
  for (const field of forbiddenFields) {
    if (rawBody[field] !== undefined) {
      throw new AppError(`Modifying ${field} is not permitted`, 400);
    }
  }

  const existingImage = await adminPropertyImageRepository.findImageByIdAndPropertyId(
    imageId,
    propertyId,
    connection
  );
  if (!existingImage) {
    throw new AppError('Image not found for this property', 404);
  }

  let caption = existingImage.caption;
  if (rawBody.caption !== undefined) {
    if (rawBody.caption === null || String(rawBody.caption).trim() === '') {
      caption = null;
    } else {
      const capStr = String(rawBody.caption).trim();
      if (capStr.length > 255) {
        throw new AppError('caption must not exceed 255 characters', 400);
      }
      caption = capStr;
    }
  }

  let altText = existingImage.alt_text;
  if (rawBody.alt_text !== undefined) {
    if (rawBody.alt_text === null || String(rawBody.alt_text).trim() === '') {
      altText = null;
    } else {
      const altStr = String(rawBody.alt_text).trim();
      if (altStr.length > 255) {
        throw new AppError('alt_text must not exceed 255 characters', 400);
      }
      altText = altStr;
    }
  }

  await adminPropertyImageRepository.updateImageMetadataTransaction(
    propertyId,
    imageId,
    { caption, alt_text: altText },
    existingImage,
    adminContext, connection
  );

  return adminPropertyImageRepository.findImagesByPropertyId(propertyId, connection);
}

/**
 * Deletes a property image from Cloudinary and MySQL.
 * Promotes the lowest sort_order remaining image if the cover image was deleted.
 */
async function deletePropertyImageInternal(rawPropertyId, rawImageId, adminContext, connection = undefined) {
  const { propertyId } = await ensurePropertyExists(rawPropertyId, connection);
  const imageId = Number(rawImageId);
  if (!Number.isInteger(imageId) || imageId < 1) {
    throw new AppError('imageId must be a valid positive integer', 400);
  }

  const existingImage = await adminPropertyImageRepository.findImageByIdAndPropertyId(
    imageId,
    propertyId,
    connection
  );
  if (!existingImage) {
    throw new AppError('Image not found for this property', 404);
  }

  // Remove reference and queue cleanup atomically in MySQL.
  await adminPropertyImageRepository.deleteImageTransaction(
    propertyId,
    existingImage,
    adminContext, connection
  );

  return adminPropertyImageRepository.findImagesByPropertyId(propertyId, connection);
}

async function setPropertyCoverImage(rawPropertyId, rawImageId, adminContext) {
  return runMediaMutation({
    operation: "image.cover",
    entityType: "property_image",
    propertyId: rawPropertyId,
    targetId: rawImageId,
    body: null,
    actorClerkId: adminContext.clerkUserId,
    adminContext
  },
    connection => setPropertyCoverImageInternal(rawPropertyId, rawImageId, adminContext, connection),
    propertyId => adminPropertyImageRepository.findImagesByPropertyId(propertyId)
  );
}

async function reorderPropertyImages(rawPropertyId, rawBody = {}, adminContext) {
  return runMediaMutation({
    operation: "image.reorder",
    entityType: "property_image",
    propertyId: rawPropertyId,
    targetId: null,
    body: rawBody,
    actorClerkId: adminContext.clerkUserId,
    adminContext
  },
    connection => reorderPropertyImagesInternal(rawPropertyId, rawBody, adminContext, connection),
    propertyId => adminPropertyImageRepository.findImagesByPropertyId(propertyId)
  );
}

async function updatePropertyImageMetadata(rawPropertyId, rawImageId, rawBody = {}, adminContext) {
  return runMediaMutation({
    operation: "image.metadata",
    entityType: "property_image",
    propertyId: rawPropertyId,
    targetId: rawImageId,
    body: rawBody,
    actorClerkId: adminContext.clerkUserId,
    adminContext
  },
    connection => updatePropertyImageMetadataInternal(rawPropertyId, rawImageId, rawBody, adminContext, connection),
    propertyId => adminPropertyImageRepository.findImagesByPropertyId(propertyId)
  );
}

async function deletePropertyImage(rawPropertyId, rawImageId, adminContext) {
  return runMediaMutation({
    operation: "image.delete",
    entityType: "property_image",
    propertyId: rawPropertyId,
    targetId: rawImageId,
    body: null,
    actorClerkId: adminContext.clerkUserId,
    adminContext
  },
    connection => deletePropertyImageInternal(rawPropertyId, rawImageId, adminContext, connection),
    propertyId => adminPropertyImageRepository.findImagesByPropertyId(propertyId)
  );
}

async function uploadPropertyImages(rawPropertyId, files, rawBody = {}, adminContext) {
  if (adminContext?.idempotencyKey == null) {
    return uploadPropertyImagesInternal(
      rawPropertyId, files, rawBody, adminContext
    );
  }

  validateImageBatch(files);

  const propertyId = parseMediaId(rawPropertyId);

  const identity = createImageMutationIdentity(
    propertyId, files, rawBody, adminContext
  );

  const completed =
    await adminPropertyImageRepository.findCompletedImageUpload(
      identity, propertyId
    );

  if (completed) {
    return adminPropertyImageRepository.findImagesByPropertyId(propertyId);
  }

  try {
    return await uploadPropertyImagesInternal(
      rawPropertyId, files, rawBody, adminContext, identity
    );
  } catch (error) {
    // A committed attachment may have raced with preflight
    // validation. Recover only from a verified completed receipt.
    // Never restart an uncertain external upload automatically.
    if (error.code === "IDEMPOTENCY_CONFLICT" ||
        error.code === "IDEMPOTENCY_IN_PROGRESS") {
      throw error;
    }

    try {
      const recovered =
        await adminPropertyImageRepository.findCompletedImageUpload(
          identity, propertyId
        );

      if (recovered) {
        return adminPropertyImageRepository.findImagesByPropertyId(propertyId);
      }
    } catch (lookupError) {
      if (lookupError.code !== "IDEMPOTENCY_IN_PROGRESS") {
        throw lookupError;
      }
    }

    throw error;
  }
}

module.exports = {
  uploadPropertyImages,
  setPropertyCoverImage,
  reorderPropertyImages,
  updatePropertyImageMetadata,
  deletePropertyImage,
};
