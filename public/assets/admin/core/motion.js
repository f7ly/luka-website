import { $$ } from './dom.js';
/** Motion: page entrance and counting numbers. Everything stops when the device asks for reduced motion. */

export const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Replays the entrance animation on a freshly rendered page. */
export function playEntrance(view) {
  view.classList.remove('page-enter');
  void view.offsetWidth;
  view.classList.add('page-enter');
  countUp(view);
}

/** Whole numbers in summary tiles count up from zero. */
export function countUp(root) {
  if (reduceMotion) return;
  $$('.kpi strong, .ticket-stat b', root).forEach((el) => {
    const text = el.textContent.trim();
    if (!/^[\d,]+$/.test(text) || el.dataset.counted) return;
    const target = Number(text.replace(/,/g, ''));
    if (!target) return;
    el.dataset.counted = 'true';
    const start = performance.now();
    const step = (now) => {
      const progress = Math.min(1, (now - start) / 900);
      el.textContent = Math.round(target * (1 - (1 - progress) ** 4)).toLocaleString('en-US');
      if (progress < 1) requestAnimationFrame(step);
    };
    el.textContent = '0';
    requestAnimationFrame(step);
  });
}

/** Restarts a one-off CSS animation class (e.g. the sign-in shake). */
export function replay(el, className) {
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}
