import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { ADMIN_COOKIE_NAME, getCookieOptions, getJwtSecret } from '../middleware/auth.js';

function safeCompare(a, b) {
  const hashA = crypto.createHash('sha256').update(String(a)).digest();
  const hashB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export async function login(req, res) {
  try {
    const adminId = process.env.ADMIN_ID;
    const adminPassword = process.env.ADMIN_PASSWORD;

    if (!adminId || !adminPassword || !process.env.JWT_SECRET) {
      return res.status(500).json({
        error: 'Server authentication is not configured. Contact system administrator.',
      });
    }

    const { id, password } = req.body || {};
    if (typeof id !== 'string' || typeof password !== 'string' || !id.trim() || !password) {
      return res.status(400).json({ error: 'Admin ID and password are required.' });
    }

    const validId = safeCompare(id.trim(), adminId.trim());
    const validPass = safeCompare(password, adminPassword);

    if (!validId || !validPass) {
      return res.status(401).json({ error: 'Invalid Admin ID or password.' });
    }

    const token = jwt.sign(
      { sub: adminId.trim(), role: 'admin' },
      getJwtSecret(),
      {
        expiresIn: '24h',
        algorithm: 'HS256',
        issuer: 'arjun-portfolio',
        audience: 'arjun-portfolio-admin',
        subject: adminId.trim(),
      }
    );

    res.cookie(ADMIN_COOKIE_NAME, token, getCookieOptions());
    return res.json({
      authenticated: true,
      admin: { id: adminId.trim() },
    });
  } catch (err) {
    console.error('[AUTH] Login error:', err.message);
    return res.status(500).json({ error: 'Authentication service error.' });
  }
}

export async function logout(_req, res) {
  const opts = getCookieOptions();
  res.clearCookie(ADMIN_COOKIE_NAME, {
    httpOnly: opts.httpOnly,
    secure: opts.secure,
    sameSite: opts.sameSite,
    path: opts.path,
  });
  return res.json({ authenticated: false, message: 'Signed out successfully.' });
}

export async function me(req, res) {
  return res.json({
    authenticated: true,
    admin: { id: req.admin.sub },
  });
}
