/** Quick jump between pages: Ctrl/⌘ + K, type, Enter. */
import { $, $$, html, render } from './dom.js';
import { t } from './i18n.js';
import { allowedPages, go } from './router.js';

export function openPalette() {
  render('#commandRoot', html`
    <div class="command-palette" data-close-palette>
      <div class="command-box" role="dialog" aria-label="${t('Go to…')}">
        <input id="commandSearch" placeholder="${t('Go to…')}" autocomplete="off">
        <div class="command-results">
          ${allowedPages().map((page) => html`
            <button type="button" data-jump="${page.id}" data-search="${`${t(page.title)} ${page.title}`.toLowerCase()}">${t(page.title)}</button>`)}
        </div>
      </div>
    </div>`);
  const search = $('#commandSearch');
  search.focus();
  search.addEventListener('input', () => {
    const query = search.value.trim().toLowerCase();
    $$('#commandRoot [data-jump]').forEach((item) => { item.hidden = Boolean(query) && !item.dataset.search.includes(query); });
  });
  search.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    const first = $$('#commandRoot [data-jump]').find((item) => !item.hidden);
    if (first) jump(first.dataset.jump);
  });
}

export const closePalette = () => render('#commandRoot', '');

function jump(id) {
  closePalette();
  go(id);
}

/** Handles clicks inside the palette; returns true when it handled one. */
export function handlePaletteClick(event) {
  const item = event.target.closest('[data-jump]');
  if (item) { jump(item.dataset.jump); return true; }
  if (event.target.matches('[data-close-palette]')) { closePalette(); return true; }
  return false;
}
