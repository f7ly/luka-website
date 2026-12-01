/** Smooth scrolling for links inside the page. */
import { SELECTORS } from './config.js';
import { $, $$, prefersReducedMotion } from './utils.js';

export const SmoothScroll = {
  init() {
    $$(SELECTORS.anchorLinks).forEach((anchor) => {
      anchor.addEventListener('click', (e) => this.handleClick(e, anchor));
    });
  },

  handleClick(e, anchor) {
    const href = anchor.getAttribute('href');
    if (!href || href === '#') return;
    const targetId = href.slice(1);
    const target = document.getElementById(targetId);
    if (!target) return;

    e.preventDefault();
    const header = $(SELECTORS.header);
    const headerHeight = header ? header.offsetHeight : 0;
    const targetPosition = target.getBoundingClientRect().top + window.scrollY - headerHeight - 20;

    window.scrollTo({
      top: targetPosition,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
    if (history.pushState) history.pushState(null, '', href);
  },
};
