/**
 * Lyrics & credits: codes, credits, platform links and lyrics for each release.
 * Private paperwork — nothing here is shown on the website.
 */
import { api } from '../core/api.js';
import { $$, formValues, html, render } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { go, reload } from '../core/router.js';
import { badge, button, empty, formActions, input, pageHeading, panel, select, textarea, toast } from '../core/ui.js';

let releases = [];

const CHECKLIST = [['isrc', 'ISRC'], ['upc', 'UPC'], ['release_date', 'Release date'], ['songwriter', 'Songwriter'], ['spotify_url', 'Spotify'], ['apple_music_url', 'Apple Music']];
const PLATFORM_LINKS = [['spotify_url', 'Spotify'], ['apple_music_url', 'Apple Music'], ['youtube_music_url', 'YouTube Music'], ['soundcloud_url', 'SoundCloud'], ['tidal_url', 'Tidal']];

const chip = (release) => html`
  <button class="release-chip" type="button" data-action="pick" data-id="${release.id}">
    ${release.artwork_url ? html`<img src="${release.artwork_url}" alt="">` : html`<span class="chip-art">L</span>`}${release.title}
  </button>`;

async function load(view, params) {
  const { content = [] } = await api('/api/admin/content');
  releases = content.filter((item) => item.kind === 'release');
  render(view, html`
    ${pageHeading(t('Lyrics & credits'), { intro: t('Private to you. Not shown on the website.') })}
    ${releases.length
      ? html`<div class="release-picker">${releases.map(chip)}</div><div id="releaseEditor"></div>`
      : html`${empty(t('No releases yet'), t('Add a release in My work first.'))}${button(t('My work'), { go: 'work' })}`}`);
  const wanted = releases.find((release) => String(release.id) === params.release) || releases[0];
  if (wanted) await showRelease(view, wanted.id);
}

async function showRelease(view, id) {
  const release = releases.find((item) => String(item.id) === String(id));
  if (!release) return;
  $$('.release-chip', view).forEach((el) => el.classList.toggle('active', el.dataset.id === String(id)));
  const [{ metadata = {} }, { lyrics = '' }] = await Promise.all([
    api(`/api/admin/releases/${id}/metadata`),
    api(`/api/admin/releases/${id}/lyrics`),
  ]);
  const m = metadata;
  render(view.querySelector('#releaseEditor'), html`
    ${panel(release.title, html`
      <div class="checklist">${CHECKLIST.map(([key, label]) => html`<span class="badge ${m[key] ? 'good' : ''}">${t(label)}</span>`)}</div>
      <form id="creditsForm" data-id="${id}">
        <div class="form-grid">
          ${select(t('Release type'), 'release_type', m.release_type || 'single', [['single', t('Single')], ['ep', 'EP'], ['album', t('Album')], ['compilation', t('Compilation')]])}
          ${input(t('Release date'), 'release_date', m.release_date, { type: 'date' })}
          ${input(t('Label'), 'label_name', m.label_name)}
          ${input(t('Genre'), 'genre', m.genre)}
          ${input('UPC / EAN', 'upc', m.upc)}
          ${input('ISRC', 'isrc', m.isrc)}
          ${input(t('Language'), 'language', m.language)}
          ${select(t('Explicit content'), 'explicit', m.explicit || 'no', [['no', t('No')], ['yes', t('Yes')]])}
          ${input(t('Producer'), 'producer', m.producer)}
          ${input(t('Songwriter'), 'songwriter', m.songwriter)}
          ${input(t('Length'), 'duration', m.duration, { placeholder: '3:24' })}
          ${input(t('Copyright line'), 'copyright_line', m.copyright_line, { placeholder: '℗ 2026 LuKa' })}
          ${PLATFORM_LINKS.map(([key, label]) => input(label, key, m[key], { type: 'url', placeholder: 'https://' }))}
          ${textarea(t('Private notes'), 'notes', m.notes)}
        </div>
        ${formActions(button(t('Save'), { type: 'submit', kind: 'primary' }))}
      </form>`, { aside: badge(Number(release.published) ? 'published' : 'draft') })}
    ${panel(t('Lyrics'), html`
      <form id="lyricsForm" data-id="${id}">
        <div class="field"><label class="sr-only" for="lyricsText">${t('Lyrics')}</label>
          <textarea id="lyricsText" name="lyrics" class="lyrics">${lyrics}</textarea></div>
        ${formActions(button(t('Save lyrics'), { type: 'submit', kind: 'primary' }))}
      </form>`)}`);
}

export default {
  id: 'credits',
  title: 'Lyrics & credits',
  group: 'music',
  access: 'workspace',
  icon: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
  load,
  actions: {
    pick: (id) => go('credits', { release: id }),
  },
  forms: {
    creditsForm: async (form) => {
      await api(`/api/admin/releases/${form.dataset.id}/metadata`, { method: 'PUT', body: formValues(form) });
      toast(t('Release info saved'));
      reload();
    },
    lyricsForm: async (form) => {
      await api(`/api/admin/releases/${form.dataset.id}/lyrics`, { method: 'PUT', body: formValues(form) });
      toast(t('Lyrics saved'));
    },
  },
};
