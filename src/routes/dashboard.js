import { Router } from 'express';
import { Contribution, Donation, LedgerEntry, User, getSettings, amountFor } from '../models/index.js';
import { ah, yearRange } from '../utils/helpers.js';

const r = Router();

const sum = async (Model, match) => {
  const [row] = await Model.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: '$amount' } } }]);
  return row ? row.total : 0;
};

/** How many months are due so far in a given year (all 12 for past years, 0 for future years). */
function monthsDue(year) {
  const now = new Date();
  const cy = now.getFullYear();
  if (year < cy) return 12;
  if (year > cy) return 0;
  return now.getMonth() + 1;
}

r.get(
  '/',
  ah(async (req, res) => {
    const year = Number(req.query.year) || new Date().getFullYear();
    const range = yearRange(year);

    const [contribAll, donationAll, incomeAll, expenseAll] = await Promise.all([
      sum(Contribution, {}),
      sum(Donation, {}),
      sum(LedgerEntry, { type: 'income' }),
      sum(LedgerEntry, { type: 'expense' }),
    ]);
    const [contribYear, donationYear, incomeYear, expenseYear] = await Promise.all([
      sum(Contribution, { year }),
      sum(Donation, { date: range }),
      sum(LedgerEntry, { type: 'income', date: range }),
      sum(LedgerEntry, { type: 'expense', date: range }),
    ]);

    const settings = await getSettings();
    const members = await User.find({ active: true, isMember: true }).select('name monthlyAmount').sort({ name: 1 }).lean();
    const paidCounts = await Contribution.aggregate([
      { $match: { year } },
      { $group: { _id: '$user', months: { $push: '$month' }, total: { $sum: '$amount' } } },
    ]);
    const byUser = new Map(paidCounts.map((p) => [p._id.toString(), p]));
    const due = monthsDue(year);
    const memberStatus = members.map((m) => {
      const p = byUser.get(m._id.toString());
      const paidMonths = p ? p.months.sort((a, b) => a - b) : [];
      const pendingMonths = [];
      for (let mo = 1; mo <= due; mo++) if (!paidMonths.includes(mo)) pendingMonths.push(mo);
      const monthlyAmount = amountFor(m, settings);
      return {
        _id: m._id,
        name: m.name,
        monthlyAmount,
        paidMonths,
        paidTotal: p ? p.total : 0,
        pendingMonths,
        pendingAmount: pendingMonths.length * monthlyAmount,
      };
    });

    // Latest activity across all three kinds of money movement
    const [lc, ld, ll] = await Promise.all([
      Contribution.find().sort({ createdAt: -1 }).limit(6).populate('user', 'name').lean(),
      Donation.find().sort({ createdAt: -1 }).limit(6).lean(),
      LedgerEntry.find().sort({ createdAt: -1 }).limit(6).populate('category', 'nameEn nameTa').lean(),
    ]);
    const recent = [
      ...lc.map((x) => ({ kind: 'contribution', _id: x._id, amount: x.amount, date: x.paidDate, createdAt: x.createdAt, name: x.user?.name, month: x.month, year: x.year })),
      ...ld.map((x) => ({ kind: 'donation', _id: x._id, amount: x.amount, date: x.date, createdAt: x.createdAt, name: x.donorName })),
      ...ll.map((x) => ({ kind: x.type, _id: x._id, amount: x.amount, date: x.date, createdAt: x.createdAt, category: x.category, name: x.description })),
    ]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 8);

    res.json({
      year,
      monthlyAmount: settings.monthlyAmount,
      allTime: {
        contributions: contribAll,
        donations: donationAll,
        otherIncome: incomeAll,
        expenses: expenseAll,
        totalIncome: contribAll + donationAll + incomeAll,
        balance: contribAll + donationAll + incomeAll - expenseAll,
      },
      thisYear: {
        contributions: contribYear,
        donations: donationYear,
        otherIncome: incomeYear,
        expenses: expenseYear,
        totalIncome: contribYear + donationYear + incomeYear,
        net: contribYear + donationYear + incomeYear - expenseYear,
      },
      memberCount: members.length,
      memberStatus,
      me: memberStatus.find((m) => m._id.equals(req.user._id)) || null,
      recent,
    });
  })
);

export default r;
