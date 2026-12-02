const crypto = require('crypto');

function generateToken(len = 24) {
  return crypto.randomBytes(48).toString('base64url').slice(0, len);
}

module.exports = { generateToken };