const { pool } = require('../src/config/db');
const { validateAdminPropertyPayload } = require('../src/utils/adminPropertyValidator');
const adminPropertyRepository = require('../src/repositories/adminPropertyRepository');
const propertyRepository = require('../src/repositories/propertyRepository');
const propertyService = require('../src/services/propertyService');

async function runTests() {
  console.log('--- Testing Multi-BHK Specifications ---');

  // Test 1: Validator payload test
  console.log('\n[Test 1] Testing validateAdminPropertyPayload with multi-BHK configurations...');
  const validPayload = {
    title: 'Test Residency Multi-BHK',
    description: 'A premium test project with multiple configurations and specs.',
    location: 'Sarjapur Road',
    address: 'Survey 102, Sarjapur Road, Bangalore',
    property_type_id: 1, // Apartment
    listing_type: 'sale',
    configurations: [
      {
        bhk_type: '1 BHK',
        bathrooms: 1,
        min_area: 600,
        max_area: 750,
        area_unit: 'sqft',
        price: 4500000,
        max_price: 5200000,
        units_available: 5,
      },
      {
        bhk_type: '2 BHK',
        bathrooms: 2,
        min_area: 1000,
        max_area: 1250,
        area_unit: 'sqft',
        price: 7500000,
        max_price: 8500000,
        units_available: 8,
      },
      {
        bhk_type: '3 BHK',
        bathrooms: 3,
        min_area: 1500,
        max_area: 1850,
        area_unit: 'sqft',
        price: 11000000,
        max_price: 12500000,
        units_available: 10,
      },
    ],
  };

  const valResult = validateAdminPropertyPayload(validPayload);
  if (!valResult.isValid) {
    throw new Error(`Validation failed unexpectedly: ${valResult.errors.join(', ')}`);
  }
  console.log('✓ Validation passed.');
  console.log(`  Derived starting price: ₹${valResult.data.price}`);
  console.log(`  Derived bedrooms: ${valResult.data.bedrooms}`);
  console.log(`  Derived bathrooms: ${valResult.data.bathrooms}`);
  console.log(`  Derived min_area: ${valResult.data.area} ${valResult.data.area_unit}`);
  console.log(`  Derived units_available: ${valResult.data.units_available}`);

  if (valResult.data.price !== 4500000) throw new Error('Starting price must be lowest config price 4500000');
  if (valResult.data.area !== 600) throw new Error('Area must be lowest min_area 600');
  if (valResult.data.units_available !== 23) throw new Error('Units available must sum to 23');

  // Test 2: Validation rejection test
  console.log('\n[Test 2] Testing validation errors for invalid config values...');
  const invalidPayload = {
    ...validPayload,
    configurations: [
      {
        bhk_type: '2 BHK',
        min_area: 1200,
        max_area: 800, // max < min error
        price: 8000000,
        max_price: 7000000, // max < price error
      },
    ],
  };
  const invalidResult = validateAdminPropertyPayload(invalidPayload);
  if (invalidResult.isValid) {
    throw new Error('Expected validation to fail for max < min and max_price < price');
  }
  console.log(`✓ Correctly rejected invalid payload with errors: ${invalidResult.errors.join('; ')}`);

  // Test 3: Transactional Persistence
  console.log('\n[Test 3] Testing transactional create with multi-BHK configurations...');
  const adminContext = {
    clerkUserId: 'test_admin_user',
    ipAddress: '127.0.0.1',
    userAgent: 'Node-Test-Agent',
  };

  valResult.data.baseSlug = 'test-residency-multi-bhk-' + Date.now();
  valResult.data.property_type_name = 'Apartment';

  const createdId = await adminPropertyRepository.createPropertyTransaction(valResult.data, adminContext);
  console.log(`✓ Property created with ID: ${createdId}`);

  // Fetch created property bundle
  const createdBundle = await adminPropertyRepository.findAdminPropertyById(createdId);
  console.log(`✓ Loaded admin property bundle.`);
  console.log(`  BHK configurations: ${createdBundle.bhkConfigurations.join(', ')}`);
  console.log(`  Configuration count: ${createdBundle.configurations.length}`);
  if (createdBundle.configurations.length !== 3) {
    throw new Error(`Expected 3 configurations, found ${createdBundle.configurations.length}`);
  }
  const config2Bhk = createdBundle.configurations.find((c) => c.bhk_type === '2 BHK');
  if (!config2Bhk || Number(config2Bhk.price) !== 7500000 || Number(config2Bhk.min_area) !== 1000) {
    throw new Error('2 BHK configuration specifications mismatch');
  }
  console.log(`✓ 2 BHK specs verified: Area ${config2Bhk.min_area}-${config2Bhk.max_area} ${config2Bhk.area_unit}, Price ₹${config2Bhk.price}, Units: ${config2Bhk.units_available}`);

  // Test 4: Update specifications
  console.log('\n[Test 4] Testing updatePropertyTransaction with modified configurations...');
  const updatePayload = {
    ...valResult.data,
    configurations: [
      {
        bhk_type: '2 BHK',
        bathrooms: 2,
        min_area: 1050,
        max_area: 1300,
        area_unit: 'sqft',
        price: 7800000,
        max_price: 8800000,
        units_available: 7,
      },
      {
        bhk_type: '3 BHK',
        bathrooms: 3,
        min_area: 1600,
        max_area: 1900,
        area_unit: 'sqft',
        price: 11500000,
        max_price: 13000000,
        units_available: 12,
      },
    ],
  };

  await adminPropertyRepository.updatePropertyTransaction(createdId, updatePayload, createdBundle, adminContext);
  const updatedBundle = await adminPropertyRepository.findAdminPropertyById(createdId);
  console.log(`✓ Property updated.`);
  console.log(`  New BHK list: ${updatedBundle.bhkConfigurations.join(', ')}`);
  if (updatedBundle.configurations.length !== 2) {
    throw new Error(`Expected 2 configurations after update, found ${updatedBundle.configurations.length}`);
  }
  const updated2Bhk = updatedBundle.configurations.find((c) => c.bhk_type === '2 BHK');
  if (Number(updated2Bhk.price) !== 7800000 || Number(updated2Bhk.min_area) !== 1050) {
    throw new Error('Updated 2 BHK specifications mismatch');
  }
  console.log('✓ Updated configurations successfully synchronized.');

  // Test 5: Cleanup test row
  console.log('\n[Test 5] Cleaning up test records...');
  await pool.query('DELETE FROM property_bhk_configurations WHERE property_id = ?', [createdId]);
  await pool.query('DELETE FROM property_status_history WHERE property_id = ?', [createdId]);
  await pool.query('DELETE FROM admin_activity_logs WHERE entity_id = ?', [createdId]);
  await pool.query('DELETE FROM properties WHERE id = ?', [createdId]);
  console.log('✓ Cleanup complete.');

  console.log('\nAll Multi-BHK Specification backend tests PASSED successfully!\n');
}

runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Test execution failed:', err);
    process.exit(1);
  });
