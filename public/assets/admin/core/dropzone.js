/**
 * Turns every <input type="file"> into a drag-and-drop zone with a preview.
 * The input itself stays in the form, so pages read files the normal way.
 */
import { $$, html, raw, render } from './dom.js';
import { bytes } from './format.js';
import { t } from './i18n.js';

const ICON = raw('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>');

function describeAccept(accept = '') {
  if (accept.includes('audio') && accept.includes('video')) return t('Images, audio or video');
  if (accept.includes('audio')) return t('Audio files');
  if (accept.includes('video')) return t('Video files');
  if (accept.includes('image')) return t('Images');
  if (accept.includes('csv')) return t('CSV file');
  return t('Any file');
}

function enhance(input) {
  input.dataset.dropzone = 'ready';
  const zone = document.createElement('div');
  zone.className = 'dropzone';
  const info = render(document.createElement('div'), html`${ICON}<b>${t('Drop a file here or click to choose')}</b><small>${describeAccept(input.accept)}</small>`);
  info.className = 'dropzone-info';
  const preview = document.createElement('div');
  preview.className = 'dropzone-file';
  preview.hidden = true;
  input.before(zone);
  zone.append(info, preview, input);

  let objectUrl = '';
  const show = () => {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    const file = input.files?.[0];
    zone.classList.toggle('has-file', Boolean(file));
    info.hidden = Boolean(file);
    preview.hidden = !file;
    if (!file) return;
    objectUrl = URL.createObjectURL(file);
    const extension = (file.name.split('.').pop() || '').toUpperCase().slice(0, 4);
    render(preview, html`
      ${file.type.startsWith('image/') ? html`<img src="${objectUrl}" alt="">` : html`<span class="file-icon">${extension}</span>`}
      <div class="grow">
        <b>${input.files.length > 1 ? t('{n} files', { n: input.files.length }) : file.name}</b>
        <small class="muted">${bytes([...input.files].reduce((n, f) => n + f.size, 0))} · ${t('Click or drop to replace')}</small>
        ${file.type.startsWith('audio/') && input.files.length === 1 ? html`<audio controls src="${objectUrl}"></audio>` : ''}
      </div>`);
  };

  input.addEventListener('change', show);
  zone.addEventListener('dragover', (event) => { event.preventDefault(); zone.classList.add('is-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
  zone.addEventListener('drop', (event) => {
    event.preventDefault();
    zone.classList.remove('is-over');
    const dropped = [...(event.dataTransfer?.files || [])].slice(0, input.multiple ? 100 : 1);
    if (!dropped.length) return;
    const transfer = new DataTransfer();
    for (const file of dropped) transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

export function enhanceFileInputs(root = document) {
  $$('input[type=file]:not([data-dropzone])', root).forEach(enhance);
}

/** Watch the page and dialogs so new forms get drop zones automatically. */
export function watchFileInputs() {
  const observer = new MutationObserver(() => {
    enhanceFileInputs(document.getElementById('page'));
    enhanceFileInputs(document.getElementById('modalRoot'));
  });
  observer.observe(document.body, { childList: true, subtree: true });
}
