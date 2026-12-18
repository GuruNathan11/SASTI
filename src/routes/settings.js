import { Router } from 'express';
import { getSettings } from '../models/index.js';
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
    if (b.monthlyAmount !== undefined) s.monthlyAmount = toAmount(b.monthlyAmount);
    if (b.qrImage !== undefined) {
      if (b.qrImage === '') s.qrImage = '';
      else if (typeof b.qrImage === 'string' && /^data:image\/(png|jpe?g|webp);base64,/.test(b.qrImage) && b.qrImage.length <= MAX_QR)
        s.qrImage = b.qrImage;
      else throw bad('INVALID_IMAGE');
    }
    if (b.shirtSizes !== undefined) s.shirtSizes = sizeList(b.shirtSizes);
    if (b.paniyanSizes !== undefined) s.paniyanSizes = sizeList(b.paniyanSizes);
    await s.save();
    const o = s.toObject();
    delete o._id; delete o.__v; delete o.key;
    res.json({ settings: o });
  })
);
