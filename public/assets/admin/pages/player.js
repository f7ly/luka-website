/**
 * Player: the songs and videos that play on the website.
 * An item comes from exactly one source: an uploaded file, a Spotify / Apple
 * Music link, or a YouTube / direct audio link. Titles and covers are looked up
 * automatically from links.
 */
import { api, previewLink, uploadFile } from '../core/api.js';
import { $, fileOf, formValues, html, render } from '../core/dom.js';
import { num } from '../core/format.js';
import { t } from '../core/i18n.js';
import { go, reload } from '../core/router.js';
import {
  badge, button, cancelButton, closeModal, confirmAction, fileInput, formActions, input, openModal,
  pageHeading, segmented, statusLine, textarea, thumb, toast,
} from '../core/ui.js';
import { rowButton } from './shared/row-buttons.js';
import { requireSquareCrop } from '../core/cropper.js';

const COLLECTIONS = {
  audio: { name: 'Songs', note: 'Songs in the homepage player.' },
  video: { name: 'Videos', note: 'Videos in the Exclusives section of the website.' },
  frequency: { name: 'Frequencies', note: 'Ambient tracks in the homepage player.' },
};
const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'];
const AUDIO_TYPES = 'audio/*,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.flac,.aiff,.aif';

let collection = 'audio';
let items = [];

const fileName = (url) => String(url || '').split('/').pop().split('?')[0];
const isYouTube = (url) => { try { return YOUTUBE_HOSTS.includes(new URL(url).hostname); } catch { return false; } };
const isUploaded = (url) => /^\/media\//.test(url || '');
const sourceOf = (item) => (item.external_url ? 'platform' : item.media_url && !isUploaded(item.media_url) ? 'direct' : 'upload');

/** What kind of source the item plays from, in a few plain words. */
function sourceLabel(item) {
  if (item.external_url) {
    try {
      const host = new URL(item.external_url).hostname;
      if (host.includes('spotify')) return 'Spotify';
      if (host.includes('apple')) return 'Apple Music';
      if (YOUTUBE_HOSTS.includes(host)) return 'YouTube';
    } catch { /* fall through */ }
    return t('Streaming link');
  }
  if (item.media_url) return isUploaded(item.media_url) ? fileName(item.media_url) : t('Direct link');
  return t('No file');
}

async function load(view, params) {
  collection = COLLECTIONS[params.collection] ? params.collection : 'audio';
  ({ items = [] } = await api(`/api/admin/studio-library?category=${collection}`));

  const rows = items.map((item) => html`
    <li class="media-row">
      ${thumb(item.artwork_url, '♫')}
      <div class="media-info">
        <b>${item.title || t('Untitled')}</b>
        <div class="media-meta">${badge(Number(item.published) ? 'published' : 'draft')}<small>${sourceLabel(item)}${item.sort_order ? ` · ${t('Order')} ${item.sort_order}` : ''}</small></div>
      </div>
      <div class="media-actions">
        ${rowButton('edit', item.id, t('Edit'))}
        ${rowButton('remove', item.id, t('Delete'), 'danger')}
      </div>
    </li>`);

  render(view, html`
    ${pageHeading(t('Player'), { actions: button(t('Add to player'), { action: 'add', kind: 'primary' }) })}
    <div class="segmented segmented-tabs" role="tablist">
      ${Object.entries(COLLECTIONS).map(([key, info]) => html`
        <button class="seg" type="button" role="tab" aria-selected="${key === collection}" data-action="collection" data-id="${key}">${t(info.name)}</button>`)}
    </div>
    <p class="muted list-note">${t(COLLECTIONS[collection].note)} ${t('{n} items', { n: num(items.length) })}</p>
    ${items.length
      ? html`<ul class="media-list">${rows}</ul>`
      : html`<div class="empty-state"><b>${t('Nothing here yet')}</b><span>${t('Use Add to put the first one in.')}</span></div>`}`);
}

