const { mapCloudinaryError } = require('../utils/cloudinaryErrorMapper');
const cloudinary = require('cloudinary').v2;
const config = require('./env');
const { assertMediaEnvironment, propertyMediaFolder, assertMediaPublicId } = require('../utils/mediaEnvironmentGuard');
const AppError = require('../utils/appError');
const { validateVideoIdentity } = require('../utils/videoAssetValidator');

/**
 * Configure Cloudinary Node SDK using credentials from environment variables.
 * Never logs or exposes CLOUDINARY_API_SECRET.
 */
cloudinary.config({
  cloud_name: config.cloudinary.cloudName,
  api_key: config.cloudinary.apiKey,
  api_secret: config.cloudinary.apiSecret,
  secure: true,
});

/**
 * Checks if all required Cloudinary credentials are present in configuration.
 * @returns {boolean}
 */
function isCloudinaryConfigured() {
  return Boolean(
    config.cloudinary.cloudName &&
      config.cloudinary.apiKey &&
      config.cloudinary.apiSecret
  );
}

/**
 * Validates Cloudinary configuration on startup.
 * Logs status safely without exposing CLOUDINARY_API_SECRET.
 * @returns {boolean}
 */
function validateCloudinaryConfig() {
  const missing = [];
  if (!config.cloudinary.cloudName) missing.push('CLOUDINARY_CLOUD_NAME');
  if (!config.cloudinary.apiKey) missing.push('CLOUDINARY_API_KEY');
  if (!config.cloudinary.apiSecret) missing.push('CLOUDINARY_API_SECRET');

  if (missing.length > 0) {
    console.warn(
      `[Cloudinary Warning] Missing environment variable(s): ${missing.join(', ')}. Property image uploads will be unavailable until configured.`
    );
    return false;
  }

  // Mask API key for log display (e.g. ***1234), never log the secret
  const apiKeyStr = String(config.cloudinary.apiKey);
  const maskedKey =
    apiKeyStr.length > 4 ? `***${apiKeyStr.slice(-4)}` : '***';

  console.log(
    `[Cloudinary] Successfully configured for cloud: "${config.cloudinary.cloudName}" (API Key: ${maskedKey}, Secret: [PROTECTED])`
  );
  return true;
}

/**
 * Uploads an image buffer to Cloudinary under the specified folder.
 * Target folder format: <environment>/properties/{propertyId}
 *
 * @param {Buffer} buffer - File binary buffer from multer memoryStorage
 * @param {string} folder - Target folder (e.g. '<environment>/properties/12')
 * @returns {Promise<{ secure_url: string, public_id: string, width: number|null, height: number|null }>}
 */
function uploadBufferToCloudinary(buffer, folder, publicId = null) {
  assertMediaEnvironment(config);
  if (!isCloudinaryConfigured()) {
    return Promise.reject(
      new AppError(
        'Media storage service (Cloudinary) is not configured on the server.',
        503
      )
    );
  }

  if (!publicId) throw new AppError('Reserved image identity required', 400);
  assertMediaPublicId(config, publicId, 'image');
  if (folder !== publicId.slice(0, publicId.lastIndexOf('/'))) {
    throw new AppError('Image folder mismatch', 409);
  }
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        public_id: publicId,
        asset_folder: folder,
        overwrite: false,
        resource_type: 'image',
      },
      (error, result) => {
        if (error) {
          return reject(mapCloudinaryError(error, 'upload'));
        }
        if (result?.public_id !== publicId || result?.asset_folder !== folder) {
          return reject(new AppError('Media storage returned an invalid asset identity or folder.', 502));
        }
        return resolve({
          secure_url: result.secure_url,
          public_id: result.public_id,
          width: result.width || null,
          height: result.height || null,
        });
      }
    );

    stream.end(buffer);
  });
}

/**
 * Deletes an image asset from Cloudinary by public_id.
 *
 * @param {string} publicId - Cloudinary public_id
 * @returns {Promise<{ result: string }>}
 */
async function deleteFromCloudinary(publicId) {
  assertMediaEnvironment(config);
  if (!publicId) {
    return { result: 'not_found' };
  }

  if (!isCloudinaryConfigured()) {
    throw new AppError(
      'Media storage service (Cloudinary) is not configured on the server.',
      503
    );
  }

  try {
    assertMediaPublicId(config, publicId, 'image');
    const res = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true,
    });
    return res;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw mapCloudinaryError(error, 'delete');
  }
}

/**
 * Generates signed direct upload parameters for a property video.
 * Never exposes the Cloudinary API secret to the client.
 *
 * @param {number|string} propertyId
 * @returns {{ signature: string, timestamp: number, apiKey: string, cloudName: string, folder: string, resourceType: string }}
 */
