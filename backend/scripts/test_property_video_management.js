const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { pool } = require('../src/config/db');
const config = require('../src/config/env');
const { propertyMediaFolder } = require('../src/utils/mediaEnvironmentGuard');
const {
  createSignedVideoUploadParams,
  generateOptimizedVideoUrls,
} = require('../src/config/cloudinary');
const adminPropertyVideoRepository = require('../src/repositories/adminPropertyVideoRepository');
const adminPropertyVideoService = require('../src/services/adminPropertyVideoService');
const propertyService = require('../src/services/propertyService');

async function runTests() {
  console.log('--- Testing Property Video Management Backend ---');

  try {
    // 1. Find an active test property
    const [properties] = await pool.query(
      'SELECT id, title, slug FROM properties WHERE deleted_at IS NULL LIMIT 1'
    );
    if (properties.length === 0) {
      console.log('No active properties found for testing. Exiting.');
      return;
    }

    const testProp = properties[0];
    console.log(`Using test property: id=${testProp.id}, title="${testProp.title}", slug="${testProp.slug}"`);

    // 2. Test signature generation
    console.log('\n1. Testing createSignedVideoUploadParams...');
    const testPublicId = propertyMediaFolder(config, testProp.id, 'video') + '/test_walkthrough_sample';
    const signParams = createSignedVideoUploadParams(testProp.id, testPublicId);
    console.log('Signed params:', {
      cloudName: signParams.cloudName,
      folder: signParams.assetFolder,
      timestamp: signParams.timestamp,
      hasSignature: Boolean(signParams.signature),
    });
    if (!signParams.signature || !signParams.assetFolder.includes(String(testProp.id))) {
      throw new Error('Signature generation failed!');
    }
    console.log('Signature generation: PASS');

    // 3. Test optimized URL generator
    console.log('\n2. Testing generateOptimizedVideoUrls...');
    const urls = generateOptimizedVideoUrls(testPublicId);
    console.log('Optimized URLs:', urls);
    if (!urls.videoUrl.includes('vc_h264') || !urls.thumbnailUrl.includes('so_1')) {
      throw new Error('URL generation failed!');
    }
    console.log('URL generation: PASS');

    // 4. Test database repository insertion
    console.log('\n3. Testing insertPropertyVideoTransaction...');
    const sampleAsset = {
      title: 'Panoramic Living Room Tour',
      video_url: urls.videoUrl,
      cloudinary_public_id: testPublicId,
      thumbnail_url: urls.thumbnailUrl,
      duration_seconds: 45.5,
      file_size_bytes: 14200000,
      width_px: 1920,
      height_px: 1080,
      format: 'mp4',
    };

    const insertedVideoId = await adminPropertyVideoRepository.insertPropertyVideoTransaction(
      testProp.id,
      sampleAsset,
      { actorClerkId: 'test_admin_clerk_id' }
    );
    console.log('Inserted video ID:', insertedVideoId);

    // 5. Verify retrieval
    console.log('\n4. Testing findVideosByPropertyId...');
    const videoList = await adminPropertyVideoRepository.findVideosByPropertyId(testProp.id);
    console.log(`Found ${videoList.length} video(s):`, videoList);
    const inserted = videoList.find((v) => v.id === insertedVideoId);
    if (!inserted || inserted.title !== 'Panoramic Living Room Tour') {
      throw new Error('Retrieved video does not match inserted data!');
    }
    console.log('Retrieval: PASS');

    // 6. Test update title
    console.log('\n5. Testing updateVideoTitleTransaction...');
    await adminPropertyVideoRepository.updateVideoTitleTransaction(
      insertedVideoId,
      testProp.id,
      'Updated Master Suite Walkthrough',
      { actorClerkId: 'test_admin_clerk_id' }
    );
    const updatedVideo = await adminPropertyVideoRepository.findVideoByIdAndPropertyId(
      insertedVideoId,
      testProp.id
    );
    if (updatedVideo.title !== 'Updated Master Suite Walkthrough') {
      throw new Error('Title update failed!');
    }
    console.log('Title update: PASS');

    // 7. Test public property API integration
    console.log('\n6. Testing public propertyService.getPropertyBySlug...');
    const publicProp = await propertyService.getPropertyBySlug(testProp.slug);
    console.log(`Public property videos count: ${publicProp?.videos?.length}`);
    if (!publicProp?.videos || publicProp.videos.length === 0) {
      throw new Error('Public property payload does not contain videos!');
    }
    console.log('Public video integration: PASS');

    // 8. Test deletion cleanup
    console.log('\n7. Testing deleteVideoTransaction...');
    await adminPropertyVideoRepository.deleteVideoTransaction(
      insertedVideoId,
      testProp.id,
      { actorClerkId: 'test_admin_clerk_id' }
    );
    const listAfterDelete = await adminPropertyVideoRepository.findVideosByPropertyId(testProp.id);
    const foundAfterDelete = listAfterDelete.find((v) => v.id === insertedVideoId);
    if (foundAfterDelete) {
      throw new Error('Video was not deleted from DB!');
    }
    console.log('Deletion: PASS');

    console.log('\nALL VIDEO BACKEND TESTS PASSED SUCCESSFULLY!');
  } catch (err) {
    console.error('Test failed:', err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

runTests();
