import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User } from '../models/index.js';

export function signToken(user) {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });
}

/** Requires a valid token and an active account. Sets req.user. */
export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'NOT_LOGGED_IN' });
    const payload = jwt.verify(token, config.jwtSecret);
    const user = await User.findById(payload.sub);
    if (!user || !user.active) return res.status(401).json({ error: 'NOT_LOGGED_IN' });
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'NOT_LOGGED_IN' });
  }
}

/** Blocks everything except password change until the first-login password change is done. */
export function requirePasswordChanged(req, res, next) {
  if (req.user.mustChangePassword) return res.status(403).json({ error: 'MUST_CHANGE_PASSWORD' });
  next();
}

export function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'ADMIN_ONLY' });
  next();
}
