'use strict';

const { isIP } = require('node:net');

function resolveTrustedProxy(raw) {
  if (
    raw === undefined ||
    raw === null ||
    raw === '' ||
    raw === 'false'
  ) {
    return false;
  }

  if (typeof raw !== 'string') {
    throw new Error(
      'Invalid trusted proxy configuration.'
    );
  }

  const addresses = raw.split(',')
    .map(value => value.trim());

  if (
    addresses.length > 20 ||
    addresses.some(value =>
      !value ||
      !isIP(value) ||
      value === '0.0.0.0' ||
      value === '::'
    )
  ) {
    throw new Error(
      'TRUSTED_PROXY_IPS must contain explicit proxy IP addresses.'
    );
  }

  return [...new Set(addresses)];
}

function stripUntrustedForwardingHeaders(
  req, res, next
) {
  const trust = req.app.get('trust proxy fn');
  const address = req.socket.remoteAddress;

  if (!address || !trust(address, 0)) {
    for (const header of [
      'forwarded',
      'x-forwarded-for',
      'x-forwarded-host',
      'x-forwarded-proto',
      'x-forwarded-port',
      'x-real-ip',
      'cf-connecting-ip',
      'true-client-ip'
    ]) {
      delete req.headers[header];
    }
  }

  next();
}

module.exports = {
  resolveTrustedProxy,
  stripUntrustedForwardingHeaders
};
