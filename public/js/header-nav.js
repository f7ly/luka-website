/** Moves the highlight in the top bar to the section on screen. */
import { $, $$, createElement, debounce, prefersReducedMotion } from './utils.js';

export const HeaderNavigationMotion = {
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
    this.header = this.nav.closest('.header');
    this.lastY = window.scrollY;
    window.addEventListener('scroll', () => {
      if (this.frame) return;
      this.frame = requestAnimationFrame(() => { this.frame = 0; this.syncFromScroll(); this.tuck(); });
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
  /** Hide the bar while reading down the page; bring it back on any scroll up. */
  tuck() {
    if (!this.header) return;
    const y = window.scrollY;
    const delta = y - this.lastY;
    if (Math.abs(delta) < 6) return;
    this.header.classList.toggle('is-tucked', delta > 0 && y > window.innerHeight * 0.5);
    this.lastY = y;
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
