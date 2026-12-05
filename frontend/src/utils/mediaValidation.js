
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
    throw new Error(name + ': ' + (file.size / 1048576).toFixed(2) + ' MB exceeds the ' + (limit / 1048576) + ' MB limit.');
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

export function inspectVideoFile(file) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const timer = setTimeout(() => finish(null), 10000);
    function finish(metadata) {
      clearTimeout(timer);
      video.onloadedmetadata = video.onerror = null;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(metadata);
    }
    video.preload = 'metadata';
    video.onloadedmetadata = () => finish({
      duration: video.duration, width: video.videoWidth, height: video.videoHeight
    });
    video.onerror = () => finish(null); // MOV/codecs may be unreadable locally; server validates.
    video.src = url;
  });
}
