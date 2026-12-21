import { Router } from 'express';
import { getSettings, User } from '../models/index.js';
import { requireAdmin } from '../middleware/auth.js';
import { ah, bad, str, toAmount } from '../utils/helpers.js';

/** Public: only what the login page needs (group name and tagline). */
export const publicSettings = Router();
publicSettings.get(
  '/',
  ah(async (req, res) => {
    const s = await getSettings();
    res.json({ groupNameEn: s.groupNameEn, groupNameTa: s.groupNameTa, taglineEn: s.taglineEn, taglineTa: s.taglineTa });
  })
);

export const settings = Router();

settings.get(
  '/',
  ah(async (req, res) => {
    const s = await getSettings();
    const o = s.toObject();
    delete o._id; delete o.__v; delete o.key;
    res.json({ settings: o });
  })
);

const MAX_QR = 1.5 * 1024 * 1024; // ~1.1 MB image as base64

function qrValue(v) {
  if (v === '' || v === undefined || v === null) return '';
  if (typeof v === 'string' && /^data:image\/(png|jpe?g|webp);base64,/.test(v) && v.length <= MAX_QR) return v;
  throw bad('INVALID_IMAGE');
}

/** Monthly amount options: 1–6 different amounts, each with an optional QR image. */
function planList(v) {
  if (!Array.isArray(v) || v.length < 1 || v.length > 6) throw bad('INVALID_PLANS');
  const plans = v.map((p) => ({ amount: toAmount(p?.amount), qrImage: qrValue(p?.qrImage) }));
  const amounts = plans.map((p) => p.amount);
  if (amounts.some((a) => a <= 0) || new Set(amounts).size !== amounts.length) throw bad('INVALID_PLANS');
  return plans;
}

function sizeList(v) {
  if (!Array.isArray(v)) throw bad();
  const list = [...new Set(v.map((x) => str(String(x), 20)).filter(Boolean))];
  if (!list.length || list.length > 40) throw bad('INVALID_SIZE_LIST');
  return list;
}

settings.put(
  '/',
  requireAdmin,
  ah(async (req, res) => {
    const s = await getSettings();
    const b = req.body;
    for (const k of ['groupNameEn', 'groupNameTa', 'taglineEn', 'taglineTa', 'upiId', 'payeeName']) {
      if (b[k] !== undefined) s[k] = str(b[k], 150);
    }
    if (b.plans !== undefined) {
      const plans = planList(b.plans);
      // An amount still used by members cannot be removed
      const removed = s.plans.map((p) => p.amount).filter((a) => !plans.some((p) => p.amount === a));
      if (removed.length && (await User.exists({ monthlyAmount: { $in: removed } }))) throw bad('PLAN_IN_USE');
      s.plans = plans;
      s.monthlyAmount = plans[0].amount; // first option is the default
      s.qrImage = '';
    }
    if (b.shirtSizes !== undefined) s.shirtSizes = sizeList(b.shirtSizes);
    if (b.paniyanSizes !== undefined) s.paniyanSizes = sizeList(b.paniyanSizes);
    await s.save();
    const o = s.toObject();
    delete o._id; delete o.__v; delete o.key;
    res.json({ settings: o });
  })
);
