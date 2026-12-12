const crypto = require('crypto');
const axios = require('axios');

function config() {
  const { GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_CALENDAR_REDIRECT_URI, CALENDAR_TOKEN_ENCRYPTION_KEY } = process.env;
  if (!GOOGLE_OAUTH_CLIENT_ID || !GOOGLE_OAUTH_CLIENT_SECRET || !GOOGLE_CALENDAR_REDIRECT_URI || !CALENDAR_TOKEN_ENCRYPTION_KEY) throw new Error('Google Calendar OAuth is not configured');
  return { clientId: GOOGLE_OAUTH_CLIENT_ID, clientSecret: GOOGLE_OAUTH_CLIENT_SECRET, redirectUri: GOOGLE_CALENDAR_REDIRECT_URI, key: crypto.createHash('sha256').update(CALENDAR_TOKEN_ENCRYPTION_KEY).digest() };
}
exports.encrypt = (value) => {
  const iv = crypto.randomBytes(12); const cipher = crypto.createCipheriv('aes-256-gcm', config().key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.');
};
exports.decrypt = (value) => {
  const [iv, tag, encrypted] = value.split('.').map((part) => Buffer.from(part, 'base64url'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', config().key, iv); decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
};
exports.makeState = (userId) => {
  const { key } = config(); const data = Buffer.from(JSON.stringify({ userId: String(userId), issuedAt: Date.now() })).toString('base64url');
  return `${data}.${crypto.createHmac('sha256', key).update(data).digest('base64url')}`;
};
exports.readState = (state) => {
  const { key } = config(); const [data, signature] = String(state || '').split('.');
  const expected = crypto.createHmac('sha256', key).update(data || '').digest(); const supplied = Buffer.from(signature || '', 'base64url');
  if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) throw new Error('Invalid OAuth state');
  const payload = JSON.parse(Buffer.from(data, 'base64url').toString());
  if (!payload.userId || Date.now() - payload.issuedAt > 600000) throw new Error('Expired OAuth state');
  return payload;
};
exports.authorizationUrl = (state) => {
  const { clientId, redirectUri } = config(); const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: 'code',
    scope: 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.events.freebusy', access_type: 'offline', prompt: 'consent', state }).toString();
  return url.toString();
};
exports.exchangeCode = async (code) => {
  const { clientId, clientSecret, redirectUri } = config();
  const { data } = await axios.post('https://oauth2.googleapis.com/token', new URLSearchParams({ code, client_id: clientId,
    client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }), { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  if (!data.refresh_token) throw new Error('Google did not return a refresh token. Reconnect and authorize again.');
  return data.refresh_token;
};
exports.accessToken = async (refreshToken) => {
  const { clientId, clientSecret } = config();
  const { data } = await axios.post('https://oauth2.googleapis.com/token', new URLSearchParams({ refresh_token: refreshToken,
    client_id: clientId, client_secret: clientSecret, grant_type: 'refresh_token' }), { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  return data.access_token;
};
exports.eventId = (text) => crypto.createHash('sha256').update(text).digest('hex');
