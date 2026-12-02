const { resolveTrustedProxy, stripUntrustedForwardingHeaders } = require('./config/trustedProxy');
const { requestAuditContext } = require('./utils/requestAuditContext');
const express = require('express');
const cors = require('cors');
const config = require('./config/env');
const requestLogger = require('./middleware/requestLogger');
const { rateLimiter, adminLimiter } = require('./middleware/rateLimiter');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const apiRoutes = require('./routes');

const {
  requestIdMiddleware,
  createSecurityHeaders,
  withRequestIdCors
} = require('./middleware/httpSecurity');
const app = express();
app.set('trust proxy', resolveTrustedProxy(process.env.TRUSTED_PROXY_IPS));
app.use(stripUntrustedForwardingHeaders);

// Disable Express fingerprint header
app.disable('x-powered-by');

// Security headers and request ID assignment
app.use(requestIdMiddleware);
app.use(requestAuditContext);
app.use(createSecurityHeaders(config.nodeEnv));

// Security & request parsing middleware
app.use(cors(withRequestIdCors(config.cors)));
app.use(requestLogger);
app.use('/api/admin', adminLimiter);
app.use(rateLimiter);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Rate limiting & logging middleware



// Mount API routes
app.use('/api', apiRoutes);

// Unhandled route & error handling middleware
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
