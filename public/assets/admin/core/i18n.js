/**
 * Arabic / English.
 *
 * The interface is written in English; `locales/ar.js` maps each English string
 * to its Arabic text (gettext style). `t('Saved {n} items', { n: 3 })` fills
 * placeholders. Anything missing from the dictionary falls back to English.
 */
import ar, { OMIT } from '../locales/ar.js';

const STORAGE_KEY = 'luka_studio_lang';
const listeners = new Set();

let current = (() => {
  try { return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'ar'; } catch { return 'ar'; }
})();

const fill = (text, vars) =>
  vars ? String(text).replace(/\{(\w+)\}/g, (match, key) => (vars[key] !== undefined ? vars[key] : match)) : String(text);

export function t(text, vars) {
  if (OMIT.has(text)) return '';
  const translated = current === 'ar' && Object.hasOwn(ar, text) ? ar[text] : text;
  return fill(translated, vars);
}

export const lang = () => current;

function applyToDocument() {
  document.documentElement.lang = current;
  document.documentElement.dir = current === 'ar' ? 'rtl' : 'ltr';
}

export function setLang(next) {
  current = next === 'en' ? 'en' : 'ar';
  try { localStorage.setItem(STORAGE_KEY, current); } catch { /* private mode */ }
  applyToDocument();
  listeners.forEach((listener) => listener(current));
}

export const onLangChange = (listener) => listeners.add(listener);

/** Translate static markup marked with data-i18n / data-i18n-label. */
export function translateStatic(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-label]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.i18nLabel)));
}

/** Keys missing from the Arabic dictionary (used by the repository checks). */
export const missing = (keys) => keys.filter((key) => !Object.hasOwn(ar, key));

applyToDocument();
