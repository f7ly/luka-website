/** Theme and language switching. */
import { SELECTORS } from './config.js';
import { HeaderNavigationMotion } from './header-nav.js';
import { $, $$, prefersReducedMotion } from './utils.js';

export const Preferences = {
  init() {
    this.initTheme();
    this.initLanguage();
    this.bindEvents();
  },

  initTheme() {
    let savedTheme = 'dark';
    try { savedTheme = localStorage.getItem('luka_theme') || 'dark'; } catch {}
    if (savedTheme === 'light') {
      document.body.classList.add('light-mode');
      this.updateThemeIcon('light');
    } else {
      this.updateThemeIcon('dark');
    }
  },

  toggleTheme() {
    const isLight = document.body.classList.toggle('light-mode');
    try { localStorage.setItem('luka_theme', isLight ? 'light' : 'dark'); } catch {}
    this.updateThemeIcon(isLight ? 'light' : 'dark');
  },

  updateThemeIcon(theme) {
    const sun = $('.sun-icon');
    const moon = $('.moon-icon');
    if (!sun || !moon) return;
    if (theme === 'light') {
      sun.style.display = 'none';
      moon.style.display = 'block';
    } else {
      sun.style.display = 'block';
      moon.style.display = 'none';
    }
  },

  initLanguage() {
    let savedLang = 'en';
    try { savedLang = localStorage.getItem('luka_lang') || 'en'; } catch {}
    this.setLanguage(savedLang);
  },

  toggleLanguage() {
    const currentLang = document.documentElement.lang;
    const newLang = currentLang === 'en' ? 'ar' : 'en';
    this.setLanguage(newLang, { animate: true });
  },

  /** The section at the top of the screen, so a language switch can keep the visitor there. */
  readingPosition() {
    const header = $(SELECTORS.header);
    const top = header ? header.getBoundingClientRect().bottom : 0;
    const section = $$('main > section, footer').find(el => !el.hidden && el.getBoundingClientRect().bottom > top + 1);
    return section ? { section, offset: section.getBoundingClientRect().top } : null;
  },

  setLanguage(lang, options = {}) {
    lang = lang === 'ar' ? 'ar' : 'en';
    const position = options.animate && window.scrollY > 0 ? this.readingPosition() : null;
    if (options.animate && !prefersReducedMotion) {
      document.body.classList.remove('is-language-switching');
      void document.body.offsetWidth;
      document.body.classList.add('is-language-switching');
    }
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    try { localStorage.setItem('luka_lang', lang); } catch {}

    const langBtnText = $('.lang-text');
    const langButton = $(SELECTORS.langToggle);
    if (langBtnText) langBtnText.textContent = lang === 'en' ? 'عربي' : 'English';
    if (langButton) {
      const label = lang === 'en' ? 'Switch language to Arabic' : 'Switch language to English';
      langButton.setAttribute('aria-label', label);
      langButton.setAttribute('title', label);
    }
    const nav = $('.cesium-nav');
    if (nav) nav.setAttribute('aria-label', lang === 'ar' ? 'التنقل في موقع لوكا' : 'LuKa website navigation');

    $$('[data-en-label][data-ar-label]').forEach(el => {
      const label = el.getAttribute(`data-${lang}-label`) || '';
      el.setAttribute('aria-label', label);
      el.setAttribute('title', label);
    });

    $$('[data-en][data-ar]').forEach(el => {
      const value = el.getAttribute(`data-${lang}`) ?? '';
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
        const placeholder = el.getAttribute(`data-${lang}-placeholder`);
        if (placeholder !== null) el.placeholder = placeholder;
      } else if (el.tagName === 'OPTION') {
        el.textContent = value;
      } else if (/<[a-z][\s\S]*>/i.test(value)) {
        el.innerHTML = value;
      } else {
        el.textContent = value;
      }
      const aria = el.getAttribute(`data-${lang}-label`);
      if (aria) el.setAttribute('aria-label', aria);
      const title = el.getAttribute(`data-${lang}-title`);
      if (title) el.setAttribute('title', title);
    });

    document.title = lang === 'ar' ? 'لوكا' : 'LuKa';
    const description = $('meta[name="description"]');
    if (description) description.content = lang === 'ar'
      ? 'لوكا، فنان مستقل من السعودية. الأغاني والفيديوهات والروابط.'
      : 'LuKa, independent artist from Saudi Arabia. Songs, videos and links.';

    // Text lengths change, so put the visitor back on the section they were reading.
    if (position) window.scrollTo({ top: window.scrollY + position.section.getBoundingClientRect().top - position.offset, behavior: 'instant' });
    HeaderNavigationMotion.lastY = window.scrollY;
    // The bar's items swap sides in Arabic, so move the highlight with them.
    requestAnimationFrame(() => HeaderNavigationMotion.positionIndicator(true));
    document.fonts?.ready.then(() => HeaderNavigationMotion.positionIndicator(true));
    document.dispatchEvent(new CustomEvent('luka:language', { detail: { lang } }));
    if (options.animate && !prefersReducedMotion) {
      window.setTimeout(() => document.body.classList.remove('is-language-switching'), 520);
    }
  },

  bindEvents() {
    $(SELECTORS.themeToggle)?.addEventListener('click', () => this.toggleTheme());
    $(SELECTORS.langToggle)?.addEventListener('click', () => this.toggleLanguage());
  }
};
