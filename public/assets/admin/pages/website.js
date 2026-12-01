/**
 * Website: maintenance mode, the homepage text and which sections show.
 * The artist card is edited in "Profile"; social and streaming links in "My accounts".
 */
import { api } from '../core/api.js';
import { formValues, html, render } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { fromSettings, setMaintenance } from '../core/maintenance.js';
import { openPreview } from '../core/preview.js';
import { reload } from '../core/router.js';
import { can } from '../core/session.js';
import { button, formActions, input, pageHeading, panel, textarea, toast, toggle } from '../core/ui.js';

/** Homepage sections that can be switched off. Shown unless saved as 'false'. */
const SECTIONS = [
  ['music_enabled', 'Music', 'Latest release, player and catalog'],
  ['youtube_enabled', 'YouTube', 'Your latest videos'],
  ['spotify_enabled', 'Spotify button', 'In the “Stream on your platform” section'],
  ['apple_music_enabled', 'Apple Music button', 'In the “Stream on your platform” section'],
  ['support_enabled', 'Support form', 'Lets visitors open a ticket'],
];

/** Editable homepage text, grouped as it appears on the page. Placeholders show the site's built-in wording. */
const TEXT_GROUPS = [
  ['Top of the page', [
    ['hero_title_1', 'Title, first line', 'LuKa'],
    ['hero_title_2', 'Title, second line', 'World.'],
    ['hero_subtitle', 'Small line above the title', 'Artist'],
    ['hero_btn', 'Button text', 'Listen'],
    ['hero_desc', 'Introduction', 'Let LuKa! take care of you', 'long'],
  ]],
  ['Music', [
    ['music_section_title', 'Section title', 'Latest Release'],
    ['music_title', 'Heading', 'Out now'],
    ['music_desc', 'Description', 'It starts playing on its own. Pause it or turn it down from the player.', 'long'],
    ['music_link_text', 'Link text', 'Also on Spotify and Apple Music'],
    ['music_link_url', 'Link address', '#streaming', 'link'],
  ]],
  ['Visuals', [
    ['visuals_title', 'Section title', 'Some photos.'],
    ['visuals_desc', 'Description', '', 'long'],
  ]],
  ['YouTube', [
    ['youtube_title', 'Section title', 'The channel'],
    ['youtube_desc', 'Description', '', 'long'],
  ]],
  ['Streaming', [
    ['streaming_title', 'Section title', 'Where to listen?'],
    ['streaming_desc', 'Description', '', 'long'],
    ['spotify_desc', 'Spotify button text', 'All my songs'],
    ['apple_music_desc', 'Apple Music button text', 'All my songs'],
  ]],
  ['Support', [
    ['support_title', 'Heading', 'Open a ticket'],
    ['support_desc', 'Description', 'Write it here and I’ll get back to you.', 'long'],
  ]],
  ['Bottom of the page', [
    ['footer_text', 'Footer text', '© 2026 LuKa', 'long'],
  ]],
];

/** The opening animation before the site shows. On unless saved as 'false'. */
const START_SCREEN = ['intro_enabled', 'Show the start screen', 'The opening animation. Turn it off to go straight to the site.'];

const SWITCHES = [...SECTIONS, START_SCREEN];

const isOn = (value) => !['false', '0'].includes(String(value ?? ''));
const switchRow = (settings) => ([key, title, note]) => toggle(key, t(title), t(note), isOn(settings[key]));

function textField(settings, [key, label, placeholder, kind]) {
  if (kind === 'long') return textarea(t(label), key, settings[key], { placeholder, rows: 3 });
  return input(t(label), key, settings[key], { placeholder, hint: kind === 'link' ? t('A full address (https://…) or a part of this page (#streaming).') : '' });
}

function maintenanceCard(on) {
  const manage = can('managers');
  return html`
    <div class="maintenance-card ${on ? 'is-on' : ''}">
      <div class="grow">
        <b>${on ? t('Maintenance is on') : t('The website is live')}</b>
        <small>${on ? t('Visitors see the maintenance screen. You still see the full site while signed in as the owner.') : t('Everyone can see the full website.')}</small>
      </div>
      ${manage
        ? button(on ? t('Open the website') : t('Turn maintenance on'), { action: on ? 'open-site' : 'close-site', kind: on ? 'primary' : '' })
        : html`<span class="muted">${t('Only the owner or an admin can change this.')}</span>`}
    </div>`;
}

/** Form values as settings: switches become 'true' / 'false'. */
function collect(form, { dropEmpty = false } = {}) {
  const values = formValues(form);
  SWITCHES.forEach(([key]) => { values[key] = form.elements[key]?.checked ? 'true' : 'false'; });
  if (dropEmpty) Object.keys(values).forEach((key) => { if (values[key] === '') delete values[key]; });
  return values;
}

async function load(view) {
  const { settings = {} } = await api('/api/admin/settings');
  render(view, html`
    ${pageHeading(t('Website'), {
      actions: [button(t('Preview'), { action: 'preview' }), button(t('Save'), { type: 'submit', kind: 'primary', form: 'websiteForm' })],
    })}
    ${maintenanceCard(fromSettings(settings))}
    <form id="websiteForm">
      <div class="grid two align-start">
        ${panel(t('Homepage text'), html`
          <div class="form-grid">
            ${TEXT_GROUPS.map(([title, fields]) => html`
              <h4 class="form-group-title">${t(title)}</h4>
              ${fields.map((field) => textField(settings, field))}`)}
          </div>`, { note: t('Leave a field empty to keep the current wording on the site.') })}
        <div class="stack">
          ${panel(t('Start screen'), switchRow(settings)(START_SCREEN))}
          ${panel(t('Sections on the homepage'), SECTIONS.map(switchRow(settings)))}
        </div>
      </div>
      ${formActions(button(t('Preview'), { action: 'preview' }), button(t('Save'), { type: 'submit', kind: 'primary' }))}
    </form>`);
}

export default {
  id: 'website',
  title: 'Website',
  group: 'site',
  access: 'workspace',
  icon: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 9v11"/>',
  load,
  actions: {
    preview: () => openPreview(() => collect(document.getElementById('websiteForm'), { dropEmpty: true })),
    'open-site': async () => { if (await setMaintenance(false)) reload(); },
    'close-site': async () => { if (await setMaintenance(true)) reload(); },
  },
  forms: {
    websiteForm: async (form) => {
      const link = String(form.elements.music_link_url?.value || '').trim();
      if (link && !/^(https:\/\/|#|\/)/.test(link)) throw new Error(t('Link address: start it with https://, # or /'));
      await api('/api/admin/settings', { method: 'PUT', body: collect(form) });
      toast(t('Homepage saved'));
      reload();
    },
  },
};
