/** Thin progress line while scrolling. */
import { CONFIG } from './config.js';
import { createElement, throttle } from './utils.js';


export const ScrollProgress = {
  bar: null,
  init() {
    if (!CONFIG.features.scrollProgress) return;
    this.bar = createElement('div', 'scroll-progress');
    this.bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(this.bar);
    window.addEventListener('scroll', throttle(() => this.update(), 16), { passive: true });
    window.addEventListener('resize', throttle(() => this.update(), 100));
    this.update();
  },
  update() {
    if (!this.bar) return;
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const progress = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
    this.bar.style.width = `${Math.min(100, progress)}%`;
  },
};
