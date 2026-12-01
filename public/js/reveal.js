/** Fades sections in as they scroll into view. */
import { CONFIG, SELECTORS } from './config.js';
import { $$, prefersReducedMotion } from './utils.js';


export const ScrollReveal = {
  observer: null,
  init() {
    if (!CONFIG.features.revealAnimations) return;
    const elements = $$(SELECTORS.revealElements);
    if (!elements.length) return;
    if (!('IntersectionObserver' in window) || prefersReducedMotion) {
      elements.forEach((el) => el.classList.add('visible'));
      return;
    }
    this.observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('visible');
            this.observer.unobserve(entry.target);
          }
        });
      },
      { threshold: CONFIG.animations.revealThreshold, rootMargin: '0px 0px -50px 0px' }
    );
    elements.forEach((el) => this.observer.observe(el));
  },
};
