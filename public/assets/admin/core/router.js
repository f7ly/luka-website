/**
 * Pages and addresses.
 *
 * Every page has its own address (`/admin#/tickets`), so refresh, back and
 * bookmarks work. Showing a page cancels the previous page's requests and
 * ignores any answer that arrives after the owner has moved on.
 */
import pages from '../pages/index.js';
import { startPageRequests } from './api.js';
import { $, html, render } from './dom.js';
import { t } from './i18n.js';
import { playEntrance } from './motion.js';
import { can } from './session.js';
import { button, notice } from './ui.js';

let current = null;
let sequence = 0;
const listeners = new Set();
let onUnauthorized = () => {};

export const currentPage = () => current;
export const onPageChange = (listener) => listeners.add(listener);
export const setUnauthorizedHandler = (handler) => { onUnauthorized = handler; };

/** Pages the signed-in person may open, in menu order. */
export const allowedPages = () => pages.filter((page) => can(page.access));

function readAddress() {
  const match = location.hash.match(/^#\/([\w-]+)(?:\?(.*))?$/);
  return { id: match?.[1] || '', params: Object.fromEntries(new URLSearchParams(match?.[2] || '')) };
}

export function go(id, params) {
  const query = params ? `?${new URLSearchParams(params)}` : '';
  const target = `#/${id}${query}`;
  if (location.hash === target) show();
  else location.hash = target;
}

export const reload = () => show();

export async function show() {
  const { id, params } = readAddress();
  const allowed = allowedPages();
  const page = allowed.find((candidate) => candidate.id === id) || allowed[0];
  if (!page) return;
  if (page.id !== id) history.replaceState(null, '', `#/${page.id}`);

  const run = ++sequence;
  startPageRequests();
  current = page;
  listeners.forEach((listener) => listener(page));

  const view = $('#page');
  view.dataset.page = page.id;
  render(view, html`<div class="loading">${t('Loading…')}</div>`);
  window.scrollTo({ top: 0 });

  try {
    await page.load(view, params);
    if (run === sequence) playEntrance(view);
  } catch (error) {
    if (run !== sequence || error.name === 'AbortError') return;
    render(view, html`${notice(error.message, { error: true })}${button(t('Try again'), { action: 'reload' })}`);
    if (error.status === 401) onUnauthorized();
  }
}

export function startRouter() {
  window.addEventListener('hashchange', show);
  return show();
}
