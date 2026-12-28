// Phone numbers in the Gulf: the only ones a code is sent to. The app's page and the server read a number the same way from
// here (src/worker/phone.js), so however it's written it's always kept as one: the country's key, then the number.
export type Gulf = { key: string; iso: string; name: 'sa' | 'ae' | 'kw' | 'qa' | 'bh' | 'om'; flag: string; /** A mobile there, without the key or a zero before it. */ mobile: RegExp; hint: string };
export const GULF: Gulf[] = [
  { key: '966', iso: 'SA', name: 'sa', flag: '🇸🇦', mobile: /^5\d{8}$/, hint: '500000000' },
  { key: '971', iso: 'AE', name: 'ae', flag: '🇦🇪', mobile: /^5[02-68]\d{7}$/, hint: '500000000' },
  { key: '965', iso: 'KW', name: 'kw', flag: '🇰🇼', mobile: /^(41|[569]\d)\d{6}$/, hint: '50000000' },
  { key: '974', iso: 'QA', name: 'qa', flag: '🇶🇦', mobile: /^[3567]\d{7}$/, hint: '30000000' },
  { key: '973', iso: 'BH', name: 'bh', flag: '🇧🇭', mobile: /^(3\d|6[346])\d{6}$/, hint: '30000000' },
  { key: '968', iso: 'OM', name: 'om', flag: '🇴🇲', mobile: /^[79]\d{7}$/, hint: '90000000' },
];
export const gulfAt = (key: string) => GULF.find((g) => g.key === key);
/** The country someone is in, when it's one of these; Saudi Arabia for anyone else. */
export const keyOfPlace = (iso?: string | null) => (GULF.find((g) => g.iso === String(iso || '').toUpperCase()) || GULF[0]).key;

/** Only the digits (Arabic ones too), with a + before them when the country's key was written that way. */
export function digitsOf(typed: string) {
  const v = String(typed || '').slice(0, 60).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[^\d+]/g, '');
  const d = v.replace(/\D/g, '');
  return v.startsWith('+') || d.startsWith('00') ? '+' + d.replace(/^00/, '') : d;
}
/** The number as it's kept, or why it can't be: `far` when it's from another country, `wrong` when it isn't a mobile. */
export function readPhone(typed: string, key: string): { phone: string; key: string; rest: string } | { no: 'far' | 'wrong' } {
  const v = digitsOf(typed); const d = v.replace('+', '');
  // With its key, however that was written.
  for (const g of GULF) if (d.startsWith(g.key)) { const rest = d.slice(3).replace(/^0/, ''); if (g.mobile.test(rest)) return { phone: g.key + rest, key: g.key, rest }; if (v.startsWith('+')) return { no: 'wrong' }; }
  if (v.startsWith('+')) return { no: 'far' };
  const g = gulfAt(key) || GULF[0]; const rest = d.replace(/^0/, '');
  if (g.mobile.test(rest)) return { phone: g.key + rest, key: g.key, rest };
  return { no: rest.length > 9 ? 'far' : 'wrong' };
}
/** In its country's own groups: 50 123 4567, 5012 3456. */
export const spaced = (rest: string, key: string) => (rest.startsWith('+') || rest.length > 9 ? rest : (key === '966' || key === '971' ? [rest.slice(0, 2), rest.slice(2, 5), rest.slice(5)] : [rest.slice(0, 4), rest.slice(4)]).filter(Boolean).join(' '));
