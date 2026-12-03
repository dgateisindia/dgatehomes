const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const guard = require('../src/utils/mediaEnvironmentGuard');
const AppError = require('../src/utils/appError');
const validator = require('../src/utils/videoAssetValidator');
const source = fs.readFileSync(require('node:path').join(__dirname, '../src/config/cloudinary.js'), 'utf8');
function fixture(root) {
  const config = { nodeEnv: root, db: { host: 'localhost', database: root === 'production' ? 'u162418363_dgatehomes' : 'dgatehomes' }, cloudinary: { cloudName: 'dgatehomes', rootFolder: root, apiKey: 'mock', apiSecret: 'mock' } };
  const calls = [];
  const mock = { config() {}, uploader: {
    upload_stream(options, callback) { calls.push(['upload', options]); return { end() { callback(null, { public_id: options.public_id, asset_folder: options.asset_folder, secure_url: 'https://example.invalid/a' }); } }; },
    async destroy(id, options) { calls.push(['destroy', id, options]); return { result: 'ok' }; }
  }, utils: { api_sign_request(params) { calls.push(['sign', params]); return 'mock'; } },
  api: { async resource(id) { calls.push(['verify', id]); return { public_id: id, resource_type: 'video', asset_folder: id.slice(0,id.lastIndexOf('/')), secure_url: 'https://example.invalid/a' }; } } };
  const deps = { cloudinary: { v2: mock }, './env': config, '../utils/mediaEnvironmentGuard': guard, '../utils/appError': AppError, '../utils/videoAssetValidator': validator, '../utils/cloudinaryErrorMapper': { mapCloudinaryError: e => e } };
  const module = { exports: {} };
  vm.runInNewContext(source, { module, console, require: name => { assert.ok(Object.hasOwn(deps,name)); return deps[name]; } });
  return { api: module.exports, calls };
}
for (const root of ['development', 'production']) {
  test('PROVIDER: '+root+' upload, signing, verify and delete boundary', async () => {
    const {api,calls}=fixture(root);
    const other=root==='production'?'development':'production';
    const path=root+'/properties/91';
    const id=path+'/a';
    const video=path+'/videos/v';
    assert.throws(()=>api.uploadBufferToCloudinary(Buffer.from('x'),other+'/properties/91',other+'/properties/91/a'));
    await assert.rejects(api.deleteFromCloudinary(other+'/properties/91/a'));
    await assert.rejects(api.deleteVideoFromCloudinary(other+'/properties/91/videos/v'));
    assert.throws(()=>api.createSignedVideoUploadParams(91,other+'/properties/91/videos/v'));
    await assert.rejects(api.verifyCloudinaryVideoAsset(other+'/properties/91/videos/v',other+'/properties/91/videos'));
    assert.equal(calls.length,0);
    await api.uploadBufferToCloudinary(Buffer.from('x'),path,id);
    assert.equal(calls[0][1].asset_folder,path);
    assert.equal(calls[0][1].public_id,id);
    const signed=api.createSignedVideoUploadParams(91,video);
    assert.equal(signed.assetFolder,path+'/videos');
    assert.equal(calls[1][1].asset_folder,signed.assetFolder);
    await api.verifyCloudinaryVideoAsset(video,signed.assetFolder);
    await api.deleteFromCloudinary(id);
    await api.deleteVideoFromCloudinary(video);
    assert.equal(calls.length,5);
  });
}
