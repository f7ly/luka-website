/**
 * My work: releases and visuals shown on the website.
 * Credits, codes and lyrics live in "Lyrics & credits"; raw uploads in "Files".
 */
import { api, uploadFile } from '../core/api.js';
import { $, $$, fileOf, formValues, html, render } from '../core/dom.js';
import { date, num } from '../core/format.js';
import { t } from '../core/i18n.js';
import { go, reload } from '../core/router.js';
import {
  badge, button, cancelButton, closeModal, confirmAction, empty, fileInput, formActions, input, openModal,
  pageHeading, select, statusLine, table, textarea, thumb, toast,
} from '../core/ui.js';

let items = [];

const row = (item) => html`
  <tr data-search="${`${item.title} ${item.description || ''}`.toLowerCase()}">
    <td><div class="title-cell">${thumb(item.artwork_url)}
      <div class="grow"><span class="table-title">${item.title}</span><small>${item.description || ''}</small></div></div></td>
    <td>${item.kind === 'visual' ? t('Photo') : t('Release')}</td>
    <td>${badge(Number(item.published) ? 'published' : 'draft')}</td>
    <td>${date(item.created_at)}</td>
    <td><div class="row-actions">
      ${button(t('Edit'), { action: 'edit', id: item.id, kind: 'small' })}
      ${item.kind === 'release' ? button(t('Lyrics & credits'), { action: 'credits', id: item.id, kind: 'small' }) : ''}
      ${button(t('Delete'), { action: 'remove', id: item.id, kind: 'small danger' })}
    </div></td>
  </tr>`;

async function load(view) {
  ({ content: items = [] } = await api('/api/admin/content'));
  render(view, html`
    ${pageHeading(t('My work'), { actions: [button(t('Add photos'), { action: 'add-photos' }), button(t('Add to catalog'), { action: 'add', kind: 'primary' })] })}
    <div class="toolbar">
      <span class="muted">${t('{n} items', { n: num(items.length) })}</span>
      <input class="control" id="workSearch" type="search" placeholder="${t('Search the catalog')}" aria-label="${t('Search the catalog')}">
    </div>
    ${items.length
      ? table([t('Title'), t('Type'), t('Status'), t('Added'), ''], items.map(row))
      : empty(t('The catalog is empty'))}`);

  $('#workSearch', view).addEventListener('input', (event) => {
    const query = event.target.value.trim().toLowerCase();
    $$('tbody tr', view).forEach((tr) => { tr.hidden = Boolean(query) && !tr.dataset.search.includes(query); });
  });
}

/** Shared with the Home page's "Add release" button. */
export function openItemForm(item = {}) {
  openModal(item.id ? t('Edit') : t('Add to catalog'), html`
    <form id="itemForm" data-id="${item.id || ''}">
      <div class="form-grid">
        ${select(t('Type'), 'kind', item.kind || 'release', [['release', t('Release')], ['visual', t('Photo for the gallery')]])}
        ${input(t('Title'), 'title', item.title, { required: true })}
        ${textarea(t('Description'), 'description', item.description)}
        ${fileInput(t('Image'), 'artwork_file', 'image/*', { hint: item.artwork_url ? t('Leave empty to keep the current artwork.') : '' })}
        ${input(t('Image link'), 'artwork_url', item.artwork_url, { type: 'url', placeholder: 'https://' })}
        <div class="release-only">
          ${fileInput(t('Audio file (optional)'), 'audio_file', 'audio/*', { hint: item.file_url ? t('Leave empty to keep the current file.') : '' })}
          ${input(t('Audio link'), 'file_url', item.file_url, { type: 'url', placeholder: 'https://' })}
          ${input(t('Listen link (Spotify, Apple Music…)'), 'external_url', item.external_url, { type: 'url', wide: true, placeholder: 'https://' })}
        </div>
        ${input(t('Order'), 'sort_order', item.sort_order || 0, { type: 'number' })}
        ${select(t('Visibility'), 'published', String(item.published ?? 0), [['0', t('Draft, hidden from the website')], ['1', t('Published, shown on the website')]])}
      </div>
      ${statusLine()}
      ${formActions(cancelButton(), button(t('Save'), { type: 'submit', kind: 'primary' }))}
    </form>`);
  // A photo has no audio or listen link, so those fields only show for releases.
  const form = $('#itemForm');
  const showRelease = () => { $('.release-only', form).hidden = form.elements.kind.value !== 'release'; };
  form.elements.kind.addEventListener('change', showRelease);
  showRelease();
}

/** Picks several images at once and adds each one to the website's photo grid. */
function addPhotos() {
  const picker = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', multiple: true });
  picker.addEventListener('change', async () => {
    const files = [...picker.files];
    if (!files.length) return;
    let done = 0;
    for (const file of files) {
      toast(t('Uploading photo {n} of {total}…', { n: done + 1, total: files.length }));
      const { url } = await uploadFile(file);
      const title = file.name.replace(/\.[^.]+$/, '').slice(0, 120) || t('Photo');
      await api('/api/admin/content', { method: 'POST', body: { kind: 'visual', title, description: '', artwork_url: url, published: 1, sort_order: 0 } });
      done += 1;
    }
    toast(t('Added {n} photos to the website', { n: done }));
    reload();
  });
  picker.click();
}

/** Uploads any chosen files, then saves the item. Shared with Home. */
export async function saveItem(form) {
  const status = form.querySelector('[data-status]');
  const values = formValues(form);
  const uploads = [['artwork_file', 'artwork_url', 'Uploading artwork… {p}%'], ['audio_file', 'file_url', 'Uploading audio… {p}%']];
  for (const [fileField, urlField, message] of uploads) {
    const file = fileOf(form, fileField);
    if (!file) continue;
    const { url } = await uploadFile(file, (p) => { status.textContent = t(message, { p: Math.round(p * 100) }); });
    values[urlField] = url;
  }
  values.published = Number(values.published);
  values.sort_order = Number(values.sort_order || 0);
  const id = form.dataset.id;
  await api(`/api/admin/content${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: values });
  closeModal();
  toast(values.published ? t('Saved and published') : t('Saved as draft'));
  reload();
}

const find = (id) => items.find((item) => String(item.id) === String(id));

export default {
  id: 'work',
  title: 'My work',
  group: 'music',
  access: 'workspace',
  icon: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/>',
  load,
  actions: {
    add: () => openItemForm(),
    'add-photos': addPhotos,
    edit: (id) => openItemForm(find(id)),
    credits: (id) => go('credits', { release: id }),
    remove: async (id) => {
      if (!(await confirmAction(t('Delete this {item}? This cannot be undone.', { item: find(id)?.title || '' }), { danger: true }))) return;
      await api(`/api/admin/content/${id}`, { method: 'DELETE' });
      toast(t('Deleted'));
      reload();
    },
  },
  forms: { itemForm: saveItem },
};
