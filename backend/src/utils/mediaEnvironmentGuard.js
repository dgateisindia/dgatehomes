const AppError = require('./appError');

function assertMediaEnvironment(config) {
  const environment = config.nodeEnv;
  const cloud = config.cloudinary?.cloudName;
  const root = config.cloudinary?.rootFolder;
  const database = config.db?.database;
  const host = String(config.db?.host || '').toLowerCase();

  const localHosts = [
    'localhost',
    '127.0.0.1',
    '::1'
  ];

  const validDevelopment =
    environment === 'development' &&
    cloud === 'dgatehomes' &&
    root === 'development' &&
    database === 'dgatehomes' &&
    localHosts.includes(host);

  const validProduction =
    environment === 'production' &&
    cloud === 'dgatehomes' &&
    root === 'production' &&
    Boolean(host) &&
    database === 'u162418363_dgatehomes';

  if (!validDevelopment && !validProduction) {
    throw new AppError(
      'Media operations blocked: unsafe environment configuration.',
      503
    );
  }

  return true;
}

function propertyMediaFolder(config, propertyId, type = 'image') {
  assertMediaEnvironment(config);
  if (!/^[1-9][0-9]*$/.test(String(propertyId)) || !['image', 'video'].includes(type)) {
    throw new AppError('Invalid media identity', 400);
  }
  return config.cloudinary.rootFolder + '/properties/' + propertyId +
    (type === 'video' ? '/videos' : '');
}

function assertMediaPublicId(config, publicId, type, propertyId = null) {
  assertMediaEnvironment(config);
  const match = typeof publicId === 'string' && /^(development|production)\/properties\/([1-9][0-9]*)\/(videos\/)?([A-Za-z0-9_-]+)$/.exec(publicId);
  if (!match || match[0] !== publicId || publicId.length > 255 || match[1] !== config.cloudinary.rootFolder ||
      !['image', 'video'].includes(type) || Boolean(match[3]) !== (type === 'video') ||
      (propertyId !== null && match[2] !== String(propertyId))) {
    throw new AppError('Media identity outside the authorized environment or property.', 409);
  }
  return publicId;
}

module.exports = { assertMediaEnvironment, propertyMediaFolder, assertMediaPublicId };
