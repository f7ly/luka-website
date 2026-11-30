/**
 * Live preview of unsaved website edits.
 * The open page supplies a draft of settings; the public site opened with
 * `?preview=1` reads it from localStorage and draws itself with those values.
 */
import { $, html, render } from './dom.js';
import { t } from './i18n.js';
import { toast } from './ui.js';

const STORAGE_KEY = 'luka_studio_preview';
let draftSource = null;

function storeDraft() {
  const settings = draftSource?.() || {};
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ at: Date.now(), settings }));
}

export function openPreview(getDraft, { anchor = '' } = {}) {
  draftSource = getDraft;
  try {
    storeDraft();
  } catch {
    toast(t('Your browser blocked the preview storage.'), { error: true });
    return;
  }
  render('#previewRoot', html`
    <div class="preview-drawer" data-close-preview>
      <section class="preview-panel" role="dialog" aria-modal="true" aria-label="${t('Preview')}">
        <div class="preview-bar">
          <b>${t('Preview')}</b>
          <button class="btn small" type="button" data-preview-device="desktop">${t('Computer')}</button>
          <button class="btn small" type="button" data-preview-device="phone">${t('Phone')}</button>
          <button class="btn small" type="button" data-preview-refresh>${t('Refresh')}</button>
          <button class="btn small primary" type="button" data-close-preview>${t('Close')}</button>
          <small>${t('Only you see this preview. Nothing is published until you save.')}</small>
        </div>
        <div class="preview-stage"><iframe title="${t('Website preview')}" src="/?preview=1${anchor}"></iframe></div>
      </section>
    </div>`);
}

export function closePreview() {
  render('#previewRoot', '');
  draftSource = null;
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* nothing stored */ }
}

/** Handles clicks inside the preview drawer; returns true when it handled one. */
export function handlePreviewClick(event) {
  const target = event.target;
  if (target.matches('.preview-drawer') || target.closest('button[data-close-preview]')) {
    closePreview();
    return true;
  }
  const device = target.closest('[data-preview-device]');
  if (device) {
    $('#previewRoot .preview-stage').classList.toggle('is-phone', device.dataset.previewDevice === 'phone');
    return true;
  }
  if (target.closest('[data-preview-refresh]')) {
    storeDraft();
    const frame = $('#previewRoot iframe');
    frame.src = frame.src;
    return true;
  }
  return false;
}
