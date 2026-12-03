
const formats = {
  image: {
    jpg: ['image/jpeg', 'image/jpg'],
    jpeg: ['image/jpeg', 'image/jpg'],
    png: ['image/png'],
    webp: ['image/webp'],
    avif: ['image/avif']
  },
  video: {
    mp4: ['video/mp4'],
    mov: ['video/quicktime'],
    webm: ['video/webm']
  }
};

export function validateMediaFile(file, kind, limit) {
  const name = String(file?.name || '');
  const ext = name.includes('.')
    ? name.split('.').pop().toLowerCase()
    : '';
  const mime = String(file?.type || '').toLowerCase();

  if (!Object.hasOwn(formats[kind] || {}, ext)) {
    throw new Error('Unsupported file extension: ' + name);
  }

  if (
    (kind === 'image' && !mime) ||
    (mime && !formats[kind][ext].includes(mime))
  ) {
    throw new Error('File type mismatch: ' + name);
  }

  if (!Number.isSafeInteger(file.size) || file.size <= 0) {
    throw new Error('Empty or invalid file: ' + name);
  }

  if (!Number.isSafeInteger(limit) || limit <= 0) {
    throw new Error('Invalid upload size limit.');
  }

  if (file.size > limit) {
    throw new Error('File exceeds upload size limit: ' + name);
  }

  return true;
}

export function requireSavedMedia(response, kind) {
  const list = response?.data?.[kind] ?? response?.data;

  if (response?.success !== true || !Array.isArray(list)) {
    throw new Error(
      response?.message ||
      'Server did not confirm saved media records.'
    );
  }

  return list;
}

export function validateSignedVideo(file, params) {
  if (
    !params?.signature ||
    !/^(development|production)\/properties\/[1-9][0-9]*\/videos$/.test(String(params.assetFolder || '')) ||
    !String(params.publicId || '').startsWith(params.assetFolder + '/') ||
    !params?.apiKey ||
    !params?.timestamp ||
    !/^[A-Za-z0-9_-]+$/.test(String(params.cloudName || ''))
  ) {
    throw new Error('Invalid video upload authorization.');
  }

  if (params.maxSizeBytes != null) {
    validateMediaFile(file, 'video', Number(params.maxSizeBytes));
  }

  if (Array.isArray(params.allowedTypes)) {
    const ext = file.name.split('.').pop().toLowerCase();
    const mime = file.type || formats.video[ext][0];

    if (!params.allowedTypes.includes(mime.toLowerCase())) {
      throw new Error('Video format not allowed by server.');
    }
  }
}
