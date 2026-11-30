/**
 * YouTube: connect the channel once, then upload videos straight to it.
 * Large files go up in 8 MB pieces (YouTube resumable upload), so a dropped
 * connection only loses the current piece.
 */
import { api } from '../core/api.js';
import { $, fileOf, html, render } from '../core/dom.js';
import { bytes } from '../core/format.js';
import { t } from '../core/i18n.js';
import { reload } from '../core/router.js';
import { badge, button, confirmAction, fileInput, formActions, input, notice, pageHeading, panel, select, textarea, toast, toggle } from '../core/ui.js';

const CHUNK_SIZE = 8 * 1024 * 1024;

async function load(view) {
  const status = await api('/api/admin/youtube/status');
  render(view, html`
    ${pageHeading(t('YouTube'), { actions: html`<a class="btn" href="https://studio.youtube.com/" target="_blank" rel="noopener">${t('Open YouTube Studio')}</a>` })}
    ${panel(t('Channel'), html`
      <div class="list-row">
        <div class="grow"><b>${status.channelTitle || t('No channel connected')}</b>
          <small>${status.channelId || t('Sign in with the Google account that owns your channel.')}</small></div>
        ${status.connected
          ? button(t('Disconnect'), { action: 'disconnect', kind: 'danger' })
          : button(t('Connect YouTube'), { action: 'connect', kind: 'primary' })}
      </div>
      ${status.configured ? '' : notice(t('Connecting needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the Cloudflare Worker settings.'))}`,
      { aside: badge(status.connected ? 'connected' : 'disconnected') })}
    ${status.connected ? panel(t('Upload a video'), html`
      <form id="videoForm">
        <div class="form-grid">
          ${input(t('Title'), 'title', '', { required: true })}
          ${select(t('Who can see it'), 'privacyStatus', 'private', [['private', t('Private')], ['unlisted', t('Unlisted')], ['public', t('Public')]])}
          ${textarea(t('Description'), 'description')}
          ${input(t('Tags (separate with commas)'), 'tags')}
          ${input(t('Category number'), 'categoryId', '10', { type: 'number', hint: t('10 is Music.') })}
          ${input(t('Publish at (optional)'), 'publishAt', '', { type: 'datetime-local', hint: t('Scheduled videos stay private until then.') })}
          ${fileInput(t('Video file'), 'video', 'video/*', { required: true })}
          <div class="field wide">${toggle('madeForKids', t('Made for kids'), '', false)}</div>
        </div>
        <div class="progress"><i id="videoProgress"></i></div>
        <p class="muted" id="videoStatus" role="status"></p>
        ${formActions(button(t('Upload to YouTube'), { type: 'submit', kind: 'primary' }))}
      </form>`) : ''}`);
}

/** Sends one byte range; resolves { done, data }. */
function sendChunk(session, file, start, end, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', session.uploadUrl, true);
    xhr.timeout = 180_000;
    xhr.setRequestHeader('Authorization', `Bearer ${session.accessToken}`);
    xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
    xhr.setRequestHeader('Content-Range', `bytes ${start}-${end}/${file.size}`);
    xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress((start + event.loaded) / file.size); };
    xhr.onload = () => {
      if (xhr.status === 308) return resolve({ done: false });
      if (xhr.status === 200 || xhr.status === 201) {
        let data = {};
        try { data = JSON.parse(xhr.responseText || '{}'); } catch { /* empty body */ }
        return resolve({ done: true, data });
      }
      return reject(new Error(`${t('YouTube rejected the upload ({status}).', { status: xhr.status })} ${String(xhr.responseText || '').slice(0, 240)}`));
    };
    xhr.onerror = () => reject(new Error(t('The connection dropped during the upload.')));
    xhr.ontimeout = () => reject(new Error(t('The upload took too long. Try again.')));
    xhr.send(file.slice(start, end + 1));
  });
}

async function uploadVideo(form) {
  const file = fileOf(form, 'video');
  if (!file || !file.size) throw new Error(t('Choose a video file first.'));
  const title = form.elements.title.value.trim();
  if (!title) throw new Error(t('Add a title for the video.'));

  const scheduled = form.elements.publishAt.value;
  const metadata = {
    title,
    description: form.elements.description.value,
    tags: form.elements.tags.value.split(',').map((tag) => tag.trim()).filter(Boolean).slice(0, 30),
    categoryId: form.elements.categoryId.value || '10',
    privacyStatus: scheduled ? 'private' : form.elements.privacyStatus.value,
    madeForKids: form.elements.madeForKids.checked,
  };
  if (scheduled) {
    const when = new Date(scheduled);
    if (Number.isNaN(when.getTime()) || when <= new Date()) throw new Error(t('The publish time must be in the future.'));
    metadata.publishAt = when.toISOString();
  }

  const status = $('#videoStatus');
  const progress = $('#videoProgress');
  status.textContent = t('Preparing the upload…');
  const session = await api('/api/admin/youtube/upload-session', { method: 'POST', body: { size: file.size, mimeType: file.type || 'video/mp4', metadata } });

  let start = 0;
  let result = { done: false };
  while (start < file.size && !result.done) {
    const end = Math.min(start + CHUNK_SIZE, file.size) - 1;
    status.textContent = t('Uploading {done} of {total}…', { done: bytes(start), total: bytes(file.size) });
    result = await sendChunk(session, file, start, end, (p) => { progress.style.width = `${Math.round(p * 100)}%`; });
    start = end + 1;
  }
  if (!result.done) throw new Error(t('YouTube did not confirm the upload.'));

  progress.style.width = '100%';
  toast(t('Video uploaded to YouTube'));
  render(status, html`${t('Upload complete')}${result.data.id
    ? html` · <a href="https://www.youtube.com/watch?v=${result.data.id}" target="_blank" rel="noopener">${t('Open the video')}</a>` : ''}`);
  form.reset();
}

export default {
  id: 'youtube',
  title: 'YouTube',
  group: 'growth',
  access: 'workspace',
  icon: '<rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="m10 9 5 3-5 3z"/>',
  load,
  actions: {
    connect: async () => {
      const { url } = await api('/api/admin/youtube/connect');
      if (!url) throw new Error(t('Google did not return a sign-in address.'));
      location.href = url;
    },
    disconnect: async () => {
      if (!(await confirmAction(t('Disconnect the YouTube channel?'), { danger: true }))) return;
      await api('/api/admin/youtube/disconnect', { method: 'POST' });
      toast(t('YouTube disconnected'));
      reload();
    },
  },
  forms: { videoForm: uploadVideo },
};
