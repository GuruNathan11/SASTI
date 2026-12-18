import { Router } from 'express';
import { Donation, User, PAYMENT_MODES } from '../models/index.js';
import { requireAdmin } from '../middleware/auth.js';
import { ah, bad, isId, notFound, str, toAmount, toDate, yearRange } from '../utils/helpers.js';

const r = Router();

r.get(
  '/',
  ah(async (req, res) => {
    const filter = {};
    if (req.query.year && req.query.year !== 'all') filter.date = yearRange(req.query.year);
    const donations = await Donation.find(filter).sort({ date: -1, createdAt: -1 }).populate('member', 'name').lean();
    res.json({ donations });
  })
);

async function apply(d, body) {
  if (body.donorName !== undefined) {
    d.donorName = str(body.donorName, 100);
    if (!d.donorName) throw bad('NAME_REQUIRED');
  }
  if (body.phone !== undefined) d.phone = str(body.phone, 20);
  if (body.member !== undefined) {
    if (!body.member) d.member = undefined;
    else if (isId(body.member) && (await User.exists({ _id: body.member }))) d.member = body.member;
    else throw bad('INVALID_MEMBER');
  }
  if (body.amount !== undefined) d.amount = toAmount(body.amount);
  if (body.date !== undefined) d.date = toDate(body.date);
  if (body.mode !== undefined) d.mode = PAYMENT_MODES.includes(body.mode) ? body.mode : 'cash';
  if (body.purpose !== undefined) d.purpose = str(body.purpose, 200);
  if (body.note !== undefined) d.note = str(body.note);
}

r.post(
  '/',
  requireAdmin,
  ah(async (req, res) => {
    const d = new Donation({ createdBy: req.user._id, updatedBy: req.user._id });
    await apply(d, { donorName: '', amount: undefined, date: undefined, ...req.body });
    if (d.amount === undefined) throw bad('INVALID_AMOUNT');
    if (!d.date) throw bad('INVALID_DATE');
    await d.save();
    res.status(201).json({ donation: d });
  })
);

r.put(
  '/:id',
  requireAdmin,
  ah(async (req, res) => {
    if (!isId(req.params.id)) throw notFound();
    const d = await Donation.findById(req.params.id);
    if (!d) throw notFound();
    await apply(d, req.body);
    d.updatedBy = req.user._id;
    await d.save();
    res.json({ donation: d });
  })
);

r.delete(
  '/:id',
  requireAdmin,
  ah(async (req, res) => {
    if (!isId(req.params.id)) throw notFound();
    const out = await Donation.findByIdAndDelete(req.params.id);
    if (!out) throw notFound();
    res.json({ ok: true });
  })
);

export default r;
