/**
 * Profile: the artist's name and bio, and the profile card on the homepage
 * (photo, cover, colours, animation and its small player).
 * The card's link buttons are edited in "My accounts".
 */
import { api, uploadFile } from '../core/api.js';
import { fileOf, formValues, html, render } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { openPreview } from '../core/preview.js';
import { reload } from '../core/router.js';
import { button, fileInput, formActions, input, pageHeading, panel, select, textarea, toast } from '../core/ui.js';
import { readProfileConfig } from './shared/profile-config.js';

const BLOCKED_LABELS = /(hero|legend|champion|warrior)/i;
const EFFECTS = ['aurora', 'stars', 'none'];
const LAYOUTS = ['glass', 'minimal', 'stacked', 'compact'];
const DEFAULT_ACCENT = '#c5c9d0';
const cap = (word) => word[0].toUpperCase() + word.slice(1);

let settings = {};

const isAllowedMedia = (value) => {
  if (!value) return true;
  try {
    const url = new URL(value, location.origin);
    return url.protocol === 'https:' || (url.origin === location.origin && url.pathname.startsWith('/media/'));
  } catch { return false; }
};

/** "Title | link" per line → [{ title, src }] */
function parsePlaylist(text) {
  return String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
    .map((line) => {
      const [title, ...rest] = line.split('|');
      return { title: (title || 'Track').trim().slice(0, 120), src: rest.join('|').trim() };
    })
    .filter((track) => track.src && isAllowedMedia(track.src))
    .slice(0, 20);
}

/** The card settings saved as `profile_config`. Link buttons are kept as they are. */
function buildConfig(values) {
  const current = readProfileConfig(settings);
  const accent = /^#[0-9a-f]{6}$/i.test(values.accent || '') ? values.accent : DEFAULT_ACCENT;
  return {
    ...current,
    enabled: values.enabled === 'true',
    username: String(values.username || '').slice(0, 80),
    tagline: String(values.tagline || '').slice(0, 80),
    avatarUrl: String(values.avatarUrl || '').trim(),
    backgroundUrl: String(values.backgroundUrl || '').trim(),
    effect: EFFECTS.includes(values.effect) ? values.effect : 'aurora',
    layout: LAYOUTS.includes(values.layout) ? values.layout : 'glass',
    accent,
    audioArtist: String(values.audioArtist || '').slice(0, 120),
    playlist: parsePlaylist(values.playlist),
    bio: '', // the biography lives in settings.artist_bio
    badges: String(values.badges || '').split(',').map((x) => x.trim()).filter((x) => x && !BLOCKED_LABELS.test(x)).slice(0, 12),
    links: Array.isArray(current.links) ? current.links : [],
  };
}

function cardPreview(config) {
  const badges = (config.badges || []).filter((x) => !BLOCKED_LABELS.test(x));
  return html`
    <div class="profile-preview">
      <div class="avatar">${config.avatarUrl ? html`<img src="${config.avatarUrl}" alt="">` : 'L'}</div>
      <span class="muted">${config.tagline || ''}</span>
      <h3>${settings.artist_name || 'LuKa'}</h3>
      <p>${settings.artist_bio || config.bio || ''}</p>
      ${badges.length ? html`<div class="profile-links">${badges.map((label) => html`<span>${label}</span>`)}</div>` : ''}
    </div>`;
}

/** A picture with what is there now, an upload, and a link. */
function imageBlock(label, fileName, urlName, url) {
  return html`
    <div class="image-block">
      <span class="field-label">${label}</span>
      <div class="image-body">
        ${url ? html`<img class="image-thumb" src="${url}" alt="">` : html`<span class="image-thumb is-empty" aria-hidden="true">L</span>`}
        <div class="image-fields">
          ${fileInput(t('Upload a picture'), fileName, 'image/*', { wide: true, compact: true, hint: url ? t('Leave empty to keep the current picture.') : '' })}
          ${input(t('Or paste a link'), urlName, url, { type: 'url', placeholder: 'https://', wide: true })}
        </div>
      </div>
    </div>`;
}

