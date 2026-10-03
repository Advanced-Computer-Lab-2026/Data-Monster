const User = require('../models/User');
const { verifyAccessToken } = require('../utils/authToken');

const protect = async (req, res, next) => {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Bearer token is required' });
  }

  const payload = verifyAccessToken(authorization.slice(7));
  if (!payload) return res.status(401).json({ message: 'Invalid or expired token' });

  try {
    const user = await User.findById(payload.sub);
    if (!user || !user.isActive) return res.status(401).json({ message: 'Account is unavailable' });

    req.user = user;
    next();
  } catch {
    res.status(500).json({ message: 'Authentication failed' });
  }
};

const allowRoles = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ message: 'You do not have permission to perform this action' });
  }

  next();
};

module.exports = { protect, allowRoles };
