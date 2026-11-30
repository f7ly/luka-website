/** Files: everything uploaded to storage. Upload, copy a link, delete. */
import { api, uploadFile } from '../core/api.js';
import { $, fileOf, html, render } from '../core/dom.js';
import { bytes, date } from '../core/format.js';
import { t } from '../core/i18n.js';
import { reload } from '../core/router.js';
import { button, confirmAction, empty, fileInput, pageHeading, panel, table, toast } from '../core/ui.js';

const KINDS = { image: 'Image', audio: 'Audio', video: 'Video' };
const kindOf = (type) => String(type || '').split('/')[0];

const row = (file) => html`
  <tr>
    <td><div class="title-cell">
      ${kindOf(file.contentType) === 'image'
        ? html`<img class="art-thumb" src="/media/${file.key}" alt="" loading="lazy">`
        : html`<span class="art-thumb">${(file.name.split('.').pop() || '').toUpperCase().slice(0, 4)}</span>`}
      <span class="table-title">${file.name}</span>
    </div></td>
    <td>${t(KINDS[kindOf(file.contentType)] || 'Other')}</td>
    <td>${bytes(file.size)}</td>
    <td>${date(file.uploaded)}</td>
    <td><div class="row-actions">
      ${button(t('Copy link'), { action: 'copy', id: file.key, kind: 'small' })}
      ${button(t('Delete'), { action: 'remove', id: file.key, kind: 'small danger' })}
    </div></td>
  </tr>`;

async function load(view) {
  const { objects = [] } = await api('/api/admin/media');
  render(view, html`
    ${pageHeading(t('Files'), { actions: button(t('Refresh'), { action: 'reload' }) })}
    ${panel(t('Upload a file'), html`
      <form id="uploadForm" class="upload-form">
        ${fileInput('', 'file', 'audio/*,image/*,video/*', { required: true })}
        <div class="progress"><i id="uploadProgress"></i></div>
        <p class="muted" id="uploadStatus" role="status"></p>
        <div class="form-actions">${button(t('Upload'), { type: 'submit', kind: 'primary' })}</div>
      </form>`)}
    ${objects.length ? table([t('File'), t('Type'), t('Size'), t('Uploaded'), ''], objects.map(row)) : empty(t('No files yet'))}`);
}

export default {
  id: 'files',
  title: 'Files',
  group: 'music',
  access: 'workspace',
  icon: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  load,
  actions: {
    copy: async (key) => {
      await navigator.clipboard.writeText(`${location.origin}/media/${key}`);
      toast(t('Link copied'));
    },
    remove: async (key) => {
      if (!(await confirmAction(t('Delete this {item}? This cannot be undone.', { item: key.split('/').pop() }), { danger: true }))) return;
      await api(`/api/admin/media/${encodeURIComponent(key)}`, { method: 'DELETE' });
      toast(t('Deleted'));
      reload();
    },
  },
  forms: {
    uploadForm: async (form) => {
      const file = fileOf(form, 'file');
      if (!file) throw new Error(t('Choose a file first.'));
      $('#uploadStatus').textContent = t('Uploading {name}…', { name: file.name });
      await uploadFile(file, (p) => { $('#uploadProgress').style.width = `${Math.round(p * 100)}%`; });
      toast(t('File uploaded'));
      reload();
    },
  },
};
