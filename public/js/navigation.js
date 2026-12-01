/** Top bar behaviour. */
import { SELECTORS } from './config.js';
import { $, $$, debounce } from './utils.js';


export const Navigation = {
  menuBtn: null,
  nav: null,
  isOpen: false,
  init() {
    this.menuBtn = $(SELECTORS.menuBtn);
    this.nav = $(SELECTORS.nav);
    if (!this.menuBtn || !this.nav) return;
    this.bindEvents();
  },
  bindEvents() {
    this.menuBtn.addEventListener('click', () => this.toggle());
    $$('a', this.nav).forEach((link) => {
      link.addEventListener('click', () => this.close());
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) this.close();
    });
    window.addEventListener('resize', debounce(() => {
      if (window.innerWidth > 768 && this.isOpen) this.close();
    }, 150));
  },
  toggle() { this.isOpen ? this.close() : this.open(); },
  open() {
    this.isOpen = true;
    this.nav.classList.add('active');
    this.menuBtn.classList.add('active');
    this.menuBtn.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
  },
  close() {
    this.isOpen = false;
    this.nav.classList.remove('active');
    this.menuBtn.classList.remove('active');
    this.menuBtn.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
  },
};
