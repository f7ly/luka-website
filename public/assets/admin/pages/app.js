/**
 * The iPhone app: a live preview, what the home screen shows, the listeners
 * who signed up, and alerts sent to everyone who has the app.
 */
import { api } from '../core/api.js';
import { formValues, html, render } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { go, reload } from '../core/router.js';
import { can } from '../core/session.js';
import { button, confirmAction, empty, formActions, input, kpi, kpis, notice, pageHeading, panel, select, table, textarea, toast, toggle } from '../core/ui.js';
import { rowButton } from './shared/row-buttons.js';

const SRC = '/app-preview/';
const TABS = [['preview', 'Preview'], ['home', 'Home screen'], ['listeners', 'Listeners'], ['alerts', 'Alerts']];
const SECTIONS = [
  ['recent', 'Recently played', 'The songs each listener played last'],
  ['today', 'Made for today', 'A new mix of your songs every day'],
  ['frequency', 'Frequencies', 'Everything in Frequencies'],
  ['audio', 'Songs', 'Everything in Songs'],
  ['exclusives', 'Exclusives', 'Your videos'],
  ['artist', 'Your artist', 'A round picture that opens your artist page'],
];

let settings = {};
let config = {};

function readConfig() {
  try { config = JSON.parse(settings.app_config || '{}') || {}; } catch { config = {}; }
  const saved = Array.isArray(config.sections) ? config.sections.filter((s) => SECTIONS.some(([id]) => id === s?.id)) : [];
  const missing = SECTIONS.filter(([id]) => !saved.some((s) => s.id === id)).map(([id]) => ({ id, on: true }));
  config.sections = [...saved, ...missing];
}

async function saveConfig(next) {
  await api('/api/admin/settings', { method: 'PUT', body: { app_config: JSON.stringify(next) } });
}

const tabs = (current) => html`
  <div class="segmented segmented-tabs" role="tablist">
    ${TABS.map(([key, label]) => html`<button class="seg" type="button" role="tab" aria-selected="${key === current}" data-action="tab" data-id="${key}">${t(label)}</button>`)}
  </div>`;

function previewTab() {
  return html`
    <div class="phone-stage">
      <div class="phone"><iframe id="appPreview" src="${SRC}" title="${t('App')}" loading="lazy"></iframe></div>
    </div>`;
}

async function homeTab() {
  const { items = [] } = await api('/api/admin/studio-library?category=audio');
  const { items: freq = [] } = await api('/api/admin/studio-library?category=frequency');
  const songs = [...freq, ...items].filter((item) => Number(item.published));
  const byId = Object.fromEntries(SECTIONS.map((s) => [s[0], s]));
  return html`
    <form id="appHomeForm">
      <div class="grid two align-start">
        ${panel(t('Top of the home screen'), html`
          <div class="form-grid">
            ${select(t('Big card'), 'featured_id', String(config.featured_id || ''), [['', t('The newest song')], ...songs.map((song) => [String(song.id), song.title])], { wide: true })}
            ${input(t('Greeting in Arabic'), 'greeting_ar', config.greeting_ar || '', { placeholder: 'مساء الخير', wide: true })}
            ${input(t('Greeting in English'), 'greeting_en', config.greeting_en || '', { placeholder: 'Good evening', wide: true })}
            ${textarea(t('Note on the home screen'), 'notice', config.notice || '', { rows: 2, hint: t('Shows in a glass box under the greeting. Leave empty to hide it.') })}
          </div>`, { note: t('Empty greetings use “Good morning” or “Good evening” by the time of day.') })}
        ${panel(t('Sections'), html`
          <p class="muted list-note">${t('Turn sections on or off and move them up or down.')}</p>
          <ul class="media-list">
            ${config.sections.map((section, i) => html`
              <li class="media-row">
                <div class="media-info grow">${toggle('section_' + section.id, t(byId[section.id][1]), t(byId[section.id][2]), section.on)}</div>
                <div class="media-actions">
                  <button class="row-btn" type="button" data-action="move-up" data-id="${i}" aria-label="${t('Move up')}" ${i === 0 ? 'disabled' : ''}>↑</button>
                  <button class="row-btn" type="button" data-action="move-down" data-id="${i}" aria-label="${t('Move down')}" ${i === config.sections.length - 1 ? 'disabled' : ''}>↓</button>
                </div>
              </li>`)}
          </ul>`)}
      </div>
      ${formActions(button(t('Save'), { type: 'submit', kind: 'primary' }))}
    </form>`;
}

