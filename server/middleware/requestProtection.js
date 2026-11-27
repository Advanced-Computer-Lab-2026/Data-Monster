const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function configuredOrigins() {
  const values = [
    'http://localhost:5001',
    'http://127.0.0.1:5001',
    process.env.CLIENT_URL,
    ...(process.env.CORS_ORIGINS || '').split(',')
  ];

  return new Set(values.map((value) => String(value || '').trim().replace(/\/$/, '')).filter(Boolean));
}

function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();

  const origin = req.get('origin');
  // Browser requests include Origin. Requests without it (e.g. server-to-server/API clients)
  // continue to work; cookie-based authentication is not used by this application.
  if (!origin) return next();

  if (!configuredOrigins().has(origin.replace(/\/$/, ''))) {
    return res.status(403).json({ message: 'Request origin is not allowed' });
  }

  return next();
}

function createRateLimiter({ windowMs, max, message }) {
  const clients = new Map();
  let lastCleanup = Date.now();

  return (req, res, next) => {
    const now = Date.now();
    if (now - lastCleanup > windowMs) {
      for (const [ip, entry] of clients) {
        if (entry.resetAt <= now) clients.delete(ip);
      }
      lastCleanup = now;
    }

    const key = req.ip || req.socket.remoteAddress || 'unknown';
    let entry = clients.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      clients.set(key, entry);
    }

    entry.count += 1;
    res.set('RateLimit-Limit', String(max));
    res.set('RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    res.set('RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));
    if (entry.count > max) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
      return res.status(429).json({ message });
    }

    return next();
  };
}

const generalRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 600,
  message: 'Too many requests. Please try again shortly.'
});

const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many authentication requests. Please try again later.'
});

function securityHeaders(_req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin'
  });
  next();
}

module.exports = { authRateLimit, csrfProtection, generalRateLimit, securityHeaders };
