// Dates as they were in Saudi Arabia, whatever the phone's own time is.
const EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const at = (iso: string) => { const d = new Date(Date.parse(iso) + 3 * 36e5); return Number.isNaN(d.getTime()) ? null : { day: d.getUTCDate(), month: d.getUTCMonth(), year: d.getUTCFullYear() }; };
/** December 2026 */
export function monthYear(iso: string, lang: 'en' | 'ar', brief?: boolean) { const d = at(iso); return d ? `${lang === 'ar' ? AR[d.month] : brief ? EN[d.month].slice(0, 3) : EN[d.month]} ${d.year}` : ''; }
/** December 24, 2026 · 24 ديسمبر 2026 */
export function dayMonthYear(iso: string, lang: 'en' | 'ar') { const d = at(iso); return !d ? '' : lang === 'ar' ? `${d.day} ${AR[d.month]} ${d.year}` : `${EN[d.month]} ${d.day}, ${d.year}`; }
