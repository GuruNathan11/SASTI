import { Router } from 'express';
import { Category, LedgerEntry, PAYMENT_MODES } from '../models/index.js';
import { requireAdmin } from '../middleware/auth.js';
import { ah, bad, isId, notFound, str, toAmount, toDate, yearRange } from '../utils/helpers.js';

/* ---------- Categories (admin creates any heading they need) ---------- */
export const categories = Router();

categories.get(
  '/',
  ah(async (req, res) => {
    const list = await Category.find().sort({ type: 1, nameEn: 1 }).lean();
    res.json({ categories: list });
  })
);

categories.post(
  '/',
  requireAdmin,
  ah(async (req, res) => {
    const nameEn = str(req.body.nameEn, 80);
    const nameTa = str(req.body.nameTa, 80);
    if (!nameEn && !nameTa) throw bad('NAME_REQUIRED');
    if (!['income', 'expense'].includes(req.body.type)) throw bad('INVALID_TYPE');
    const c = await Category.create({ nameEn: nameEn || nameTa, nameTa: nameTa || nameEn, type: req.body.type });
    res.status(201).json({ category: c });
  })
);

categories.put(
  '/:id',
  requireAdmin,
  ah(async (req, res) => {
    if (!isId(req.params.id)) throw notFound();
    const c = await Category.findById(req.params.id);
    if (!c) throw notFound();
    if (req.body.nameEn !== undefined) c.nameEn = str(req.body.nameEn, 80) || c.nameEn;
    if (req.body.nameTa !== undefined) c.nameTa = str(req.body.nameTa, 80);
    if (req.body.active !== undefined) c.active = !!req.body.active;
    // Type cannot change once entries exist, otherwise totals would silently flip
    if (req.body.type !== undefined && req.body.type !== c.type) {
      if (!['income', 'expense'].includes(req.body.type)) throw bad('INVALID_TYPE');
      if (await LedgerEntry.exists({ category: c._id })) throw bad('CATEGORY_IN_USE');
      c.type = req.body.type;
    }
    await c.save();
    res.json({ category: c });
  })
);

categories.delete(
  '/:id',
  requireAdmin,
  ah(async (req, res) => {
    if (!isId(req.params.id)) throw notFound();
    if (await LedgerEntry.exists({ category: req.params.id })) throw bad('CATEGORY_IN_USE');
    const out = await Category.findByIdAndDelete(req.params.id);
    if (!out) throw notFound();
    res.json({ ok: true });
  })
);

/* ---------- Ledger entries (group Varavu / Selavu) ---------- */
export const ledger = Router();

ledger.get(
  '/',
  ah(async (req, res) => {
    const filter = {};
    if (req.query.year && req.query.year !== 'all') filter.date = yearRange(req.query.year);
    if (['income', 'expense'].includes(req.query.type)) filter.type = req.query.type;
    if (req.query.category && isId(req.query.category)) filter.category = req.query.category;
    const entries = await LedgerEntry.find(filter)
      .sort({ date: -1, createdAt: -1 })
      .populate('category', 'nameEn nameTa type')
      .lean();
    res.json({ entries });
  })
);

async function apply(e, body) {
  if (body.category !== undefined) {
    if (!isId(body.category)) throw bad('INVALID_CATEGORY');
    const cat = await Category.findById(body.category);
    if (!cat) throw bad('INVALID_CATEGORY');
    e.category = cat._id;
    e.type = cat.type; // type always follows the category
  }
  if (body.amount !== undefined) e.amount = toAmount(body.amount);
  if (body.date !== undefined) e.date = toDate(body.date);
  if (body.mode !== undefined) e.mode = PAYMENT_MODES.includes(body.mode) ? body.mode : 'cash';
  if (body.description !== undefined) e.description = str(body.description);
}

ledger.post(
  '/',
  requireAdmin,
  ah(async (req, res) => {
    const e = new LedgerEntry({ createdBy: req.user._id, updatedBy: req.user._id });
    if (!req.body.category) throw bad('INVALID_CATEGORY');
    if (req.body.amount === undefined || req.body.amount === '') throw bad('INVALID_AMOUNT');
    await apply(e, req.body);
    if (!e.date) throw bad('INVALID_DATE');
    await e.save();
    res.status(201).json({ entry: e });
  })
);

ledger.put(
  '/:id',
  requireAdmin,
  ah(async (req, res) => {
    if (!isId(req.params.id)) throw notFound();
    const e = await LedgerEntry.findById(req.params.id);
    if (!e) throw notFound();
    await apply(e, req.body);
    e.updatedBy = req.user._id;
    await e.save();
    res.json({ entry: e });
  })
);

ledger.delete(
  '/:id',
  requireAdmin,
  ah(async (req, res) => {
    if (!isId(req.params.id)) throw notFound();
    const out = await LedgerEntry.findByIdAndDelete(req.params.id);
    if (!out) throw notFound();
    res.json({ ok: true });
  })
);
