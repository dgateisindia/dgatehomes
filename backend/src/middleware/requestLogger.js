'use strict';

const morgan = require('morgan');
const {
  createAccessEntry
} = require('../utils/safeServerLogger');

module.exports = morgan(function(tokens, req, res) {
  const elapsed = Number(
    tokens['response-time'](req, res)
  );

  return JSON.stringify(
    createAccessEntry(req, res, elapsed)
  );
});