async function load(view) {
  ({ settings = {} } = await api('/api/admin/settings'));
  const config = readProfileConfig(settings);
  const accent = /^#[0-9a-f]{6}$/i.test(config.accent || '') ? config.accent : DEFAULT_ACCENT;
  const playlist = (config.playlist || []).map((track) => `${track.title || 'Track'} | ${track.src || ''}`).join('\n');

  render(view, html`
    ${pageHeading(t('Profile'), { actions: button(t('Preview'), { action: 'preview' }) })}
    <div class="grid two align-start">
      ${panel(t('Name and bio'), html`
        <form id="identityForm">
          <div class="form-grid">
            ${input(t('Artist name'), 'artist_name', settings.artist_name || 'LuKa', { wide: true })}
            ${textarea(t('Biography'), 'artist_bio', settings.artist_bio || config.bio)}
          </div>
          ${formActions(button(t('Save'), { type: 'submit', kind: 'primary' }))}
        </form>`)}
      ${panel(t('How the card looks now'), cardPreview(config))}
    </div>
    ${panel(t('Profile card'), html`
      <form id="cardForm">
        <div class="form-grid">
          ${select(t('Show the profile card'), 'enabled', String(config.enabled !== false), [['true', t('Yes')], ['false', t('No, hide it')]], { wide: true })}

          <h4 class="form-group-title">${t('Card text')}</h4>
          ${input(t('Username'), 'username', config.username || '@notlwka')}
          ${input(t('Line above your name'), 'tagline', config.tagline || '')}
          ${input(t('Labels (separate with commas)'), 'badges', (config.badges || []).join(', '), { wide: true })}

          <h4 class="form-group-title">${t('Pictures')}</h4>
          ${imageBlock(t('Profile photo'), 'avatar_file', 'avatarUrl', config.avatarUrl)}
          ${imageBlock(t('Cover image'), 'background_file', 'backgroundUrl', config.backgroundUrl)}

          <h4 class="form-group-title">${t('Look')}</h4>
          ${select(t('Background animation'), 'effect', config.effect || 'aurora', EFFECTS.map((key) => [key, t(cap(key))]))}
          ${select(t('Card style'), 'layout', config.layout || 'glass', LAYOUTS.map((key) => [key, t(cap(key))]))}
          <div class="field">
            <label for="f_accent">${t('Accent colour')}</label>
            <div class="color-row"><input id="f_accent" name="accent" type="color" value="${accent}"><code dir="ltr">${accent}</code></div>
          </div>

          <h4 class="form-group-title">${t('Card player')}</h4>
          ${input(t('Artist name in the player'), 'audioArtist', config.audioArtist || 'LuKa', { wide: true })}
          ${textarea(t('Songs in the card player'), 'playlist', playlist, {
            hint: t('Playlist tracks (one per line: Title | link). Links must start with https:// or be a /media/ file from Files.'),
          })}
        </div>
        ${formActions(button(t('Preview'), { action: 'preview' }), button(t('Save'), { type: 'submit', kind: 'primary' }))}
      </form>`)}`);
}

/** Unsaved name, bio and card settings for the live preview. */
function draft() {
  const identity = formValues(document.getElementById('identityForm'));
  return { ...identity, profile_config: JSON.stringify(buildConfig(formValues(document.getElementById('cardForm')))) };
}

export default {
  id: 'profile',
  title: 'Profile',
  group: 'site',
  access: 'workspace',
  icon: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  load,
  actions: {
    preview: () => openPreview(draft, { anchor: '#lukaProfileExperience' }),
  },
  forms: {
    identityForm: async (form) => {
      const values = formValues(form);
      const config = readProfileConfig(settings);
      // Older cards kept their own copy of the bio; clear it so there is one bio.
      if (config.bio) values.profile_config = JSON.stringify({ ...config, bio: '' });
      await api('/api/admin/settings', { method: 'PUT', body: values });
      toast(t('Name and bio saved'));
      reload();
    },
    cardForm: async (form) => {
      const values = formValues(form);
      for (const [fileField, urlField] of [['avatar_file', 'avatarUrl'], ['background_file', 'backgroundUrl']]) {
        const file = fileOf(form, fileField);
        if (!file) continue;
        if (!file.type.startsWith('image/')) throw new Error(t('Choose an image file.'));
        if (file.size > 20 * 1024 * 1024) throw new Error(t('Images must be 20 MB or smaller.'));
        toast(t('Uploading image…'));
        values[urlField] = (await uploadFile(file)).url;
      }
      for (const key of ['avatarUrl', 'backgroundUrl']) {
        if (!isAllowedMedia(String(values[key] || '').trim())) throw new Error(t('Use a link that starts with https:// or an uploaded file.'));
      }
      await api('/api/admin/settings', { method: 'PUT', body: { profile_config: JSON.stringify(buildConfig(values)) } });
      toast(t('Profile card saved'));
      reload();
    },
  },
};
