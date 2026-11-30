/**
 * My accounts: every social and streaming address in one place. The website uses
 * them for the streaming buttons, the YouTube section and the profile card.
 */
import { api } from '../core/api.js';
import { formValues, html, render } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { openPreview } from '../core/preview.js';
import { reload } from '../core/router.js';
import { button, formActions, pageHeading, panel, textarea, toast } from '../core/ui.js';
import { readProfileConfig } from './shared/profile-config.js';

const PLATFORMS = [
  ['instagram', 'Instagram', 'IG'],
  ['x', 'X', 'X'],
  ['youtube', 'YouTube', 'YT'],
  ['spotify', 'Spotify', 'SP'],
  ['apple_music', 'Apple Music', 'AM'],
];

let settings = {};

const isHttps = (value) => { try { return new URL(value).protocol === 'https:'; } catch { return false; } };

/** "Name | link" per line → [{ label, url }] (HTTPS only). */
function parseButtons(text) {
  return String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
    .map((line) => {
      const [label, ...rest] = line.split('|');
      return { label: (label || 'Link').trim().slice(0, 40), url: rest.join('|').trim() };
    })
    .filter((entry) => isHttps(entry.url))
    .slice(0, 12);
}

/** Account addresses plus the card's buttons, ready to save as settings. */
function collect(form) {
  const values = formValues(form);
  const result = {};
  PLATFORMS.forEach(([key]) => { result[key] = String(values[key] || '').trim(); });
  result.profile_config = JSON.stringify({ ...readProfileConfig(settings), links: parseButtons(values.profile_links) });
  return result;
}

const accountField = (key, label, short, value) => html`
  <div class="field">
    <label for="f_${key}">${label}</label>
    <div class="account-field">
      <span class="account-icon" aria-hidden="true">${short}</span>
      <input id="f_${key}" name="${key}" type="url" dir="ltr" value="${value || ''}" placeholder="https://">
    </div>
  </div>`;

async function load(view) {
  ({ settings = {} } = await api('/api/admin/settings'));
  const buttons = (readProfileConfig(settings).links || []).map((entry) => `${entry.label || 'Link'} | ${entry.url || ''}`).join('\n');
  render(view, html`
    ${pageHeading(t('My accounts'), { actions: button(t('Preview'), { action: 'preview' }) })}
    <form id="accountsForm">
      ${panel(t('Official accounts'), html`
        <div class="form-grid">${PLATFORMS.map(([key, label, short]) => accountField(key, label, short, settings[key]))}</div>`)}
      ${panel(t('Buttons on the profile card'), html`
        <div class="form-grid">${textarea(t('One button per line: Name | address'), 'profile_links', buttons, { placeholder: 'Instagram | https://instagram.com/…' })}</div>`,
        { note: t('Optional. When empty, the card shows the official accounts above.') })}
      ${formActions(button(t('Save'), { type: 'submit', kind: 'primary' }))}
    </form>`);
}

export default {
  id: 'accounts',
  title: 'My accounts',
  group: 'site',
  access: 'workspace',
  icon: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1"/><path d="M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
  load,
  actions: {
    preview: () => openPreview(() => collect(document.getElementById('accountsForm'))),
  },
  forms: {
    accountsForm: async (form) => {
      const values = collect(form);
      const invalid = PLATFORMS.find(([key]) => values[key] && !isHttps(values[key]));
      if (invalid) throw new Error(t('{name}: use an address that starts with https://', { name: invalid[1] }));
      await api('/api/admin/settings', { method: 'PUT', body: values });
      toast(t('Links saved'));
      reload();
    },
  },
};
