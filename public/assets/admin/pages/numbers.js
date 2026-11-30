/**
 * Numbers: website visits, plus reports imported from Spotify, Apple Music,
 * YouTube or Shazam. Platform numbers only exist after a report is imported.
 */
import { api } from '../core/api.js';
import { $, fileOf, html, render } from '../core/dom.js';
import { num } from '../core/format.js';
import { t } from '../core/i18n.js';
import { go, reload } from '../core/router.js';
import {
  barChart, button, cancelButton, closeModal, empty, fileInput, formActions, kpi, kpis, notice, openModal,
  pageHeading, panel, select, table, toast,
} from '../core/ui.js';

const RANGES = [[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days'], [365, 'Last 12 months']];
const MEASURES = { plays: 'Plays', listeners: 'Listeners', shazam_count: 'Shazams', radio_spins: 'Radio plays', song_purchases: 'Song purchases', album_purchases: 'Album purchases', video_views: 'Video views' };
const SOURCES = { spotify: 'Spotify', apple_music: 'Apple Music', youtube: 'YouTube', shazam: 'Shazam', manual: 'Manual' };
const COUNTRIES = { SA: 'Saudi Arabia', AE: 'United Arab Emirates', KW: 'Kuwait', QA: 'Qatar', BH: 'Bahrain', OM: 'Oman', EG: 'Egypt', JO: 'Jordan', US: 'United States', GB: 'United Kingdom' };
const TEMPLATE_CSV = 'metric_date,metric,value,track_title,country_code,city\n2026-11-01,plays,1200,Example Track,SA,Jeddah\n';

/** Minimal CSV reader that handles quoted cells and both line endings. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '"' && quoted && text[i + 1] === '"') { cell += '"'; i += 1; }
    else if (c === '"') quoted = !quoted;
    else if (c === ',' && !quoted) { row.push(cell); cell = ''; }
    else if ((c === '\n' || c === '\r') && !quoted) {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  const head = (rows.shift() || []).map((name) => name.trim().toLowerCase());
  return rows.map((values) => Object.fromEntries(head.map((name, i) => [name, (values[i] || '').trim()])));
}

function change(now, before) {
  if (!before) return now ? t('New this period') : '';
  const percent = Math.round(((now - before) / before) * 100);
  return `${percent >= 0 ? '+' : ''}${percent}% ${t('vs previous period')}`;
}

function countries(places) {
  if (!places.length) return empty(t('No country data yet'));
  const max = Math.max(1, ...places.map((place) => place.visits));
  return places.slice(0, 8).map((place) => html`
    <div class="list-row">
      <div class="grow"><b>${t(COUNTRIES[place.country_code] || place.country_code)}</b>
        <div class="progress"><i style="width:${Math.round((place.visits / max) * 100)}%"></i></div></div>
      <strong>${num(place.visits)}</strong>
    </div>`);
}

async function load(view, params) {
  const range = RANGES.some(([days]) => String(days) === params.range) ? Number(params.range) : 30;
  const [visits, report] = await Promise.all([api(`/api/admin/analytics?range=${range}`), api(`/api/admin/metrics?range=${range}`)]);
  const metrics = report.metrics || [];
  const totals = {};
  metrics.forEach((row) => { totals[row.metric] = (totals[row.metric] || 0) + Number(row.value || 0); });

  render(view, html`
    ${pageHeading(t('Numbers'), {
      intro: t('Platform numbers appear after you import their reports.'),
      actions: [button(t('Download CSV template'), { action: 'template' }), button(t('Import a report'), { action: 'import', kind: 'primary' })],
    })}
    <div class="toolbar">
      <select class="control" id="rangeSelect" aria-label="${t('Period')}">
        ${RANGES.map(([days, label]) => html`<option value="${days}" ${days === range ? 'selected' : ''}>${t(label)}</option>`)}
      </select>
    </div>
    ${kpis([
      kpi(t('Visits in this period'), num(visits.periodVisits), change(Number(visits.periodVisits || 0), Number(visits.previousPeriodVisits || 0))),
      kpi(t('Visits today'), num(visits.todayVisits)),
      kpi(t('All-time visits'), num(visits.totalVisits)),
      kpi(t('Imported plays'), num(totals.plays || 0)),
    ])}
    <div class="grid two">
      ${panel(t('Visits per day'), barChart(visits.daily || [], { limit: 60 }))}
      ${panel(t('Where visitors are'), countries(visits.places || []))}
    </div>
    ${panel(t('Imported reports'), metrics.length
      ? table([t('Date'), t('Source'), t('Measure'), t('Value'), t('Song / place')], metrics.slice(-40).reverse().map((row) => html`
          <tr><td>${row.metric_date}</td><td>${t(SOURCES[row.source] || row.source)}</td><td>${t(MEASURES[row.metric] || row.metric)}</td>
            <td>${num(row.value)}</td><td>${[row.track_title, row.country_code, row.city].filter(Boolean).join(' · ')}</td></tr>`))
      : empty(t('No reports imported yet'), t('Export a CSV from Spotify for Artists, Apple Music for Artists or YouTube Studio, then import it here.')))}`);

  $('#rangeSelect', view).addEventListener('change', (event) => go('numbers', { range: event.target.value }));
}

function openImport() {
  openModal(t('Import a report'), html`
    <form id="importForm">
      <div class="form-grid">
        ${select(t('Where the report comes from'), 'source', 'spotify', [
          ['spotify', 'Spotify for Artists'], ['apple_music', 'Apple Music for Artists'], ['youtube', 'YouTube Studio'], ['shazam', 'Shazam'], ['manual', t('Manual report')],
        ], { wide: true })}
        ${fileInput(t('CSV file'), 'file', '.csv,text/csv', { required: true })}
      </div>
      ${notice(t('Required columns: metric_date, metric, value. Optional: track_title, country_code, city. Measures: plays, listeners, shazam_count, radio_spins, song_purchases, album_purchases, video_views.'))}
      ${formActions(cancelButton(), button(t('Import'), { type: 'submit', kind: 'primary' }))}
    </form>`);
}

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([TEMPLATE_CSV], { type: 'text/csv' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: 'luka-artist-metrics-template.csv' });
  link.click();
  URL.revokeObjectURL(url);
}

export default {
  id: 'numbers',
  title: 'Numbers',
  group: 'growth',
  access: 'workspace',
  icon: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  load,
  actions: { import: openImport, template: downloadTemplate },
  forms: {
    importForm: async (form) => {
      const file = fileOf(form, 'file');
      if (!file) throw new Error(t('Choose a CSV file.'));
      const rows = parseCsv(await file.text());
      const result = await api('/api/admin/metrics/import', { method: 'POST', body: { source: form.elements.source.value, rows } });
      closeModal();
      toast(t('Imported {n} rows', { n: num(result.imported) }));
      reload();
    },
  },
};
