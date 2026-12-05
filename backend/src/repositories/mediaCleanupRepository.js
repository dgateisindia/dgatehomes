const { assertMediaPublicId } = require('../utils/mediaEnvironmentGuard');
const config = require('../config/env');
const AppError = require('../utils/appError');

function resolveImageCloud(image) {

  const cloudName = config.cloudinary.cloudName;

  if (!cloudName) {
    throw new AppError(
      'Media storage configuration unavailable',
      503
    );
  }

  let url;

  try {
    url = new URL(image.image_url);
  } catch {
    throw new AppError('Invalid stored media URL', 409);
  }

  const expectedPrefix =
    '/' + cloudName + '/image/upload/';

  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'res.cloudinary.com' ||
    !url.pathname.startsWith(expectedPrefix)
  ) {
    throw new AppError(
      'Stored image belongs to an unverified media location',
      409
    );
  }

  return cloudName;
}

async function enqueueImageDeletion(
  connection,
  propertyId,
  image
) {

  const cloudName = resolveImageCloud(image);

  const publicId =
    Buffer.isBuffer(image.cloudinary_public_id) ? image.cloudinary_public_id.toString('utf8') : image.cloudinary_public_id;

  if (
    typeof publicId !== 'string' ||
    !publicId.trim() ||
    publicId !== publicId.trim()
  ) {
    throw new AppError(
      'Invalid stored media identity',
      409
    );
  }

  assertMediaPublicId(config, publicId, 'image', propertyId);

  const [registryRows] = await connection.query(
    'SELECT id, status, property_id ' +
    'FROM media_upload_registry ' +
    "WHERE resource_type = 'image' " +
    'AND cloud_name = ? ' +
    'AND cloudinary_public_id = ? FOR UPDATE',
    [
      cloudName,
      publicId
    ]
  );

  const registered = registryRows[0] || null;

  if (registered) {

    if (
      registered.status !== 'attached' ||
      String(registered.property_id) !== String(propertyId)
    ) {
      throw new AppError(
        'Image registry state is inconsistent',
        409
      );
    }

    const [updated] = await connection.query(
      "UPDATE media_upload_registry SET status = 'cleanup_pending' " +
      "WHERE id = ? AND status = 'attached'",
      [registered.id]
    );

    if (updated.affectedRows !== 1) {
      throw new AppError(
        'Image registry state changed',
        409
      );
    }
  }

  // Legacy images may not have a registry record.
  // They still receive a durable cleanup job.

  await connection.query(
    'INSERT INTO media_cleanup_jobs ' +
    '(registry_id, property_id, resource_type, cloud_name, ' +
    'cloudinary_public_id, reason, status, next_retry_at) ' +
    "VALUES (?, ?, 'image', ?, ?, 'admin_deleted_media', 'pending', NOW())",
    [
      registered ? registered.id : null,
      propertyId,
      cloudName,
      publicId
    ]
  );

}

module.exports = {
  resolveImageCloud,
  enqueueImageDeletion
};
