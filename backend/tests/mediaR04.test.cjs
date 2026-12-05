const test = require('node:test');
const assert = require('node:assert/strict');
const { validateVideoMetadata } = require('../src/utils/videoAssetValidator');
const { validateImageFile } = require('../src/utils/imageUploadValidator');
const id = 'development/properties/91/videos/test';
const asset = { public_id: id, secure_url: 'https://example.com/video.mp4', format: 'mp4', bytes: 50 * 1048576, duration: 120, width: 1920, height: 1080 };
const check = a => validateVideoMetadata(a, id, 50 * 1048576, ['video/mp4']);
test('R04: video size and duration boundaries', () => {
  assert.equal(check(asset).duration, 120);
  assert.throws(() => check({...asset, duration: 120.01}), /120 seconds/);
  assert.throws(() => check({...asset, bytes: asset.bytes + 1}), /50 MB/);
});
test('R04: image size boundary', () => {
  const buffer = Buffer.alloc(5 * 1048576);
  buffer.set([255,216,255]);
  const file = {buffer, originalname: 'a.jpg', mimetype: 'image/jpeg'};
  assert.equal(validateImageFile(file), 'jpeg');
  assert.throws(() => validateImageFile({...file, buffer: Buffer.concat([buffer, Buffer.alloc(1)])}), /5 MB/);
});
