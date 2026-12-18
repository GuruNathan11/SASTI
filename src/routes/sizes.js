import { Router } from 'express';
import { User, getSettings } from '../models/index.js';
import { ah, bad, isId, notFound, str } from '../utils/helpers.js';

const r = Router();

/** Everyone can see everyone's sizes. */
r.get(
  '/',
  ah(async (req, res) => {
    const users = await User.find({ active: true, $or: [{ isMember: true }, { _id: req.user._id }] })
      .select('name username shirtSize paniyanSize sizeUpdatedAt')
      .sort({ name: 1 })
      .lean();
    const s = await getSettings();
    res.json({ users, shirtSizes: s.shirtSizes, paniyanSizes: s.paniyanSizes });
  })
);

/** A member may edit only their own sizes; admin may edit anyone's. */
r.put(
  '/:userId',
  ah(async (req, res) => {
    const { userId } = req.params;
    if (!isId(userId)) throw notFound();
    const isSelf = req.user._id.equals(userId);
    if (!isSelf && req.user.role !== 'admin') return res.status(403).json({ error: 'NOT_YOUR_RECORD' });
    const user = await User.findById(userId);
    if (!user) throw notFound();
    const s = await getSettings();
    const shirt = str(req.body.shirtSize, 20);
    const paniyan = str(req.body.paniyanSize, 20);
    if (shirt && !s.shirtSizes.includes(shirt)) throw bad('INVALID_SIZE');
    if (paniyan && !s.paniyanSizes.includes(paniyan)) throw bad('INVALID_SIZE');
    user.shirtSize = shirt;
    user.paniyanSize = paniyan;
    user.sizeUpdatedAt = new Date();
    user.sizeUpdatedBy = req.user._id;
    await user.save();
    res.json({ ok: true });
  })
);

export default r;
