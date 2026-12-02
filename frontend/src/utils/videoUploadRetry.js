
const activeScopes = new Set();

export async function createVideoRetryScope(session, propertyId) {
  if (
    !session ||
    !session.isCurrent() ||
    typeof session.userId !== 'string' ||
    typeof session.sessionId !== 'string' ||
    !/^[1-9][0-9]*$/.test(String(propertyId))
  ) {
    throw new Error('Invalid video upload session or property.');
  }

  if (!globalThis.crypto?.subtle) {
    throw new Error('Secure video retry protection is unavailable.');
  }

  const raw = JSON.stringify([
    session.userId,
    session.sessionId,
    String(propertyId)
  ]);

  const hash = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(raw)
  );

  if (!session.isCurrent()) {
    throw new Error('Administrator session changed.');
  }

  const scope = Array.from(new Uint8Array(hash))
    .map(value => value.toString(16).padStart(2, '0'))
    .join('');

  return 'dgate_video_attachment_v1_' + scope;
}

function validatePending(payload) {
  if (
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload) ||
    typeof payload.public_id !== 'string' ||
    !payload.public_id ||
    payload.public_id.length > 1024 ||
    typeof payload.upload_token !== 'string' ||
    !payload.upload_token ||
    payload.upload_token.length > 256 ||
    typeof payload.title !== 'string' ||
    payload.title.length > 1024
  ) {
    throw new Error('Invalid pending video attachment.');
  }

  return {
    public_id: payload.public_id,
    upload_token: payload.upload_token,
    title: payload.title
  };
}

export function createVideoUploadRetry({
  storage,
  scope,
  isCurrent,
  reserve,
  validateReservation,
  upload,
  attach,
  validateReceipt
}) {
  if (
    !storage ||
    typeof scope !== 'string' ||
    !/^dgate_video_attachment_v1_[a-f0-9]{64}$/.test(scope)
  ) {
    throw new Error('Video retry storage is unavailable.');
  }

  function ensureCurrent() {
    if (!isCurrent()) {
      throw new Error('Administrator session changed.');
    }
  }

  function readPending() {
    ensureCurrent();

    const stored = storage.getItem(scope);

    if (stored === null) {
      return null;
    }

    return validatePending(JSON.parse(stored));
  }

  function recordPending(payload) {
    ensureCurrent();

    const pending = validatePending(payload);

    if (readPending()) {
      throw new Error('A video attachment is already pending.');
    }

    // Store only the attachment identity.
    // Never store Clerk tokens or Cloudinary signatures.
    storage.setItem(scope, JSON.stringify(pending));

    return pending;
  }

  async function exclusive(operation) {
    ensureCurrent();

    if (activeScopes.has(scope)) {
      throw new Error('A video operation is already in progress.');
    }

    activeScopes.add(scope);

    try {
      return await operation();
    } finally {
      activeScopes.delete(scope);
    }
  }

  async function finishAttachment(pending) {
    ensureCurrent();

    const response = await attach(pending);

    ensureCurrent();

    const videos = validateReceipt(response);

    if (!Array.isArray(videos) || videos.length === 0) {
      throw new Error('Video attachment could not be confirmed.');
    }

    // Clear pending state only after a confirmed API response.
    storage.removeItem(scope);

    return videos;
  }

  return {
    hasPending() {
      return Boolean(readPending());
    },

    async start(file, onProgress) {
      return exclusive(async () => {
        if (readPending()) {
          throw new Error(
            'An earlier video attachment is pending. Use Retry Pending Video Attachment first.'
          );
        }

        ensureCurrent();

        const authorization = await reserve();

        ensureCurrent();

        const signParams = validateReservation(
          file,
          authorization
        );

        const title = file.name
          .replace(/\.[^/.]+$/, '')
          .replace(/[-_]/g, ' ');

        // Persist recovery identity before external upload.
        // This protects the uncertain provider-response window.
        const pending = recordPending({
          public_id: signParams.publicId,
          upload_token: signParams.uploadToken,
          title
        });

        ensureCurrent();

        const asset = await upload(
          file,
          signParams,
          percent => {
            if (isCurrent()) {
              onProgress?.(percent);
            }
          }
        );

        ensureCurrent();

        if (
          !asset ||
          asset.public_id !== pending.public_id ||
          asset.resource_type !== 'video'
        ) {
          throw new Error('Unexpected Cloudinary video identity.');
        }

        return finishAttachment(pending);
      });
    },

    async retryAttachment() {
      return exclusive(async () => {
        const pending = readPending();

        if (!pending) {
          throw new Error('No pending video attachment found.');
        }

        // Backend verifies the reserved Cloudinary asset.
        // Do not reserve or upload again.
        return finishAttachment(pending);
      });
    }
  };
}
