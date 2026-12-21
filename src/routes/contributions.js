import { Router } from 'express';
import { Contribution, User, getSettings, amountFor, PAYMENT_MODES } from '../models/index.js';
import { requireAdmin } from '../middleware/auth.js';
import { ah, bad, isId, notFound, str, toAmount, toDate } from '../utils/helpers.js';

const r = Router();

function parseYear(v) {
  const y = Number(v);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) throw bad('INVALID_YEAR');
  return y;
}

/** Years that have any payment, plus the current year. */
r.get(
  '/years',
  ah(async (req, res) => {
    const years = await Contribution.distinct('year');
    const now = new Date().getFullYear();
    const all = [...new Set([...years, now])].sort((a, b) => b - a);
    res.json({ years: all });
  })
);

/** Month-by-month table for one year. Visible to every member. */
r.get(
  '/',
  ah(async (req, res) => {
    const year = parseYear(req.query.year || new Date().getFullYear());
    const records = await Contribution.find({ year }).sort({ month: 1 }).lean();
    const userIdsWithRecords = [...new Set(records.map((x) => x.user.toString()))];
    const members = await User.find({ $or: [{ active: true, isMember: true }, { _id: { $in: userIdsWithRecords } }] })
      .select('name username active role isMember monthlyAmount')
      .sort({ name: 1 })
      .lean();
    const settings = await getSettings();
    for (const m of members) m.monthlyAmount = amountFor(m, settings);
    res.json({ year, monthlyAmount: settings.monthlyAmount, members, records });
  })
);

/** Record a payment for one member for one or more months of a year. */
r.post(
  '/',
  requireAdmin,
  ah(async (req, res) => {
    const { userId } = req.body;
    const member = isId(userId) ? await User.findById(userId).select('monthlyAmount') : null;
    if (!member) throw bad('INVALID_MEMBER');
    const year = parseYear(req.body.year);
    const months = [...new Set((req.body.months || []).map(Number))].filter((m) => m >= 1 && m <= 12);
    if (!months.length) throw bad('SELECT_MONTHS');
    const settings = await getSettings();
    const amount = req.body.amount === undefined || req.body.amount === '' ? amountFor(member, settings) : toAmount(req.body.amount);
    const paidDate = toDate(req.body.paidDate);
    const mode = PAYMENT_MODES.includes(req.body.mode) ? req.body.mode : 'cash';
    const note = str(req.body.note);

    const existing = await Contribution.find({ user: userId, year, month: { $in: months } }).select('month');
    if (existing.length) {
      return res.status(409).json({ error: 'ALREADY_PAID', months: existing.map((e) => e.month) });
    }
    const docs = await Contribution.insertMany(
      months.map((month) => ({
        user: userId, year, month, amount, paidDate, mode, note,
        createdBy: req.user._id, updatedBy: req.user._id,
      }))
    );
    res.status(201).json({ records: docs });
  })
);

r.put(
  '/:id',
  requireAdmin,
  ah(async (req, res) => {
    if (!isId(req.params.id)) throw notFound();
    const c = await Contribution.findById(req.params.id);
    if (!c) throw notFound();
    if (req.body.amount !== undefined) c.amount = toAmount(req.body.amount);
    if (req.body.paidDate !== undefined) c.paidDate = toDate(req.body.paidDate);
    if (req.body.mode !== undefined) {
      if (!PAYMENT_MODES.includes(req.body.mode)) throw bad();
      c.mode = req.body.mode;
    }
    if (req.body.note !== undefined) c.note = str(req.body.note);
    c.updatedBy = req.user._id;
    await c.save();
    res.json({ record: c });
  })
);

r.delete(
  '/:id',
  requireAdmin,
  ah(async (req, res) => {
    if (!isId(req.params.id)) throw notFound();
    const out = await Contribution.findByIdAndDelete(req.params.id);
    if (!out) throw notFound();
    res.json({ ok: true });
  })
);

export default r;
