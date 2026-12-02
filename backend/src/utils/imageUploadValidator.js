const path = require('path');
const AppError = require('./appError');

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FILE_COUNT = 10;

const MIME_FORMATS = {
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif'
};

const EXTENSION_FORMATS = {
  '.jpg': 'jpeg',
  '.jpeg': 'jpeg',
  '.png': 'png',
  '.webp': 'webp',
  '.avif': 'avif'
};

function detectImageFormat(buffer) {

  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG signature

  if (
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'jpeg';
  }

  // PNG signature and initial IHDR chunk

  const pngSignature = Buffer.from(
    '89504e470d0a1a0a',
    'hex'
  );

  if (
    buffer.length >= 33 &&
    buffer.subarray(0, 8).equals(pngSignature) &&
    buffer.readUInt32BE(8) === 13 &&
    buffer.toString('ascii', 12, 16) === 'IHDR'
  ) {
    return 'png';
  }

  // WebP RIFF container

  if (
    buffer.length >= 20 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP' &&
    buffer.readUInt32LE(4) + 8 === buffer.length &&
    ['VP8 ', 'VP8L', 'VP8X'].includes(
      buffer.toString('ascii', 12, 16)
    )
  ) {
    return 'webp';
  }

  // AVIF file type box

  if (
    buffer.length >= 16 &&
    buffer.toString('ascii', 4, 8) === 'ftyp'
  ) {

    const boxSize = buffer.readUInt32BE(0);

    if (
      boxSize >= 16 &&
      boxSize <= buffer.length &&
      (boxSize - 16) % 4 === 0
    ) {

      const brands = [
        buffer.toString('ascii', 8, 12)
      ];

      for (
        let offset = 16;
        offset + 4 <= boxSize;
        offset += 4
      ) {
        brands.push(
          buffer.toString('ascii', offset, offset + 4)
        );
      }

      if (
        brands.includes('avif') ||
        brands.includes('avis')
      ) {
        return 'avif';
      }
    }
  }

  return null;
}

function validateImageFile(file) {

  if (
    !file ||
    !Buffer.isBuffer(file.buffer) ||
    file.buffer.length === 0
  ) {
    throw new AppError(
      'Empty or invalid image file',
      400
    );
  }

  if (file.buffer.length > MAX_FILE_SIZE) {
    throw new AppError(
      'Image exceeds the 10 MB file size limit',
      400
    );
  }

  const mime = String(
    file.mimetype || ''
  ).toLowerCase();

  const extension = path.extname(
    String(file.originalname || '')
  ).toLowerCase();

  const mimeFormat = MIME_FORMATS[mime];
  const extensionFormat = EXTENSION_FORMATS[extension];

  const actualFormat = detectImageFormat(file.buffer);

  if (
    !mimeFormat ||
    !extensionFormat ||
    !actualFormat ||
    mimeFormat !== extensionFormat ||
    mimeFormat !== actualFormat
  ) {
    throw new AppError(
      'Image content does not match the declared file type',
      400
    );
  }

  return actualFormat;
}

function validateImageBatch(files) {

  if (
    !Array.isArray(files) ||
    files.length === 0 ||
    files.length > MAX_FILE_COUNT
  ) {
    throw new AppError(
      'Upload must contain between 1 and 10 images',
      400
    );
  }

  // Validate every file before any external upload

  return files.map(validateImageFile);
}

module.exports = {
  detectImageFormat,
  validateImageFile,
  validateImageBatch
};
