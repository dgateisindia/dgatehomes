export function detectPropertyImageFormat(bytes) {
  const b = new Uint8Array(bytes);
  if (b.length < 12) return null;

  const ascii = (start, end) =>
    String.fromCharCode(...b.subarray(start, end));

  const view = new DataView(
    b.buffer, b.byteOffset, b.byteLength
  );

  if (
    b[0] === 255 &&
    b[1] === 216 &&
    b[2] === 255
  ) return 'jpeg';

  const png = [137,80,78,71,13,10,26,10];

  if (
    b.length >= 33 &&
    png.every((value, i) => b[i] === value) &&
    view.getUint32(8) === 13 &&
    ascii(12,16) === 'IHDR'
  ) return 'png';

  if (
    b.length >= 20 &&
    ascii(0,4) === 'RIFF' &&
    ascii(8,12) === 'WEBP' &&
    view.getUint32(4,true) + 8 === b.length &&
    ['VP8 ', 'VP8L', 'VP8X'].includes(ascii(12,16))
  ) return 'webp';

  if (b.length >= 16 && ascii(4,8) === 'ftyp') {
    const size = view.getUint32(0);

    if (
      size >= 16 &&
      size <= b.length &&
      (size - 16) % 4 === 0
    ) {
      const brands = [ascii(8,12)];

      for (let i = 16; i + 4 <= size; i += 4) {
        brands.push(ascii(i,i+4));
      }

      if (
        brands.includes('avif') ||
        brands.includes('avis')
      ) return 'avif';
    }
  }

  return null;
}

export async function normalizePropertyImageFile(file) {
  if (!file.size) {
    throw new Error(file.name + ': File is empty.');
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new Error(
      file.name + ': ' + (file.size / 1048576).toFixed(2) + ' MB exceeds the 5 MB limit. Resize and retry.'
    );
  }

  const format = detectPropertyImageFormat(
    await file.arrayBuffer()
  );

  if (!format) {
    throw new Error(
      file.name +
      ': Unsupported or invalid image. Use JPEG, PNG, WEBP or AVIF.'
    );
  }

  const extension = format === 'jpeg' ? 'jpg' : format;
  const mime = 'image/' + format;

  const currentExtension =
    file.name.split('.').pop().toLowerCase();

  const extensionMatches =
    currentExtension === extension ||
    (format === 'jpeg' && currentExtension === 'jpeg');

  if (extensionMatches && file.type === mime) {
    return { file, corrected: false };
  }

  const filename =
    file.name.replace(/\.[^.]+$/, '') + '.' + extension;

  return {
    corrected: true,
    originalName: file.name,
    file: new File([file], filename, {
      type: mime,
      lastModified: file.lastModified
    })
  };
}