function createSignedVideoUploadParams(propertyId, reservedPublicId) {
  assertMediaEnvironment(config);
  if (!isCloudinaryConfigured()) {
    throw new AppError(
      'Media storage service (Cloudinary) is not configured on the server.',
      503
    );
  }

  const folder = propertyMediaFolder(config, propertyId, 'video');
  const timestamp = Math.round(new Date().getTime() / 1000);

  // Parameters to sign
  assertMediaPublicId(config, reservedPublicId, 'video', propertyId);
  validateVideoIdentity(reservedPublicId, folder);

  const paramsToSign = {
    public_id: reservedPublicId,
    asset_folder: folder,
    overwrite: false,
    timestamp,
  };

  const signature = cloudinary.utils.api_sign_request(
    paramsToSign,
    config.cloudinary.apiSecret
  );

  return {
    signature,
    timestamp,
    apiKey: config.cloudinary.apiKey,
    cloudName: config.cloudinary.cloudName,
    publicId: reservedPublicId,
    assetFolder: folder,
    overwrite: false,
    resourceType: 'video',
  };
}

/**
 * Verifies a video asset directly with Cloudinary Admin API.
 * Ensures the asset exists, belongs to the expected folder, and matches size/type bounds.
 *
 * @param {string} publicId
 * @param {string} expectedFolder
 * @returns {Promise<{ public_id: string, secure_url: string, duration: number, bytes: number, width: number, height: number, format: string }>}
 */
async function verifyCloudinaryVideoAsset(publicId, expectedFolder) {
  assertMediaEnvironment(config);
  assertMediaPublicId(config, publicId, 'video');
  validateVideoIdentity(publicId, expectedFolder);

  if (!publicId) {
    throw new AppError('Cloudinary public_id is required', 400);
  }

  if (!isCloudinaryConfigured()) {
    throw new AppError(
      'Media storage service (Cloudinary) is not configured on the server.',
      503
    );
  }

  try {
    const details = await cloudinary.api.resource(publicId, {
      resource_type: 'video',
      media_metadata: true,
      media_metadata: true,
      media_metadata: true,
    });

    if (
      details.public_id !== publicId ||
      details.resource_type !== 'video' ||
      details.asset_folder !== expectedFolder ||
      !details.public_id.startsWith(expectedFolder + '/')
    ) {
      throw new AppError('Uploaded video asset folder mismatch', 400);
    }

    return {
      public_id: details.public_id,
      secure_url: details.secure_url,
      duration: details.duration || 0,
      bytes: details.bytes || 0,
      width: details.width || 0,
      height: details.height || 0,
      format: (details.format || '').toLowerCase(),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw mapCloudinaryError(error, 'verify');
  }
}

/**
 * Generates an optimized mobile-compatible video delivery URL (H.264/AAC MP4)
 * and a poster thumbnail image URL.
 *
 * @param {string} publicId
 * @returns {{ videoUrl: string, thumbnailUrl: string }}
 */
function generateOptimizedVideoUrls(publicId) {
  if (!publicId) {
    return { videoUrl: '', thumbnailUrl: '' };
  }
  assertMediaPublicId(config, publicId, 'video');

  // Universal H.264 video with AAC audio stream
  const videoUrl = cloudinary.url(publicId, {
    resource_type: 'video',
    format: 'mp4',
    video_codec: 'h264',
    audio_codec: 'aac',
    secure: true,
  });

  // Poster thumbnail from 1st second
  const thumbnailUrl = cloudinary.url(publicId, {
    resource_type: 'video',
    format: 'jpg',
    start_offset: '1',
    secure: true,
  });

  return { videoUrl, thumbnailUrl };
}

/**
 * Deletes a video asset from Cloudinary by public_id using resource_type: 'video'.
 *
 * @param {string} publicId - Cloudinary public_id
 * @returns {Promise<{ result: string }>}
 */
async function deleteVideoFromCloudinary(publicId) {
  assertMediaEnvironment(config);
  if (!publicId) {
    return { result: 'not_found' };
  }

  if (!isCloudinaryConfigured()) {
    throw new AppError(
      'Media storage service (Cloudinary) is not configured on the server.',
      503
    );
  }

  try {
    assertMediaPublicId(config, publicId, 'video');
    const res = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'video',
      invalidate: true,
    });
    return res;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw mapCloudinaryError(error, 'delete');
  }
}

module.exports = {
  cloudinary,
  isCloudinaryConfigured,
  validateCloudinaryConfig,
  uploadBufferToCloudinary,
  deleteFromCloudinary,
  createSignedVideoUploadParams,
  verifyCloudinaryVideoAsset,
  generateOptimizedVideoUrls,
  deleteVideoFromCloudinary,
};
