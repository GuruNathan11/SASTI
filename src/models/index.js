import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const ObjectId = Schema.Types.ObjectId;

export const PAYMENT_MODES = ['cash', 'upi', 'bank', 'other'];
export const LANGUAGES = ['en', 'ta'];

/* ---------------- Users (admin + members) ---------------- */
const userSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, trim: true, default: '' },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['admin', 'user'], default: 'user' },
    active: { type: Boolean, default: true },
    // true = pays the monthly contribution and appears in the member tables
    isMember: { type: Boolean, default: true },
    // Monthly contribution for this member (one of the amounts in Settings.plans).
    // Empty = the default amount (the first plan).
    monthlyAmount: { type: Number, min: 0 },
    mustChangePassword: { type: Boolean, default: true },
    language: { type: String, enum: LANGUAGES, default: 'ta' },
    // Clothing sizes: each member edits their own, admin can edit anyone's
    shirtSize: { type: String, default: '' },
    paniyanSize: { type: String, default: '' },
    sizeUpdatedAt: { type: Date },
    sizeUpdatedBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

userSchema.methods.toSafeJSON = function () {
  const o = this.toObject();
  delete o.passwordHash;
  delete o.__v;
  return o;
};

export const User = model('User', userSchema);

/* ---------------- Monthly member contributions ---------------- */
const contributionSchema = new Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    year: { type: Number, required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    amount: { type: Number, required: true, min: 0 },
    paidDate: { type: Date, required: true },
    mode: { type: String, enum: PAYMENT_MODES, default: 'cash' },
    note: { type: String, default: '', trim: true },
    createdBy: { type: ObjectId, ref: 'User' },
    updatedBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true }
);
contributionSchema.index({ user: 1, year: 1, month: 1 }, { unique: true });
export const Contribution = model('Contribution', contributionSchema);

/* ---------------- Donations ---------------- */
const donationSchema = new Schema(
  {
    donorName: { type: String, required: true, trim: true },
    phone: { type: String, default: '', trim: true },
    member: { type: ObjectId, ref: 'User' }, // optional: if a member donated
    amount: { type: Number, required: true, min: 0 },
    date: { type: Date, required: true },
    mode: { type: String, enum: PAYMENT_MODES, default: 'cash' },
    purpose: { type: String, default: '', trim: true },
    note: { type: String, default: '', trim: true },
    createdBy: { type: ObjectId, ref: 'User' },
    updatedBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true }
);
donationSchema.index({ date: -1 });
export const Donation = model('Donation', donationSchema);

/* ---------------- Group income/expense categories (admin defined) ---------------- */
const categorySchema = new Schema(
  {
    nameEn: { type: String, required: true, trim: true },
    nameTa: { type: String, default: '', trim: true },
    type: { type: String, enum: ['income', 'expense'], required: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);
export const Category = model('Category', categorySchema);

/* ---------------- Group Varavu / Selavu ledger ---------------- */
const ledgerSchema = new Schema(
  {
    type: { type: String, enum: ['income', 'expense'], required: true },
    category: { type: ObjectId, ref: 'Category', required: true },
    amount: { type: Number, required: true, min: 0 },
    date: { type: Date, required: true },
    mode: { type: String, enum: PAYMENT_MODES, default: 'cash' },
    description: { type: String, default: '', trim: true },
    createdBy: { type: ObjectId, ref: 'User' },
    updatedBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true }
);
ledgerSchema.index({ date: -1 });
export const LedgerEntry = model('LedgerEntry', ledgerSchema);

/* ---------------- App settings (single document) ---------------- */
const settingsSchema = new Schema(
  {
    key: { type: String, default: 'main', unique: true },
    groupNameEn: { type: String, default: 'Kandha Sashti Thirupani Kuzhu, Mamsapuram' },
    groupNameTa: { type: String, default: 'கந்த சஷ்டி திருப்பணி குழு மம்சாபுரம்' },
    taglineEn: { type: String, default: 'Vel Vel Murugan' },
    taglineTa: { type: String, default: 'வேல் வேல் முருகன்' },
    // Default monthly amount (always kept equal to the first plan's amount)
    monthlyAmount: { type: Number, default: 500, min: 0 },
    // Monthly amount options, each with its own payment QR code
    plans: {
      type: [
        {
          _id: false,
          amount: { type: Number, required: true, min: 1 },
          qrImage: { type: String, default: '' },
        },
      ],
      default: () => [{ amount: 500, qrImage: '' }, { amount: 300, qrImage: '' }],
    },
    upiId: { type: String, default: '' },
    payeeName: { type: String, default: '' },
    qrImage: { type: String, default: '' }, // older single QR; moved into plans on start
    shirtSizes: { type: [String], default: ['36', '38', '40', '42', '44', '46'] },
    paniyanSizes: { type: [String], default: ['75', '80', '85', '90', '95', '100', '105'] },
  },
  { timestamps: true }
);
export const Settings = model('Settings', settingsSchema);

/** A member's monthly amount, falling back to the default. */
export function amountFor(user, settings) {
  return typeof user?.monthlyAmount === 'number' ? user.monthlyAmount : settings.monthlyAmount;
}

export async function getSettings() {
  let s = await Settings.findOne({ key: 'main' });
  if (!s) s = await Settings.create({ key: 'main' });
  return s;
}
