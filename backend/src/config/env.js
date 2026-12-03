const dotenv = require('dotenv');

dotenv.config();

// Parse and normalize allowed CORS origins from environment
const rawClientOrigins = process.env.CLIENT_ORIGIN || 'http://localhost:3000';
const configuredOrigins = rawClientOrigins
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);

// Default permitted origins for Dgate Homes across production & local development
const defaultOrigins = [
  'https://dgatehomes.com',
  'https://www.dgatehomes.com',
  'http://localhost:3000',
  'http://localhost:5173',
];

const allowedOriginsSet = new Set([...defaultOrigins, ...configuredOrigins]);

const config = {
  port: parseInt(process.env.PORT, 10) || 5001,
  nodeEnv: process.env.NODE_ENV || 'development',
  cors: {
    origin: (origin, callback) => {
      // Allow requests with no origin (such as mobile apps, curl, or server-to-server)
      if (!origin) {
        return callback(null, true);
      }
      const normalizedOrigin = origin.trim().replace(/\/$/, '');
      if (
        allowedOriginsSet.has(normalizedOrigin) ||
        /^https:\/\/(www\.)?dgatehomes\.com$/.test(normalizedOrigin)
      ) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  },
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 3306,
    user: process.env.DB_USER || 'dgatehomes_app',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME || 'dgatehomes',
    connectionLimit: parseInt(process.env.DB_CONNECTION_LIMIT, 10) || 10,
    waitForConnections: true,
    queueLimit: 0,
  },
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 15 * 60 * 1000,
    max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS, 10) || 100,
  },
  clerk: {
    secretKey: process.env.CLERK_SECRET_KEY || '',
    publishableKey: process.env.CLERK_PUBLISHABLE_KEY || '',
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    rootFolder: process.env.CLOUDINARY_ROOT_FOLDER || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
  },
  media: {
    maxImageSizeBytes: parseInt(process.env.MAX_IMAGE_SIZE_BYTES, 10) || 10 * 1024 * 1024, // 10 MB
    maxImagesPerProperty: parseInt(process.env.MAX_IMAGES_PER_PROPERTY, 10) || 20,           // 20 images max
    allowedImageTypes: (process.env.ALLOWED_IMAGE_TYPES || 'image/jpeg,image/png,image/webp,image/avif')
      .split(',')
      .map((s) => s.trim().toLowerCase()),
    maxVideoSizeBytes: parseInt(process.env.MAX_VIDEO_SIZE_BYTES, 10) || 50 * 1024 * 1024, // 50 MB
    maxVideosPerProperty: parseInt(process.env.MAX_VIDEOS_PER_PROPERTY, 10) || 3,           // 3 videos max
    allowedVideoTypes: (process.env.ALLOWED_VIDEO_TYPES || 'video/mp4,video/quicktime,video/webm')
      .split(',')
      .map((s) => s.trim().toLowerCase()),
  },
};


const {
  createTrustedOrigins,
  createCorsOriginCheck
} = require('./trustedOrigins');

const trustedOrigins = createTrustedOrigins(
  config.nodeEnv,
  process.env.CLIENT_ORIGIN || ''
);

config.cors.origin =
  createCorsOriginCheck(trustedOrigins);

config.clerk.authorizedParties =
  trustedOrigins.slice();

module.exports = config;

