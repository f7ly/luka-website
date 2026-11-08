/* Shared header navigation and visitor preference behavior. */
export function createNavigationPreferences({ $, $$, createElement, debounce, prefersReducedMotion, SELECTORS }) {
  
  const HeaderNavigationMotion = {
    nav: null, indicator: null, links: [], activeLink: null, frame: 0,
    init() {
      this.nav = $('.cesium-nav');
      if (!this.nav) return;
      this.links = $$('a.cesium-icon-link[href^="#"]', this.nav);
      if (!this.links.length) return;
      this.indicator = createElement('span', 'cesium-active-indicator');
      this.indicator.setAttribute('aria-hidden', 'true');
      this.nav.insertBefore(this.indicator, this.nav.firstChild);
      this.links.forEach(link => link.addEventListener('click', () => this.setActive(link)));
      window.addEventListener('scroll', () => {
        if (this.frame) return;
        this.frame = requestAnimationFrame(() => { this.frame = 0; this.syncFromScroll(); });
      }, { passive: true });
      window.addEventListener('resize', debounce(() => this.positionIndicator(), 120));
      const hashLink = this.links.find(link => link.getAttribute('href') === window.location.hash);
      this.setActive(hashLink || this.links.find(link => link.classList.contains('cesium-home')) || this.links[0], true);
      requestAnimationFrame(() => this.nav?.classList.add('is-ready'));
      this.syncFromScroll();
    },
    setActive(link, immediate = false) {
      if (!link || !this.indicator) return;
      this.activeLink = link;
      this.links.forEach(item => {
        const active = item === link;
        item.classList.toggle('active', active);
        if (active) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
      });
      this.positionIndicator(immediate);
    },
    refresh() {
      const allLinks = $$('a.cesium-icon-link[href^="#"]', this.nav);
      allLinks.forEach(link => {
        const id = decodeURIComponent(link.getAttribute('href').slice(1));
        link.hidden = !document.getElementById(id);
      });
      this.links = allLinks.filter(link => !link.hidden);
      if (!this.links.length) return;
      const next = this.activeLink && this.links.includes(this.activeLink)
        ? this.activeLink
        : (this.links.find(link => link.getAttribute('href') === '#home') || this.links[0]);
      this.setActive(next, true);
      this.syncFromScroll();
    },
    positionIndicator(immediate = false) {
      if (!this.nav || !this.indicator || !this.activeLink) return;
      const navRect = this.nav.getBoundingClientRect();
      const rect = this.activeLink.getBoundingClientRect();
      const x = rect.left - navRect.left + this.nav.scrollLeft;
      const y = rect.top - navRect.top;
      if (immediate) this.indicator.style.transition = 'none';
      this.indicator.style.width = rect.width + 'px';
      this.indicator.style.height = rect.height + 'px';
      this.indicator.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
      if (immediate) requestAnimationFrame(() => this.indicator?.style.removeProperty('transition'));
    },
    syncFromScroll() {
      if (!this.links.length) return;
      const marker = Math.min(window.innerHeight * 0.38, 300);
      let current = this.links[0];
      this.links.forEach(link => {
        const id = decodeURIComponent(link.getAttribute('href').slice(1));
        const section = document.getElementById(id);
        if (section && section.getBoundingClientRect().top <= marker) current = link;
      });
      this.setActive(current);
    },
    goHome() {
      const home = this.links.find(link => link.getAttribute('href') === '#home');
      const section = document.getElementById('home');
      if (home) this.setActive(home);
      if (section) section.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const Preferences = {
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
      this.setLanguage(newLang, { animate: true, goHome: true });
    },

    setLanguage(lang, options = {}) {
      lang = lang === 'ar' ? 'ar' : 'en';
      if (options.animate && !prefersReducedMotion) document.body.classList.add('is-language-switching');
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

      document.title = lang === 'ar' ? 'لوكا — ادخل عالمي' : 'LuKa — Enter My World';
      const description = $('meta[name="description"]');
      if (description) description.content = lang === 'ar'
        ? 'لوكا — فنان مستقل. الموسيقى الرسمية والأعمال المرئية وعالم لوكا.'
        : 'LuKa — Independent Artist. Official music, visuals, and universe.';

      if (options.goHome) HeaderNavigationMotion.goHome();
      if (options.animate && !prefersReducedMotion) {
        window.setTimeout(() => document.body.classList.remove('is-language-switching'), 520);
      }
    },

    bindEvents() {
      $(SELECTORS.themeToggle)?.addEventListener('click', () => this.toggleTheme());
      $(SELECTORS.langToggle)?.addEventListener('click', () => this.toggleLanguage());
    }
  };

  return { HeaderNavigationMotion, Preferences };
}
