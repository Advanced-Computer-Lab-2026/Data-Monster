const crypto = require('crypto');

const tokenSecret = process.env.AUTH_SECRET || 'development-only-change-this-secret';
const tokenLifetimeMs = 8 * 60 * 60 * 1000;

const sign = (value) => crypto.createHmac('sha256', tokenSecret).update(value).digest('base64url');

const createAccessToken = (user) => {
  const payload = Buffer.from(JSON.stringify({
    sub: user._id.toString(),
    email: user.email,
    role: user.role,
    exp: Date.now() + tokenLifetimeMs
  })).toString('base64url');

  return `${payload}.${sign(payload)}`;
};

const verifyAccessToken = (token) => {
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;

  const expectedSignature = sign(payload);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expectedSignature);
  if (actualBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(actualBuffer, expectedBuffer)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return decoded.exp > Date.now() ? decoded : null;
  } catch {
    return null;
  }
};

module.exports = { createAccessToken, verifyAccessToken };
