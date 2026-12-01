/**
 * My accounts: the social and streaming addresses. The five official ones feed
 * the streaming buttons, the YouTube section and the profile card; any other
 * address you add shows as an extra button on the profile card.
 */
import { api } from '../core/api.js';
import { $, formValues, html, render } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { openPreview } from '../core/preview.js';
import { reload } from '../core/router.js';
import { button, cancelButton, closeModal, confirmAction, empty, formActions, input, openModal, pageHeading, select, statusLine, thumb, toast } from '../core/ui.js';
import { readProfileConfig } from './shared/profile-config.js';
import { rowButton } from './shared/row-buttons.js';

const OFFICIAL = [
  ['instagram', 'Instagram', 'IG'],
  ['x', 'X', 'X'],
  ['youtube', 'YouTube', 'YT'],
  ['spotify', 'Spotify', 'SP'],
  ['apple_music', 'Apple Music', 'AM'],
];
const MAX_EXTRA = 12;

let settings = {};

const isHttps = (value) => { try { return new URL(value).protocol === 'https:'; } catch { return false; } };
const hostOf = (value) => { try { return new URL(value).host; } catch { return value; } };
const initials = (name) => String(name || '?').trim().slice(0, 2).toUpperCase();
const extras = () => (Array.isArray(readProfileConfig(settings).links) ? readProfileConfig(settings).links : []);

/** Everything on the list: official accounts that have an address, then the extras. */
function entries() {
  const official = OFFICIAL.filter(([key]) => settings[key]).map(([key, label, short]) => ({ id: `site:${key}`, name: label, url: settings[key], short }));
  const more = extras().map((link, index) => ({ id: `link:${index}`, name: link.label || t('Link'), url: link.url, short: initials(link.label) }));
  return [...official, ...more];
}
const find = (id) => entries().find((entry) => entry.id === id);

async function saveExtras(links) {
  await api('/api/admin/settings', { method: 'PUT', body: { profile_config: JSON.stringify({ ...readProfileConfig(settings), links }) } });
}

async function load(view) {
  ({ settings = {} } = await api('/api/admin/settings'));
  const list = entries();
  render(view, html`
    ${pageHeading(t('My accounts'), {
      actions: [button(t('Preview'), { action: 'preview' }), button(t('Add account'), { action: 'add', kind: 'primary' })],
    })}
    <p class="muted list-note">${t('Instagram, X, YouTube, Spotify and Apple Music feed the website’s buttons. Other accounts show on the profile card.')}</p>
    ${list.length
      ? html`<ul class="media-list">${list.map((entry) => html`
        <li class="media-row">
          ${thumb('', entry.short)}
          <div class="media-info">
            <b>${entry.name}</b>
            <div class="media-meta"><small dir="ltr">${hostOf(entry.url)}</small></div>
          </div>
          <div class="media-actions">
            ${rowButton('edit', entry.id, t('Edit'))}
            ${rowButton('remove', entry.id, t('Delete'), 'danger')}
          </div>
        </li>`)}</ul>`
      : empty(t('No accounts yet'), t('Use Add account to put the first one in.'))}`);
}

function openForm(entry) {
  const editing = Boolean(entry);
  const key = editing && entry.id.startsWith('site:') ? entry.id.slice(5) : '';
  const taken = new Set(OFFICIAL.map(([id]) => id).filter((id) => settings[id]));
  const choices = editing
    ? [[key || 'other', key ? entry.name : t('Other')]]
    : [...OFFICIAL.filter(([id]) => !taken.has(id)).map(([id, label]) => [id, label]), ['other', t('Other')]];
  const platform = choices[0][0];

  const modal = openModal(editing ? t('Edit account') : t('Add account'), html`
    <form id="accountForm" data-id="${editing ? entry.id : ''}" novalidate>
      <div class="form-grid">
        ${editing
          ? html`<input type="hidden" name="platform" value="${platform}">${input(t('Platform'), 'platform_name', choices[0][1], { wide: true })}`
          : select(t('Platform'), 'platform', platform, choices, { wide: true })}
        <div class="field wide" data-other>${input(t('Name'), 'label', editing && !key ? entry.name : '', { wide: true, placeholder: 'TikTok' })}</div>
        ${input(t('Link'), 'url', editing ? entry.url : '', { type: 'url', wide: true, placeholder: 'https://' })}
      </div>
      ${statusLine()}
      ${formActions(cancelButton(), button(t('Save'), { type: 'submit', kind: 'primary' }))}
    </form>`);

  const form = $('#accountForm', modal);
  if (editing) form.elements.platform_name.disabled = true;
  const showName = () => { form.querySelector('[data-other]').hidden = form.elements.platform.value !== 'other'; };
  form.addEventListener('change', (event) => { if (event.target.name === 'platform') showName(); });
  showName();
}

async function saveAccount(form) {
  const values = formValues(form);
  const url = String(values.url || '').trim();
  const status = form.querySelector('[data-status]');
  const fail = (message) => { if (status) status.textContent = message; throw new Error(message); };
  if (!isHttps(url)) fail(t('Use an address that starts with https://'));
  const id = form.dataset.id;
  const platform = values.platform;

  if (platform !== 'other') {
    await api('/api/admin/settings', { method: 'PUT', body: { [platform]: url } });
  } else {
    const label = String(values.label || '').trim().slice(0, 40);
    if (!label) fail(t('Write a name for this account.'));
    const links = extras().slice();
    if (id.startsWith('link:')) links[Number(id.slice(5))] = { label, url };
    else if (links.length >= MAX_EXTRA) fail(t('You can add up to {n} other accounts.', { n: MAX_EXTRA }));
    else links.push({ label, url });
    await saveExtras(links);
  }
  closeModal();
  toast(t('Account saved'));
  reload();
}

async function removeAccount(id) {
  const entry = find(id);
  if (!entry || !(await confirmAction(t('Delete {name}? This cannot be undone.', { name: entry.name }), { danger: true }))) return;
  if (id.startsWith('site:')) {
    await api('/api/admin/settings', { method: 'PUT', body: { [id.slice(5)]: '' } });
  } else {
    await saveExtras(extras().filter((_, index) => `link:${index}` !== id));
  }
  toast(t('Deleted'));
  reload();
}

export default {
  id: 'accounts',
  title: 'My accounts',
  group: 'site',
  access: 'workspace',
  icon: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1"/><path d="M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
  load,
  actions: {
    preview: () => openPreview(() => ({})),
    add: () => openForm(),
    edit: (id) => openForm(find(id)),
    remove: removeAccount,
  },
  forms: { accountForm: saveAccount },
};
