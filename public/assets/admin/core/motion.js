/**
 * Motion: page entrance, counting numbers, the light that follows the pointer,
 * and the tilt on the sign-in card. Everything stops when the device asks for
 * reduced motion.
 */
import { $, $$ } from './dom.js';

export const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = window.matchMedia('(pointer: fine)').matches;

const LIT_SURFACES = '.panel, .today-item, .ticket-card, .kpi, .empty-state, .login-card';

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
  $$('.kpi strong, .ticket-stat b, .today-item strong', root).forEach((el) => {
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

function markLit(root) {
  $$(LIT_SURFACES, root).forEach((el) => el.classList.add('lit'));
}

function followPointer() {
  let frame = 0;
  let last = null;
  document.addEventListener('pointermove', (event) => {
    last = event;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const surface = last.target.closest?.('.lit');
      if (surface) {
        const box = surface.getBoundingClientRect();
        surface.style.setProperty('--mx', `${last.clientX - box.left}px`);
        surface.style.setProperty('--my', `${last.clientY - box.top}px`);
      }
      tiltSignIn(last);
    });
  }, { passive: true });
}

function tiltSignIn(event) {
  const screen = $('#loginScreen');
  if (!screen || screen.hidden || reduceMotion) return;
  const x = event.clientX / window.innerWidth - 0.5;
  const y = event.clientY / window.innerHeight - 0.5;
  const card = $('#loginForm');
  card.style.setProperty('--ry', `${x * 6}deg`);
  card.style.setProperty('--rx', `${-y * 6}deg`);
  const disc = $('.login-disc');
  disc.style.setProperty('--px', `${-x * 30}px`);
  disc.style.setProperty('--py', `${-y * 30}px`);
}

/** Restarts a one-off CSS animation class (e.g. the sign-in shake). */
export function replay(el, className) {
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}

export function startMotion() {
  markLit(document.body);
  new MutationObserver(() => markLit(document.body)).observe(document.body, { childList: true, subtree: true });
  if (finePointer) followPointer();
}
