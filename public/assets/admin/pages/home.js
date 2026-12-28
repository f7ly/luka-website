/** Home: the month in four numbers, the visits, what's waiting for an answer, and the newest songs. */
import { api } from '../core/api.js';
import { html, raw, render } from '../core/dom.js';
import { date, num } from '../core/format.js';
import { t } from '../core/i18n.js';
import { reportTickets, requestsCount } from '../core/notifications.js';
import { can } from '../core/session.js';
import { isWaiting } from '../core/tickets.js';
import { openItemForm, saveItem } from './work.js';
import { badge, button, empty, kpi, kpis, lineChart, notice, pageHeading, panel, table, thumb } from '../core/ui.js';

const SOURCES = { content: '/api/admin/content', analytics: '/api/admin/analytics?range=30', app: '/api/admin/app/overview', tickets: '/api/admin/tickets', health: '/api/admin/diagnostics' };
const ICONS = {
  tickets: '<path d="M4 5h16v11H9l-5 4z"/>', verify: '<path d="M12 3l7.500 3v5.500c0 4.700-3.200 8-7.500 9.500-4.300-1.500-7.500-4.800-7.500-9.500V6z"/><path d="m8.700 12 2.300 2.300 4.300-4.600"/>',
  app: '<path d="M12 4 2.800 20h18.400z"/><path d="M12 10v4.500M12 17.200v.1"/>', work: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>', server: '<path d="M3 12h4l2-6 4 12 2-6h6"/>',
};

/** Loads every source; one failing source never blanks the page. */
async function loadSources() {
  const entries = Object.entries(SOURCES);
  const results = await Promise.allSettled(entries.map(([, path]) => api(path)));
  return { data: Object.fromEntries(entries.map(([key], i) => [key, results[i].value || {}])), failed: results.filter((r) => r.status === 'rejected').length };
}
const change = (now, was) => { if (!was || !now) return ''; const by = Math.round(((now - was) / was) * 100); return by ? html`<b class="${by > 0 ? 'up' : 'down'}" dir="ltr">${by > 0 ? '+' : ''}${by}%</b>` : ''; };
const state = (s) => (s === 'file' ? html`<span class="badge warn">${t('Waiting for its file')}</span>` : badge(s));

async function load(view) {
  const { data, failed } = await loadSources();
  const { app } = data; const visits = data.analytics; const items = data.content.content || []; const tickets = data.tickets.tickets || [];
  if (data.tickets.tickets) reportTickets(tickets);
  const drafts = items.filter((item) => Number(item.published) !== 1).length;
  const broken = Object.values(data.health.checks || {}).filter((ok) => !ok).length;
  const missing = Number(app.failed || 0) + Number(app.waiting || 0);
  const needs = [
    ['tickets', tickets.filter(isWaiting).length, 'Messages waiting for your reply', 'Open'], ['verify', can('owner') ? requestsCount() : 0, 'Verification requests', 'Review'],
    ['app', missing, 'Songs without their file', 'Open'], ['work', drafts, 'Drafts', 'Open'], ['server', broken, 'System checks failing', 'Open'],
  ].filter(([, n]) => n);

  render(view, html`
    ${pageHeading(t('Home'), { actions: button(t('Add release'), { action: 'add', kind: 'primary' }) })}
    ${failed ? notice(t('{n} sources could not load.', { n: failed }), { error: true }) : ''}
    ${kpis([
      kpi(t('Visits in 30 days'), num(visits.periodVisits), change(visits.periodVisits, visits.previousPeriodVisits)),
      kpi(t('Listens in 30 days'), num(app.listens), change(app.listens, app.before)),
      kpi(t('Songs in the app'), num(app.songs)),
      kpi(t('Users'), num(app.people)),
    ])}
    ${panel(t('Visits'), lineChart(visits.daily || []))}
    ${needs.length ? panel(t('Needs you'), html`<div class="needs">${needs.map(([to, n, title, act]) => html`
      <a class="list-row" href="#/${to}"><svg viewBox="0 0 24 24" aria-hidden="true">${raw(ICONS[to])}</svg><b class="grow">${t(title)}</b><b class="nav-count">${num(n)}</b><span class="btn small">${t(act)}</span></a>`)}</div>`) : ''}
    ${panel(t('Latest songs'), (app.latest || []).length ? table([t('Song'), t('Status'), t('Listens'), t('Added')], app.latest.map((s) => html`
      <tr><td><div class="title-cell">${thumb(s.art)}<div class="grow"><b class="table-title">${s.title}</b><small>${s.artist}</small></div></div></td><td>${state(s.state)}</td><td class="far"><b>${num(s.heard)}</b></td><td class="far muted">${date(s.at)}</td></tr>`)) : empty(t('No songs yet')), { aside: button(t('Show all'), { go: 'app', kind: 'small' }), className: 'songs' })}`);
}

export default {
  id: 'home',
  title: 'Home',
  group: 'home',
  access: 'workspace',
  icon: '<path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z"/>',
  load,
  actions: { add: () => openItemForm({ kind: 'release' }) },
  forms: { itemForm: saveItem },
};
