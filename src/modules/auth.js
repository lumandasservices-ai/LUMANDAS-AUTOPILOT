const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const session = require('express-session');
const { rateLimit } = require('express-rate-limit');
const {
  getOwnerSessionVersion,
  isSessionCurrent,
  readOwner
} = require('./owner-password-reset');

const folder = path.resolve(__dirname, '../../data/auth');
readOwner(folder);

const secret = process.env.SESSION_SECRET?.trim() || fs.readFileSync(
  path.join(folder, 'session.key'), 'utf8'
).trim();

if (secret.length < 32) {
  throw new Error('SESSION_SECRET must contain at least 32 characters.');
}

const sessionMiddleware = session({
  name: 'lumandas.sid',
  secret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    maxAge: 8 * 60 * 60 * 1000
  }
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: () => 'owner-login',
  message: {
    success: false,
    error: 'Too many login attempts. Try again in 15 minutes.'
  }
});

function authenticateOwner(username, password) {
  const owner = readOwner(folder);
  if (username !== owner.username ||
      typeof password !== 'string' ||
      password.length > 1024) return null;

  const hash = crypto.scryptSync(password, owner.salt, 64);
  const expected = Buffer.from(owner.hash, 'hex');

  if (hash.length !== expected.length ||
      !crypto.timingSafeEqual(hash, expected)) return null;

  return Number.isSafeInteger(owner.sessionVersion)
    ? owner.sessionVersion : 0;
}

function verifyOwner(username, password) {
  return authenticateOwner(username, password) !== null;
}

function isAuthenticated(sessionState) {
  return isSessionCurrent(sessionState, getOwnerSessionVersion(folder));
}

function requireOwner(req, res, next) {
  if (isAuthenticated(req.session)) {
    return next();
  }

  if (req.path.startsWith('/api/')) {
    return res.status(401).json({
      success: false,
      error: 'Owner login required'
    });
  }

  return res.redirect('/login');
}

module.exports = {
  sessionMiddleware,
  loginLimiter,
  authenticateOwner,
  verifyOwner,
  isAuthenticated,
  requireOwner
};
