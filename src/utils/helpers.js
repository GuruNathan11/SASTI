import mongoose from 'mongoose';

/** Wraps an async route so thrown errors reach the error handler. */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export const bad = (code = 'INVALID_INPUT') => new HttpError(400, code);
export const notFound = () => new HttpError(404, 'NOT_FOUND');

export function isId(v) {
  return mongoose.Types.ObjectId.isValid(v);
}

export function toAmount(v) {
  if (v === '' || v === null || v === undefined) throw bad('INVALID_AMOUNT');
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw bad('INVALID_AMOUNT');
  return Math.round(n * 100) / 100;
}

export function toDate(v) {
  const d = v ? new Date(v) : null;
  if (!d || Number.isNaN(d.getTime())) throw bad('INVALID_DATE');
  return d;
}

export function str(v, max = 500) {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

/** Date range for a calendar year (UTC). */
export function yearRange(year) {
  const y = Number(year);
  return { $gte: new Date(Date.UTC(y, 0, 1)), $lt: new Date(Date.UTC(y + 1, 0, 1)) };
}

export function validPassword(p) {
  return typeof p === 'string' && p.length >= 6 && p.length <= 100;
}
