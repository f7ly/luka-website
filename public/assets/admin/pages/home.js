/** Home: what needs attention today, then visits, health and recent work. */
import { api } from '../core/api.js';
import { html, render } from '../core/dom.js';
import { date, num, riyadhHour } from '../core/format.js';
import { t } from '../core/i18n.js';
import { fromSettings } from '../core/maintenance.js';
import { reportTickets } from '../core/notifications.js';
import { isWaiting } from '../core/tickets.js';
import { openItemForm, saveItem } from './work.js';
import { badge, barChart, button, empty, kpi, kpis, notice, pageHeading, panel, thumb } from '../core/ui.js';

const SOURCES = {
  content: '/api/admin/content',
  analytics: '/api/admin/analytics?range=30',
  plays: '/api/admin/metrics?range=30&metric=plays',
  tickets: '/api/admin/tickets',
  health: '/api/admin/diagnostics',
  promo: '/api/admin/campaigns',
  settings: '/api/admin/settings',
};

/** Loads every source; one failing source never blanks the page. */
async function loadSources() {
  const entries = Object.entries(SOURCES);
  const results = await Promise.allSettled(entries.map(([, path]) => api(path)));
  const data = {};
  let failed = 0;
  results.forEach((result, i) => {
    if (result.status === 'fulfilled') data[entries[i][0]] = result.value;
    else { data[entries[i][0]] = {}; failed += 1; }
  });
  return { data, failed };
}

const todayTile = (target, value, title, line, tone) => html`
  <a class="today-item ${tone}" href="#/${target}">
    <strong>${value}</strong>
    <span><b>${title}</b><small>${line}</small></span>
  </a>`;

function healthSummary(report) {
  if (!report?.checks) return empty(t('Health check unavailable'));
  const broken = Object.keys(report.checks).filter((key) => !report.checks[key]);
  if (!broken.length) {
    return html`<div class="list-row"><div class="grow"><b>${t('Everything is working')}</b>
      <small>${t('{n} checks passed', { n: Object.keys(report.checks).length })}</small></div>${badge('ready')}</div>`;
  }
  return broken.slice(0, 6).map((key) => html`
    <div class="list-row"><div class="grow"><b>${key.replaceAll('_', ' ')}</b><small>${t('This check failed')}</small></div>${badge('error')}</div>`);
}

async function load(view) {
  const { data, failed } = await loadSources();
  const items = data.content.content || [];
  const tickets = data.tickets.tickets || [];
  const campaigns = data.promo.campaigns || [];
  const visits = data.analytics;
  const plays = (data.plays.metrics || []).reduce((sum, row) => sum + Number(row.value || 0), 0);
  const published = items.filter((item) => Number(item.published) === 1).length;
  const drafts = items.length - published;
  const waiting = tickets.filter(isWaiting).length;
  const maintenance = fromSettings(data.settings.settings);
  if (data.tickets.tickets) reportTickets(tickets);

  const hour = riyadhHour();
  const greeting = t(hour >= 4 && hour < 12 ? 'Good morning, {name}' : 'Good evening, {name}', {
    name: data.settings.settings?.artist_name || 'LuKa',
  });

  render(view, html`
    ${pageHeading(greeting, {
      actions: [button(t('Refresh'), { action: 'reload' }), button(t('Add release'), { action: 'add', kind: 'primary' })],
    })}
    ${failed ? notice(t('{n} sources could not load. The rest of the page is up to date.', { n: failed })) : ''}

    <div class="today-strip">
      ${todayTile('tickets', num(waiting), t('Messages waiting'),
        waiting ? t('Visitors are waiting for your reply') : t('Every message has a reply'), waiting ? 'is-alert' : '')}
      ${todayTile('work', num(drafts), t('Drafts'),
        drafts ? t('Saved but not on the website yet') : t('Everything in the catalog is published'), drafts ? 'is-warn' : '')}
      ${todayTile('website', maintenance ? '●' : '✓', maintenance ? t('Maintenance on') : t('Website is live'),
        maintenance ? t('Visitors see the maintenance screen') : t('Visitors see the full website'), maintenance ? 'is-warn' : '')}
    </div>

    ${kpis([
      kpi(t('Visits in the last 30 days'), num(visits.periodVisits), t('{n} the 30 days before', { n: num(visits.previousPeriodVisits) })),
      kpi(t('All-time visits'), num(visits.totalVisits)),
      kpi(t('On the website'), num(published), t('{n} items in the catalog', { n: num(items.length) })),
      kpi(t('Imported plays'), num(plays)),
    ])}

    <div class="grid two">
      ${panel(t('Website visits'), barChart(visits.daily || []))}
      ${panel(t('Server'), healthSummary(data.health), { aside: button(t('Details'), { go: 'server', kind: 'small' }) })}
      ${panel(t('Latest in the catalog'),
        items.length
          ? items.slice(0, 5).map((item) => html`
              <div class="list-row">${thumb(item.artwork_url)}
                <div class="grow"><b>${item.title}</b><small>${item.kind === 'visual' ? t('Visual') : t('Release')} · ${date(item.created_at)}</small></div>
                ${badge(Number(item.published) ? 'published' : 'draft')}
              </div>`)
          : empty(t('The catalog is empty')),
        { aside: button(t('My work'), { go: 'work', kind: 'small' }) })}
      ${panel(t('Promo'),
        campaigns.length
          ? campaigns.slice(0, 5).map((campaign) => html`
              <div class="list-row"><div class="grow"><b>${campaign.title}</b>
                <small>${campaign.start_date ? date(campaign.start_date) : t('No start date')}</small></div>${badge(campaign.status)}</div>`)
          : empty(t('No campaigns yet')),
        { aside: button(t('Promo'), { go: 'promo', kind: 'small' }) })}
    </div>`);
}

export default {
  id: 'home',
  title: 'Home',
  group: 'home',
  access: 'workspace',
  icon: '<path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z"/>',
  load,
  actions: {
    add: () => openItemForm({ kind: 'release' }),
  },
  forms: {
    itemForm: saveItem,
  },
};