/* ---------- Form ---------- */

const linkLookup = (id, label, placeholder, value) => html`
  <div class="field wide" data-source="${id}">
    <label for="${id}Url">${label}</label>
    <input type="url" id="${id}Url" name="${id === 'platform' ? 'external_url' : 'media_url'}" dir="ltr" value="${value || ''}" placeholder="${placeholder}">
    <div class="lookup-actions">
      <button type="button" class="btn small" data-lookup="${id}">${t('Get title and cover')}</button>
      <span class="muted" data-lookup-status="${id}" aria-live="polite"></span>
    </div>
    <div class="link-preview" data-lookup-preview="${id}" hidden></div>
  </div>`;

function openItemForm(item = {}) {
  const kind = item.category || collection;
  const audio = kind !== 'video';
  const modal = openModal(item.id ? t('Edit item') : t('Add to player'), html`
    <form id="playerForm" data-id="${item.id || ''}" novalidate>
      <div class="form-grid">
        ${segmented(t('Collection'), 'category', kind, Object.entries(COLLECTIONS).map(([key, info]) => [key, t(info.name)]))}
        ${segmented(t('How do you want to add it?'), 'source_mode', sourceOf(item), [
          ['upload', t('Upload a file')], ['platform', t('Spotify / Apple Music')], ['direct', t('YouTube / direct link')],
        ])}
        ${linkLookup('platform', t('Spotify or Apple Music link'), 'https://open.spotify.com/track/…', item.external_url)}
        ${linkLookup('direct', t('YouTube link or direct audio link'), 'https://youtu.be/…', isUploaded(item.media_url) ? '' : item.media_url)}
        <div class="field wide" data-source="upload">
          ${fileInput(audio ? t('Audio file') : t('Media file'), 'media_file', audio ? AUDIO_TYPES : 'audio/*,video/*,image/*', {
            wide: false, compact: true,
            hint: item.media_url && isUploaded(item.media_url) ? `${t('Current file:')} ${fileName(item.media_url)}` : '',
          })}
        </div>
        <input type="hidden" name="uploaded_url" value="${isUploaded(item.media_url) ? item.media_url : ''}">
        <input type="hidden" name="artwork_url" value="${item.artwork_url || ''}">
        ${input(t('Title (optional)'), 'title', item.title)}
        ${input(t('Order'), 'sort_order', item.sort_order ?? 0, { type: 'number' })}
        ${textarea(t('Description (optional)'), 'description', item.description, { rows: 3 })}
        <div class="field wide" data-cover>
          ${fileInput(t('Cover image (optional)'), 'artwork_file', 'image/*', { compact: true, hint: item.artwork_url ? t('Leave empty to keep the current cover.') : '' })}
        </div>
        ${segmented(t('Visibility'), 'published', String(item.published ?? 1), [['1', t('Published')], ['0', t('Draft')]])}
      </div>
      ${statusLine()}
      ${formActions(cancelButton(), button(t('Save'), { type: 'submit', kind: 'primary' }))}
    </form>`);

  const form = $('#playerForm', modal);
  const showSource = () => {
    form.querySelectorAll('[data-source]').forEach((field) => { field.hidden = field.dataset.source !== form.elements.source_mode.value; });
  };
  // Videos show without a cover on the website, so the cover field is only for songs.
  requireSquareCrop(form, 'artwork_file');
  const showCover = () => { form.querySelector('[data-cover]').hidden = form.elements.category.value === 'video'; };
  form.addEventListener('change', (event) => {
    if (event.target.name === 'source_mode') showSource();
    if (event.target.name === 'category') showCover();
  });
  showSource();
  showCover();

  form.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-lookup]');
    if (trigger) lookUp(form, trigger.dataset.lookup);
  });
  form.querySelectorAll('input[type=url]').forEach((field) => {
    field.addEventListener('change', () => lookUp(form, field.closest('[data-source]').dataset.source));
  });
}

