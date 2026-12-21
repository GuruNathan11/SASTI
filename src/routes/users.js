import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { User, Contribution, getSettings } from '../models/index.js';
import { requireAdmin } from '../middleware/auth.js';
import { ah, bad, isId, notFound, str, validPassword } from '../utils/helpers.js';

const r = Router();

/** The amount must be one of the options in Settings. */
async function planAmount(v) {
  const s = await getSettings();
  if (v === undefined || v === null || v === '') return s.monthlyAmount;
  const n = Number(v);
  if (!s.plans.some((p) => p.amount === n)) throw bad('INVALID_PLAN');
  return n;
}

/** Everyone can see the member list (names only); admin sees full details. */
r.get(
  '/',
  ah(async (req, res) => {
    const isAdmin = req.user.role === 'admin';
    const filter = isAdmin ? {} : { active: true };
    const fields = isAdmin ? '-passwordHash -__v' : 'name username role active isMember';
    const users = await User.find(filter).select(fields).sort({ name: 1 });
    res.json({ users });
  })
);

r.post(
  '/',
  requireAdmin,
  ah(async (req, res) => {
    const username = str(req.body.username, 40).toLowerCase();
    const name = str(req.body.name, 80);
    const { password } = req.body;
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw bad('INVALID_USERNAME');
    if (!name) throw bad('NAME_REQUIRED');
    if (!validPassword(password)) throw bad('WEAK_PASSWORD');
    if (await User.exists({ username })) throw bad('USERNAME_TAKEN');
    const user = await User.create({
      username,
      name,
      phone: str(req.body.phone, 20),
      role: req.body.role === 'admin' ? 'admin' : 'user',
      isMember: req.body.isMember === undefined ? true : !!req.body.isMember,
      monthlyAmount: await planAmount(req.body.monthlyAmount),
      language: req.body.language === 'en' ? 'en' : 'ta',
      passwordHash: await bcrypt.hash(password, 10),
      mustChangePassword: true,
    });
    res.status(201).json({ user: user.toSafeJSON() });
  })
);

r.put(
  '/:id',
  requireAdmin,
  ah(async (req, res) => {
    if (!isId(req.params.id)) throw notFound();
    const user = await User.findById(req.params.id);
    if (!user) throw notFound();
    const self = user._id.equals(req.user._id);
    if (req.body.name !== undefined) {
      const n = str(req.body.name, 80);
      if (!n) throw bad('NAME_REQUIRED');
      user.name = n;
    }
    if (req.body.phone !== undefined) user.phone = str(req.body.phone, 20);
    if (req.body.role !== undefined) {
      if (self && req.body.role !== 'admin') throw bad('CANNOT_DEMOTE_SELF');
      user.role = req.body.role === 'admin' ? 'admin' : 'user';
    }
    if (req.body.isMember !== undefined) user.isMember = !!req.body.isMember;
    if (req.body.monthlyAmount !== undefined) user.monthlyAmount = await planAmount(req.body.monthlyAmount);
    if (req.body.active !== undefined) {
      if (self && !req.body.active) throw bad('CANNOT_DISABLE_SELF');
      user.active = !!req.body.active;
    }
    await user.save();
    res.json({ user: user.toSafeJSON() });
  })
);

/** Admin sets a temporary password; the member must change it on next login. */
r.post(
  '/:id/reset-password',
  requireAdmin,
  ah(async (req, res) => {
    if (!isId(req.params.id)) throw notFound();
    const user = await User.findById(req.params.id);
    if (!user) throw notFound();
    if (!validPassword(req.body.password)) throw bad('WEAK_PASSWORD');
    user.passwordHash = await bcrypt.hash(req.body.password, 10);
    user.mustChangePassword = true;
    await user.save();
    res.json({ ok: true });
  })
);

r.delete(
  '/:id',
  requireAdmin,
  ah(async (req, res) => {
    if (!isId(req.params.id)) throw notFound();
    if (req.user._id.equals(req.params.id)) throw bad('CANNOT_DELETE_SELF');
    if (await Contribution.exists({ user: req.params.id })) throw bad('USER_HAS_PAYMENTS');
    const out = await User.findByIdAndDelete(req.params.id);
    if (!out) throw notFound();
    res.json({ ok: true });
  })
);

export default r;
