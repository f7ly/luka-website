/** Number, date and size formatting that follows the current language. */
import { lang, t } from './i18n.js';

const locale = () => (lang() === 'ar' ? 'ar-u-ca-gregory-nu-latn' : 'en-GB');
const toDate = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const num = (value) => Number(value || 0).toLocaleString('en-US');

export function date(value) {
  const d = toDate(value);
  return d ? d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
}

export function dateTime(value) {
  const d = toDate(value);
  return d
    ? d.toLocaleString(locale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' })
    : '—';
}

export const money = (value) => `${Number(value || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })} ${t('SAR')}`;

export function bytes(value) {
  const n = Number(value || 0);
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

/** Current hour in Riyadh (0–23). */
export const riyadhHour = () =>
  Number(new Date().toLocaleString('en-US', { timeZone: 'Asia/Riyadh', hour: 'numeric', hour12: false })) % 24;
