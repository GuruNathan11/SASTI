import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { User, LANGUAGES } from '../models/index.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { ah, bad, str, validPassword } from '../utils/helpers.js';

const r = Router();

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });

r.post(
  '/login',
  loginLimiter,
  ah(async (req, res) => {
    const username = str(req.body.username, 50).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const user = username ? await User.findOne({ username }) : null;
    const ok = user && (await bcrypt.compare(password, user.passwordHash));
    if (!ok) return res.status(401).json({ error: 'INVALID_LOGIN' });
    if (!user.active) return res.status(403).json({ error: 'ACCOUNT_DISABLED' });
    res.json({ token: signToken(user), user: user.toSafeJSON() });
  })
);

r.get('/me', requireAuth, (req, res) => res.json({ user: req.user.toSafeJSON() }));

r.post(
  '/change-password',
  requireAuth,
  ah(async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    if (!(await bcrypt.compare(String(currentPassword || ''), req.user.passwordHash)))
      throw bad('WRONG_CURRENT_PASSWORD');
    if (!validPassword(newPassword)) throw bad('WEAK_PASSWORD');
    if (newPassword === currentPassword) throw bad('SAME_PASSWORD');
    req.user.passwordHash = await bcrypt.hash(newPassword, 10);
    req.user.mustChangePassword = false;
    await req.user.save();
    res.json({ user: req.user.toSafeJSON() });
  })
);

/** Profile: members can change their display name, phone and language. */
r.patch(
  '/profile',
  requireAuth,
  ah(async (req, res) => {
    const { name, phone, language } = req.body;
    if (name !== undefined) {
      const n = str(name, 80);
      if (!n) throw bad('NAME_REQUIRED');
      req.user.name = n;
    }
    if (phone !== undefined) req.user.phone = str(phone, 20);
    if (language !== undefined) {
      if (!LANGUAGES.includes(language)) throw bad();
      req.user.language = language;
    }
    await req.user.save();
    res.json({ user: req.user.toSafeJSON() });
  })
);

export default r;
