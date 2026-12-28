/** The side menu: pages the person may open, the waiting-tickets badge and the sliding highlight. */
import { $, html, raw, render } from './dom.js';
import { num } from './format.js';
import { t } from './i18n.js';
import { requestsCount, waitingCount } from './notifications.js';
import { allowedPages, currentPage } from './router.js';
import { role } from './session.js';
import { statusLabel } from './ui.js';

export function renderNav() {
  const pages = allowedPages();
  const groups = [...new Set(pages.map((page) => page.group))];
  const active = currentPage()?.id;
  const waiting = waitingCount();

  render('#navigation', html`
    <span class="nav-pill" aria-hidden="true"></span>
    ${groups.map((group) => html`
      <div class="nav-group">
        ${pages.filter((page) => page.group === group).map((page) => html`
          <a class="nav-item ${page.id === active ? 'active' : ''}" href="#/${page.id}" ${page.id === active ? raw('aria-current="page"') : ''}>
            <span class="nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true">${raw(page.icon)}</svg></span>
            <span class="nav-text">${t(page.title)}</span>
            ${page.id === 'tickets' && waiting
              ? html`<span class="nav-count" aria-label="${t('{n} waiting for reply', { n: waiting })}">${num(waiting)}</span>`
              : ''}
            ${page.id === 'verify' && requestsCount()
              ? html`<span class="nav-count" aria-label="${t('{n} new requests', { n: requestsCount() })}">${num(requestsCount())}</span>`
              : ''}
          </a>`)}
      </div>`)}`);

  $('#userRole').textContent = statusLabel(role());
  requestAnimationFrame(positionPill);
}

/** Slides the glass highlight to the active item. */
export function positionPill() {
  const pill = $('#navigation .nav-pill');
  const active = $('#navigation .nav-item.active');
  if (!pill) return;
  pill.style.opacity = active ? '1' : '0';
  if (active) {
    const offset = active.getBoundingClientRect().top - $('#navigation').getBoundingClientRect().top;
    pill.style.setProperty('--pill-y', `${offset}px`);
  }
}

export function setTopTitle(page) {
  render('#topTitle', html`<b>${t(page.title)}</b>`);
}