/** Fetches title + cover for the link in one source field and fills the form. */
async function lookUp(form, source) {
  const link = form.querySelector(`#${source}Url`).value.trim();
  const status = form.querySelector(`[data-lookup-status="${source}"]`);
  const preview = form.querySelector(`[data-lookup-preview="${source}"]`);
  if (!link) { status.textContent = t('Paste a link first.'); return; }
  if (source === 'direct' && !isYouTube(link)) { status.textContent = t('Direct audio link, it will play as it is.'); return; }
  status.textContent = t('Looking up…');
  try {
    const data = await previewLink(link);
    if (data.title && !form.elements.title.value.trim()) form.elements.title.value = data.title;
    if (data.thumbnail) form.elements.artwork_url.value = data.thumbnail;
    preview.hidden = false;
    render(preview, html`
      ${data.thumbnail ? html`<img src="${data.thumbnail}" alt="">` : html`<span class="art-thumb">♫</span>`}
      <div><strong>${data.title || t('Track found')}</strong><small>${data.provider || ''}</small></div>`);
    status.textContent = data.thumbnail ? t('Found the title and cover.') : t('Found it, but this platform has no cover.');
  } catch (error) {
    status.textContent = error.message;
  }
}

/** Builds the saved record from whichever single source was chosen. */
async function savePlayerItem(form) {
  const status = form.querySelector('[data-status]');
  const values = formValues(form);
  const mode = values.source_mode;
  const record = {
    category: values.category,
    title: values.title.trim(),
    description: values.description,
    sort_order: Number(values.sort_order) || 0,
    published: Number(values.published) ? 1 : 0,
    artwork_url: values.artwork_url,
    media_url: '',
    external_url: '',
  };

  if (mode === 'upload') {
    const file = fileOf(form, 'media_file');
    record.media_url = values.uploaded_url;
    if (file) {
      const { url } = await uploadFile(file, (p) => { status.textContent = t('Uploading audio… {p}%', { p: Math.round(p * 100) }); });
      record.media_url = url;
      record.title ||= file.name.replace(/\.[^.]+$/, '');
    }
  } else if (mode === 'platform') {
    record.external_url = values.external_url.trim();
  } else if (isYouTube(values.media_url)) {
    record.external_url = values.media_url.trim(); // YouTube plays through its embed
  } else {
    record.media_url = values.media_url.trim();
  }

  const cover = fileOf(form, 'artwork_file');
  if (cover) {
    status.textContent = t('Uploading cover…');
    record.artwork_url = (await uploadFile(cover)).url;
  }

  // Fill title and cover from the link when they are still empty.
  if (record.external_url && (!record.title || !record.artwork_url)) {
    try {
      const data = await previewLink(record.external_url);
      record.external_url = data.canonical_url || record.external_url;
      record.title ||= data.title || '';
      record.artwork_url ||= data.thumbnail || '';
    } catch { /* keep what we have */ }
  }
  record.title ||= t('Untitled');

  status.textContent = t('Saving…');
  const id = form.dataset.id;
  await api(`/api/admin/studio-library${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: record });
  closeModal();
  toast(t('Saved to the player'));
  go('player', { collection: record.category });
}

const find = (id) => items.find((item) => String(item.id) === String(id));

export default {
  id: 'player',
  title: 'Player',
  group: 'music',
  access: 'workspace',
  icon: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  load,
  actions: {
    add: () => openItemForm(),
    edit: (id) => openItemForm(find(id)),
    collection: (key) => go('player', { collection: key }),
    remove: async (id) => {
      if (!(await confirmAction(t('Delete this {item}? This cannot be undone.', { item: find(id)?.title || '' }), { danger: true }))) return;
      await api(`/api/admin/studio-library/${id}`, { method: 'DELETE' });
      toast(t('Deleted'));
      reload();
    },
  },
  forms: { playerForm: savePlayerItem },
};
