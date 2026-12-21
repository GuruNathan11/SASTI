import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { User, Category, getSettings } from './models/index.js';

const DEFAULT_CATEGORIES = [
  { nameEn: 'Pooja', nameTa: 'பூஜை', type: 'expense' },
  { nameEn: 'Annadhanam', nameTa: 'அன்னதானம்', type: 'expense' },
  { nameEn: 'Decoration', nameTa: 'அலங்காரம்', type: 'expense' },
  { nameEn: 'Dress (Shirt / Paniyan)', nameTa: 'ஆடை (சட்டை / பனியன்)', type: 'expense' },
  { nameEn: 'Travel', nameTa: 'பயணம்', type: 'expense' },
  { nameEn: 'Other Expense', nameTa: 'இதர செலவு', type: 'expense' },
  { nameEn: 'Hundi / Collection', nameTa: 'உண்டியல் வசூல்', type: 'income' },
  { nameEn: 'Sponsorship', nameTa: 'நன்கொடை உதவி', type: 'income' },
  { nameEn: 'Other Income', nameTa: 'இதர வரவு', type: 'income' },
];

/** First start: create settings, the first admin and some starter categories. Safe to run every start. */
export async function seed() {
  // Move an older single QR image into the matching amount option
  const s = await getSettings();
  if (!s.plans?.length) {
    s.plans = [{ amount: s.monthlyAmount || 500, qrImage: s.qrImage || '' }];
    await s.save();
  } else if (s.qrImage && !s.plans.some((p) => p.qrImage)) {
    const p = s.plans.find((x) => x.amount === s.monthlyAmount) || s.plans[0];
    p.qrImage = s.qrImage;
    s.qrImage = '';
    await s.save();
  }

  if (!(await User.exists({ role: 'admin' }))) {
    await User.create({
      username: config.adminUsername,
      name: 'Admin',
      role: 'admin',
      isMember: false, // the admin login itself is not a paying member; tick it in Members if it should be
      passwordHash: await bcrypt.hash(config.adminPassword, 10),
      mustChangePassword: true,
    });
    console.log(`Created first admin account "${config.adminUsername}". Change its password after logging in.`);
  }

  if ((await Category.countDocuments()) === 0) {
    await Category.insertMany(DEFAULT_CATEGORIES);
    console.log('Added starter income/expense categories.');
  }
}
