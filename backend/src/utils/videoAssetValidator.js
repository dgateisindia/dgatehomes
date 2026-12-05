const AppError = require('./appError');

const UINT32_MAX = 4294967295;

function validateVideoIdentity(publicId, expectedFolder) {

  if (
    typeof publicId !== 'string' ||
    publicId.length > 255 ||
    publicId !== publicId.trim() ||
    typeof expectedFolder !== 'string' ||
    !expectedFolder
  ) {
    throw new AppError(
      'Invalid video asset identity',
      400
    );
  }

  const prefix = expectedFolder + '/';

  if (
    !publicId.startsWith(prefix) ||
    publicId.length <= prefix.length ||
    !/^[A-Za-z0-9_/-]+$/.test(publicId) ||
    publicId.includes('//')
  ) {
    throw new AppError(
      'Video asset does not belong to this property',
      400
    );
  }

  return publicId;
}

function validateVideoMetadata(
  asset,
  publicId,
  maxBytes,
  allowedTypes
) {

  if (!asset || asset.public_id !== publicId) {
    throw new AppError(
      'Cloudinary video identity mismatch',
      400
    );
  }

  if (
    typeof asset.secure_url !== 'string' ||
    !asset.secure_url.startsWith('https://') ||
    asset.secure_url.length > 1000 ||
    asset.secure_url !== asset.secure_url.trim()
  ) {
    throw new AppError(
      'Invalid video delivery URL',
      400
    );
  }

  const supportedFormats = {
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm'
  };

  const format = String(
    asset.format || ''
  ).toLowerCase();

  const mimeType = supportedFormats[format];

  if (
    !mimeType ||
    !Array.isArray(allowedTypes) ||
    !allowedTypes.includes(mimeType)
  ) {
    throw new AppError(
      'Unsupported video format',
      400
    );
  }

  if (
    !Number.isSafeInteger(asset.bytes) ||
    asset.bytes <= 0 ||
    asset.bytes > maxBytes
  ) {
    throw new AppError(
      'Video file must be non-empty and at most ' + (maxBytes / 1048576) + ' MB.',
      400
    );
  }

  if (
    typeof asset.duration !== 'number' ||
    !Number.isFinite(asset.duration) ||
    asset.duration < 0.01 ||
    asset.duration > 120
  ) {
    throw new AppError(
      'Video duration must be between 0.01 and 120 seconds (2 minutes).',
      400
    );
  }

  for (const dimension of [
    asset.width,
    asset.height
  ]) {

    if (
      !Number.isSafeInteger(dimension) ||
      dimension <= 0 ||
      dimension > UINT32_MAX
    ) {
      throw new AppError(
        'Invalid video dimensions',
        400
      );
    }
  }

  return {
    ...asset,
    format
  };
}

module.exports = {
  validateVideoIdentity,
  validateVideoMetadata
};