async function listenersTab() {
  let data;
  try { data = await api('/api/admin/app/listeners'); }
  catch (error) { return notice(error.message || t('The app tables are not set up yet. Run the app SQL file in Supabase.'), { error: true }); }
  const manager = can('managers');
  const rows = (data.listeners || []).map((person) => html`
    <tr>
      <td class="start"><b>${person.name}</b></td>
      <td dir="ltr" class="start">${person.email.endsWith('@apple.lukahere') ? t('Apple account') : person.email}</td>
      <td>${new Date(person.created_at).toLocaleDateString('ar-u-nu-latn')}</td>
      <td>${manager ? rowButton('remove', person.id, t('Delete'), 'danger') : ''}</td>
    </tr>`);
  return html`
    ${kpis([
      kpi(t('Listeners with an account'), String((data.listeners || []).length)),
      kpi(t('Phones with alerts on'), String(data.devices || 0)),
      kpi(t('Playlists made'), String(data.playlists || 0)),
      kpi(t('Likes'), String(Object.values(data.likes || {}).reduce((a, b) => a + b, 0))),
    ])}
    ${panel(t('Listeners'), rows.length ? table([t('Name'), t('Email'), t('Joined'), ''], rows) : empty(t('No one has signed up in the app yet.')))}`;
}

async function alertsTab() {
  const { items = [] } = await api('/api/admin/studio-library?category=audio');
  const { items: freq = [] } = await api('/api/admin/studio-library?category=frequency');
  const songs = [...freq, ...items].filter((item) => Number(item.published));
  if (!can('managers')) return notice(t('Only the owner or an admin can send alerts.'));
  return panel(t('Send an alert'), html`
    <form id="appAlertForm">
      <div class="form-grid">
        ${input(t('Title'), 'title', 'LuKa', { wide: true })}
        ${textarea(t('Message'), 'body', '', { rows: 3, placeholder: 'نزل تردد جديد، اسمعه الحين' })}
        ${select(t('Opens this song when tapped'), 'itemId', '', [['', t('Just open the app')], ...songs.map((song) => [String(song.id), song.title])], { wide: true })}
      </div>
      ${formActions(button(t('Send to everyone'), { type: 'submit', kind: 'primary' }))}
    </form>`, { note: t('New songs published in Player send an alert on their own.') });
}

let currentTab = 'preview';

async function load(view, params = {}) {
  currentTab = TABS.some(([key]) => key === params.tab) ? params.tab : 'preview';
  ({ settings = {} } = await api('/api/admin/settings'));
  readConfig();
  const body = currentTab === 'home' ? await homeTab()
    : currentTab === 'listeners' ? await listenersTab()
    : currentTab === 'alerts' ? await alertsTab()
    : previewTab();
  render(view, html`
    ${pageHeading(t('App'), {
      intro: t('Everything in the iPhone app comes from here and from Player.'),
      actions: currentTab === 'preview' ? [button(t('Reload'), { action: 'reload-app' }), button(t('Open full screen'), { action: 'open-app' })] : '',
    })}
    ${tabs(currentTab)}
    <div class="app-tab">${body}</div>`);
}

function move(from, to) {
  const form = document.getElementById('appHomeForm');
  if (form) config.sections.forEach((section) => { section.on = Boolean(form.elements['section_' + section.id]?.checked); });
  const list = config.sections;
  if (to < 0 || to >= list.length) return;
  [list[from], list[to]] = [list[to], list[from]];
  homeTab().then((body) => render(document.querySelector('.app-tab'), body));
}

export default {
  id: 'app',
  title: 'App',
  group: 'site',
  access: 'workspace',
  icon: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  load,
  actions: {
    tab: (key) => go('app', { tab: key }),
    'reload-app': () => { const frame = document.getElementById('appPreview'); if (frame) frame.src = SRC; },
    'open-app': () => window.open(SRC, '_blank', 'noopener'),
    'move-up': (i) => move(Number(i), Number(i) - 1),
    'move-down': (i) => move(Number(i), Number(i) + 1),
    remove: async (id) => {
      if (!(await confirmAction(t('Delete this listener with their likes and playlists?'), { danger: true }))) return;
      await api(`/api/admin/app/listeners/${id}`, { method: 'DELETE' });
      toast(t('Deleted'));
      reload();
    },
  },
  forms: {
    appHomeForm: async (form) => {
      const values = formValues(form);
      const next = {
        ...config,
        featured_id: Number(values.featured_id) || null,
        greeting_ar: String(values.greeting_ar || '').trim().slice(0, 60),
        greeting_en: String(values.greeting_en || '').trim().slice(0, 60),
        notice: String(values.notice || '').trim().slice(0, 200),
        sections: config.sections.map((section) => ({ id: section.id, on: Boolean(form.elements['section_' + section.id]?.checked) })),
      };
      await saveConfig(next);
      toast(t('Home screen saved'));
      reload();
    },
    appAlertForm: async (form) => {
      const values = formValues(form);
      if (!String(values.body || '').trim()) throw new Error(t('Write the message.'));
      if (!(await confirmAction(t('Send this alert to everyone who has the app?'), { label: t('Send') }))) return;
      const { sent } = await api('/api/admin/app/notify', { method: 'POST', body: values });
      toast(t('Sent to {n} phones', { n: sent }));
      form.reset();
    },
  },
};
