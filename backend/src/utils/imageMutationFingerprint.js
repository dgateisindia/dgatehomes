const crypto = require('node:crypto');
const AppError = require('./appError');
const { createMutationIdentity } = require('./adminMutationIdempotency');

function createImageMutationIdentity(propertyId, files, body, context) {
  if (!Array.isArray(files) || files.length === 0) {
    throw new AppError('Image files required.', 400);
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError('Invalid image metadata payload.', 400);
  }

  const fileIdentities = files.map(file => {
    if (!file || !Buffer.isBuffer(file.buffer) ||
        file.buffer.length === 0) {
      throw new AppError('Invalid image content.', 400);
    }

    return {
      filename: String(file.originalname || ''),
      mimeType: String(file.mimetype || ''),
      bytes: file.buffer.length,
      sha256: crypto.createHash('sha256')
        .update(file.buffer).digest('hex')
    };
  });

  return createMutationIdentity({
    actorClerkId: context.clerkUserId,
    operation: 'image.upload',
    idempotencyKey: context.idempotencyKey,
    payload: {
      propertyId: String(propertyId),
      files: fileIdentities,
      metadata: body
    }
  });
}

module.exports = { createImageMutationIdentity };
