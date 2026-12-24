// The browser on something wider than a phone (tablet, laptop, desktop): the app keeps a column of its own beside a
// side menu, and every screen measures that column instead of the whole window, so nothing stretches or lands off it.
import { useSyncExternalStore } from 'react';
import { Dimensions, Platform } from 'react-native';

export type Fit = { /** The side menu's width; 0: none, the bottom bar as on a phone. */ rail: number; column: number; /** From the window's left to the column, with the menu on the left. */ left: number };
const MOST = 720;
const fitOf = (w: number, h: number): Fit => {
  if (w < 760 || h < 520) return { rail: 0, column: w, left: 0 };
  const rail = w >= 1180 ? 244 : 78; const column = Math.min(w - rail, MOST);
  return { rail, column, left: Math.floor((w - rail - column) / 2) + rail };
};
let fit: Fit = { rail: 0, column: 0, left: 0 };
const heard = new Set<() => void>();
export const useFit = () => useSyncExternalStore((f) => { heard.add(f); return () => { heard.delete(f); }; }, () => fit, () => fit);

if (Platform.OS === 'web' && typeof window !== 'undefined') {
  const D = Dimensions as any;
  const get = D.get.bind(D), add = D.addEventListener.bind(D), drop = D.removeEventListener.bind(D);
  let given: any = null;
  // A phone showing the page shrunk (Safari's page zoom at 50%, or asking for the desktop site): the page is laid out far
  // wider than the phone, and everything comes out tiny. It's brought back to the phone's own width, with the page's scale
  // where the browser takes it, else by enlarging the page itself.
  const root = document.documentElement; let grown = 1;
  const phone = () => { const a = Math.min(screen.width, screen.height), b = Math.max(screen.width, screen.height); return a < 500 && navigator.maxTouchPoints > 0 ? (root.clientWidth > root.clientHeight ? b : a) : 0; };
  const unshrink = () => {
    const wide = phone(); if (!wide || root.clientWidth / wide < 1.3) return;
    const by = Math.round((root.clientWidth / wide) * 100) / 100;
    document.querySelector('meta[name="viewport"]')?.setAttribute('content', `width=${wide}, initial-scale=${by}, minimum-scale=${by}, viewport-fit=cover`);
    setTimeout(() => {
      const still = root.clientWidth / wide;
      if (still >= 1.3) { grown = still; const body = document.body.style as any; body.zoom = String(grown); body.height = `calc(100dvh / ${grown})`; const app = document.getElementById('root'); if (app) app.style.height = '100%'; }
      window.visualViewport?.dispatchEvent(new Event('resize'));
    }, 60);
  };
  unshrink();
  // What the page really has, in its own measure: the browser's zoom never comes into it, and the keyboard still counts.
  let size = '';
  const measure = () => {
    const seen = window.visualViewport; const across = root.clientWidth;
    const w = Math.floor(across / grown + 0.02), h = Math.round((seen ? (seen.height * across) / seen.width : root.clientHeight) / grown);
    if (size === w + 'x' + h) return given;
    size = w + 'x' + h;
    const now = { ...get('window'), width: w, height: h };
    const next = fitOf(now.width, now.height);
    if (next.rail !== fit.rail || next.column !== fit.column || next.left !== fit.left) { fit = next; queueMicrotask(() => heard.forEach((f) => f())); }
    given = { ...now, width: next.column };
    return given;
  };
  D.get = (what: string) => (what === 'window' ? measure() : get(what));
  const wrapped = new Map<any, any>();
  D.addEventListener = (type: string, f: any) => { const g = (all: any) => f({ ...all, window: measure() }); wrapped.set(f, g); add(type, g); return { remove: () => D.removeEventListener(type, f) }; };
  D.removeEventListener = (type: string, f: any) => { drop(type, wrapped.get(f) || f); wrapped.delete(f); };
  add('change', measure);
  measure();

  // A row that scrolls sideways can be dragged with the mouse, like a finger would.
  const across = (el: Element | null): HTMLElement | null => { for (let e = el as HTMLElement | null; e && e !== document.body; e = e.parentElement) if (e.scrollWidth > e.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return e; return null; };
  let held: { row: HTMLElement; x: number; from: number; moved: boolean } | null = null;
  window.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || e.button || /input|textarea/i.test((e.target as HTMLElement)?.tagName)) return; const row = across(e.target as Element); held = row ? { row, x: e.clientX, from: row.scrollLeft, moved: false } : null; }, true);
  window.addEventListener('pointermove', (e) => { if (!held) return; if (!(e.buttons & 1)) { held = null; return; } const by = e.clientX - held.x; if (Math.abs(by) > 6 && !held.moved) { held.moved = true; held.row.style.scrollSnapType = 'none'; } if (held.moved) held.row.scrollLeft = held.from - by; }, true);
  window.addEventListener('pointerup', () => { if (held?.moved) { held.row.style.scrollSnapType = ''; const stop = (c: Event) => { c.stopPropagation(); c.preventDefault(); }; window.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', stop, true), 60); } held = null; }, true);
  window.addEventListener('dragstart', (e) => { if ((e.target as HTMLElement)?.tagName === 'IMG') e.preventDefault(); }, true);
}
