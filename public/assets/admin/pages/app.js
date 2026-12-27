/**
 * The iPhone app: a live preview, its own songs and artists, what the home
 * screen shows, the listeners who signed up, and alerts.
 * The app's content is separate from the website's Player.
 */
import { sortArtistLinks } from '../core/artist-links.js';
import { api, uploadFile } from '../core/api.js';
import { requireSquareCrop } from '../core/cropper.js';
import { $, fileOf, formValues, html, raw, render } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { go, reload } from '../core/router.js';
import { can, role } from '../core/session.js';
import { button, cancelButton, closeModal, confirmAction, empty, fileInput, formActions, input, kpi, kpis, notice, openModal, pageHeading, panel, segmented, select, statusLine, table, textarea, thumb, toast, toggle } from '../core/ui.js';
import { rowButton } from './shared/row-buttons.js';
import { matchFiles } from './shared/song-match.js';
import { openWords } from './shared/song-words.js';

// The app as it runs in any browser (the same build the phones get).
const SRC = 'https://app.lukahere.com/';
const TABS = [['preview', 'Preview'], ['content', 'Content'], ['artists', 'Artists'], ['home', 'Home screen'], ['listeners', 'Users'], ['waves', 'Waves'], ['audio', 'Audio files'], ['alerts', 'Alerts']];
const KINDS = [['frequency', 'Frequency'], ['audio', 'Song'], ['video', 'Video']];
const AUDIO_TYPES = 'audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac,.aiff,.aif';
const fileName = (url) => String(url || '').split('/').pop().split('?')[0];
const SECTIONS = [
  ['recent', 'Recently played', 'The songs each user played last'],
  ['today', 'Made for today', 'A new mix of your songs every day'],
  ['frequency', 'Frequencies', 'Everything in Frequencies'],
  ['audio', 'Songs', 'Everything in Songs'],
  ['exclusives', 'Exclusives', 'Your videos'],
  ['artist', 'Artists', 'Round pictures that open each artist page'],
];

let settings = {};
let config = {};
let artists = [];
let tracks = [];
let missingTables = false;

/** Artists and tracks of the app. The tables may not exist until the SQL file runs. */
async function loadCatalog(artistId) {
  try {
    ({ artists = [] } = await api('/api/admin/app/artists'));
    ({ tracks = [] } = await api('/api/admin/app/tracks' + (artistId ? '?artist=' + artistId : '')));
    missingTables = false;
  } catch {
    artists = []; tracks = []; missingTables = true;
  }
}

const setupNotice = () => notice(t('The app tables are not set up yet. Run the app SQL files in Supabase.'), { error: true });
const artistName = (id) => artists.find((a) => String(a.id) === String(id))?.name || '';

function readConfig() {
  try { config = JSON.parse(settings.app_config || '{}') || {}; } catch { config = {}; }
  const saved = Array.isArray(config.sections) ? config.sections.filter((s) => SECTIONS.some(([id]) => id === s?.id)) : [];
  const missing = SECTIONS.filter(([id]) => !saved.some((s) => s.id === id)).map(([id]) => ({ id, on: true }));
  config.sections = [...saved, ...missing];
}

async function saveConfig(next) {
  await api('/api/admin/settings', { method: 'PUT', body: { app_config: JSON.stringify(next) } });
}

const tabs = (current) => html`
  <div class="segmented segmented-tabs" role="tablist">
    ${TABS.map(([key, label]) => html`<button class="seg" type="button" role="tab" aria-selected="${key === current}" data-action="tab" data-id="${key}">${t(label)}</button>`)}
  </div>`;

function previewTab() {
  return html`
    <div class="phone-stage">
      <div class="phone"><iframe id="appPreview" src="${SRC}" title="${t('App')}" loading="lazy"></iframe></div>
    </div>`;
}

async function homeTab() {
  const songs = tracks.filter((item) => Number(item.published) && item.kind !== 'video');
  const byId = Object.fromEntries(SECTIONS.map((s) => [s[0], s]));
  return html`
    <form id="appHomeForm">
      <div class="grid two align-start">
        ${panel(t('Top of the home screen'), html`
          <div class="form-grid">
            ${select(t('Big card'), 'featured_id', String(config.featured_id || ''), [['', t('The newest song')], ...songs.map((song) => [String(song.id), song.title])], { wide: true })}
            ${input(t('Greeting in Arabic'), 'greeting_ar', config.greeting_ar || '', { placeholder: 'مساء الخير', wide: true })}
            ${input(t('Greeting in English'), 'greeting_en', config.greeting_en || '', { placeholder: 'Good evening', wide: true })}
            ${textarea(t('Note on the home screen'), 'notice', config.notice || '', { rows: 2, hint: t('Shows in a glass box under the greeting. Leave empty to hide it.') })}
          </div>`, { note: t('Empty greetings use “Good morning” or “Good evening” by the time of day.') })}
        ${panel(t('Sections'), html`
          <p class="muted list-note">${t('Turn sections on or off and move them up or down.')}</p>
          <ul class="media-list">
            ${config.sections.map((section, i) => html`
              <li class="media-row">
                <div class="media-info grow">${toggle('section_' + section.id, t(byId[section.id][1]), t(byId[section.id][2]), section.on)}</div>
                <div class="media-actions">
                  <button class="row-btn" type="button" data-action="move-up" data-id="${i}" aria-label="${t('Move up')}" ${i === 0 ? 'disabled' : ''}>↑</button>
                  <button class="row-btn" type="button" data-action="move-down" data-id="${i}" aria-label="${t('Move down')}" ${i === config.sections.length - 1 ? 'disabled' : ''}>↓</button>
                </div>
              </li>`)}
          </ul>`)}
      </div>
      ${formActions(button(t('Save'), { type: 'submit', kind: 'primary' }))}
    </form>`;
}

let listeners = [];

// LuKa Waves: reported waves first (newest report on top), then the latest waves. Remove takes a wave
// down everywhere; Keep closes its reports.
async function wavesTab() {
  let data;
  let safety = { stories: [], comments: [], log: [], week: {} };
  try { [data, safety] = await Promise.all([api('/api/admin/app/waves'), api('/api/admin/app/safety').catch(() => safety)]); }
  catch (error) { return notice(error.message || t('Could not load waves.'), { error: true }); }
  const manager = can('managers');
  const card = (w) => html`
    <tr>
      <td class="start">
        <a href="${w.video}" target="_blank" rel="noopener" style="display:inline-flex;gap:10px;align-items:center">
          ${w.poster ? html`<img src="${w.poster}" alt="" style="width:44px;height:58px;border-radius:6px;object-fit:cover">` : html`<span style="width:44px;height:58px;border-radius:6px;background:#222;display:inline-block"></span>`}
          <span><b>${w.author}</b><br><span class="muted">${w.caption || '—'}</span></span>
        </a>
      </td>
      <td>${w.status === 'live' ? t('Published') : w.status === 'removed' ? t('Removed') : t('Hidden')}</td>
      <td>${String(w.views)} / ${String(w.likes)}</td>
      <td>${w.reports ? html`<span class="badge danger">${String(w.reports)}</span> <span class="muted">${rules(w.reasons)}</span>` : '—'}</td>
      <td>${manager ? html`${w.status === 'live' ? rowButton('wave-remove', w.id, t('Remove'), 'danger') : rowButton('wave-restore', w.id, t('Restore'))} ${w.reports ? rowButton('wave-keep', w.id, t('Keep')) : ''}` : ''}</td>
    </tr>`;
  const RULE = { nudity: 'Nudity or sexual content', minors: 'Safety of children', gore: 'Violence or self-harm', hate: 'Hate or extremism', danger: 'Weapons or threats', drugs: 'Drugs', harass: 'Insults', person: 'By a person' };
  const rules = (text) => String(text || '').replace(/auto\??:? ?/g, '').split(/[,،]\s*/).filter(Boolean).map((k) => (RULE[k] ? t(RULE[k]) : k)).join('، ') || '—';
  const RESULT = { down: 'Removed', held: 'Waiting for review', failed: 'Not looked at', cleared: 'Put back' };
  const pic = (src) => (src ? html`<img src="${src}" alt="" style="width:44px;height:58px;border-radius:6px;object-fit:cover">` : html`<span style="width:44px;height:58px;border-radius:6px;background:#222;display:inline-block"></span>`);
  const act = (kind, id) => (manager ? html`${rowButton(kind + '-down', id, t('Remove'), 'danger')} ${rowButton(kind + '-fine', id, t('Keep'))}` : '');
  const storyRow = (s) => html`<tr><td class="start"><a href="${s.media}" target="_blank" rel="noopener" style="display:inline-flex;gap:10px;align-items:center">${pic(s.poster)}<span><b>${s.author}</b><br><span class="muted">${s.caption || '—'}</span></span></a></td><td>${s.status === 'review' ? t('Waiting for review') : t('Published')}</td><td>${rules(s.why)}</td><td>${act('story', s.id)}</td></tr>`;
  const commentRow = (c) => html`<tr><td class="start"><b>${c.author}</b><br><span class="muted">${c.body || (c.media ? '📷' : '🎤')}</span></td><td>${rules(c.why)}</td><td>${act('comment', c.id)}</td></tr>`;
  const logRow = (l) => html`<tr><td class="start"><b>${l.author || '—'}</b></td><td>${t({ wave: 'Wave', story: 'Story', comment: 'Comment', cover: 'Cover', profile: 'Profile' }[l.kind] || l.kind)}</td><td>${t(RESULT[l.result] || l.result)}</td><td>${rules(l.rules)}</td><td dir="ltr">${Object.values(l.scores || {}).length ? Math.round(Math.max(...Object.values(l.scores)) * 100) + '%' : '—'}</td><td>${new Date(l.at).toLocaleString('ar-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' })}</td></tr>`;
  const appeals = safety.appeals || [];
  const appealRow = (a) => html`<tr><td class="start"><a href="${a.media}" target="_blank" rel="noopener" style="display:inline-flex;gap:10px;align-items:center">${pic(a.poster)}<span><b>${a.author}</b><br><span class="muted">${a.caption || '—'}</span></span></a></td><td class="start">${a.words || '—'}</td><td>${rules(a.why)}</td><td>${manager ? html`${rowButton('appeal-yes', a.id, t('Put back'))} ${rowButton('appeal-no', a.id, t('Keep it down'), 'danger')}` : ''}</td></tr>`;
  const waitingStories = safety.stories || [], saidComments = safety.comments || [], week = safety.week || {};
  const reported = (data.waves || []).filter((w) => w.reports);
  const rest = (data.waves || []).filter((w) => !w.reports);
  const head = [t('Wave'), t('Status'), t('Views / likes'), t('Reports'), ''];
  return html`
    ${kpis([
      kpi(t('Waves'), String(data.total || 0)),
      kpi(t('Waiting for review'), String(reported.length + waitingStories.length + saidComments.length + appeals.length)),
      kpi(t('Checked this week'), String(week.looked || 0)),
      kpi(t('Taken down this week'), String(week.down || 0)),
      kpi(t('Not looked at'), String(week.failed || 0)),
    ])}
    ${appeals.length ? panel(t('Appeals'), table([t('Wave'), t('What they say'), t('Reason'), ''], appeals.map(appealRow))) : ''}
    ${panel(t('Reported'), reported.length ? table(head, reported.map(card)) : empty(t('No reports. All good.')))}
    ${waitingStories.length ? panel(t('Stories'), table([t('Story'), t('Status'), t('Reason'), ''], waitingStories.map(storyRow))) : ''}
    ${saidComments.length ? panel(t('Comments'), table([t('Comment'), t('Reason'), ''], saidComments.map(commentRow))) : ''}
    ${(safety.log || []).length ? panel(t('What the checks did'), table([t('Name'), '', t('Status'), t('Reason'), t('How sure'), t('Date')], safety.log.map(logRow))) : ''}
    ${panel(t('Latest waves'), rest.length ? table(head, rest.map(card)) : empty(t('No waves yet.')))}`;
}

async function listenersTab() {
  let data;
  try { data = await api('/api/admin/app/listeners'); }
  catch (error) { return notice(error.message || t('The app tables are not set up yet. Run the app SQL file in Supabase.'), { error: true }); }
  const manager = can('managers');
  listeners = data.listeners || [];
  const rows = listeners.map((person) => html`
    <tr>
      <td class="start">
        <span style="display:inline-flex;align-items:center;gap:8px">
          ${person.avatar_url ? html`<img src="${person.avatar_url}" alt="" style="width:28px;height:28px;border-radius:50%;object-fit:cover">` : ''}
          <b>${person.name}</b>${Number(person.verified) === 4 ? html` <img src="/assets/brand/official-dark.svg" alt="" width="17" height="17"> <span class="badge">Official</span>` : Number(person.verified) ? html` <span class="badge good">${t('Verified')}</span>` : ''}${person.special ? html` <span class="badge">${t('Special Access')}</span>` : ''}
        </span>
      </td>
      <td dir="ltr" class="start">${person.email.endsWith('@apple.lukahere') ? t('Apple account') : person.email}</td>
      <td>${new Date(person.created_at).toLocaleDateString('ar-u-nu-latn')}</td>
      <td>${manager ? html`${rowButton('edit-listener', person.id, t('Edit'))} ${rowButton('remove', person.id, t('Delete'), 'danger')}` : ''}</td>
    </tr>`);
  return html`
    ${kpis([
      kpi(t('Users with an account'), String((data.listeners || []).length)),
      kpi(t('Phones with alerts on'), String(data.devices || 0)),
      kpi(t('Playlists made'), String(data.playlists || 0)),
      kpi(t('Likes'), String(Object.values(data.likes || {}).reduce((a, b) => a + b, 0))),
    ])}
    ${panel(t('Users'), rows.length ? table([t('Name'), t('Email'), t('Joined'), ''], rows) : empty(t('No one has signed up in the app yet.')))}`;
}

// Edit a listener: their name, picture, and the blue badge next to their name in the app.
function openListenerForm(person) {
  if (!person) return;
  openModal(t('Edit user'), html`
    <form id="appListenerForm" data-id="${person.id}" novalidate>
      <div class="form-grid">
        ${input(t('Name'), 'name', person.name || '', { wide: true })}
        ${input(t('Username'), 'username', person.username || '', { placeholder: '@username', hint: t('Their @username in the app. Anything you write is allowed here; if someone else has it, you\'re asked first.') })}
        <input type="hidden" name="avatar_url" value="${person.avatar_url || ''}">
        ${fileInput(t('Photo'), 'avatar_file', 'image/*', { compact: true, hint: person.avatar_url ? t('Leave empty to keep the current photo.') : '' })}
        ${person.avatar_url ? toggle('remove_avatar', t('Remove the photo'), t('Shows the first letter of the name instead.'), false) : ''}
        ${Number(person.verified) === 4 ? '' : toggle('verified', t('Verified user'), t('Shows the blue badge next to their name in the app.'), Number(person.verified))}
        ${role() === 'owner' && Number(person.verified) !== 4 ? toggle('special', t('Special Access'), t('A label under their name, and a black badge.'), Boolean(person.special)) : ''}
        ${role() === 'owner' && person.special ? html`
          ${toggle('can_ban', t('May ban accounts'), t('From the menu on a profile. Ten a day; the owner has no limit.'), person.special.can_ban)}
          ${toggle('can_verify', t('May give the blue badge'), '', person.special.can_verify)}
          ${toggle('can_label', t('May give the Artist label'), '', person.special.can_label)}` : ''}
      </div>
      ${statusLine()}
      ${formActions(cancelButton(), button(t('Save'), { type: 'submit', kind: 'primary' }))}
    </form>`);
}

async function saveListener(form) {
  const status = form.querySelector('[data-status]');
  const values = formValues(form);
  const record = { name: String(values.name || '').trim(), verified: form.elements.verified?.checked ? 1 : 0, avatar_url: form.elements.remove_avatar?.checked ? '' : values.avatar_url };
  if (!record.name) throw new Error(t('Write a name.'));
  const photo = fileOf(form, 'avatar_file');
  if (photo) { status.textContent = t('Uploading photo…'); record.avatar_url = (await uploadFile(photo)).url; }
  record.username = String(values.username || '');
  const result = await api('/api/admin/app/listeners/' + form.dataset.id, { method: 'PATCH', body: record });
  const person = listeners.find((p) => String(p.id) === String(form.dataset.id));
  const special = form.elements.special;
  if (special && special.checked !== Boolean(person?.special)) await api(`/api/admin/app/listeners/${form.dataset.id}/special`, { method: special.checked ? 'PUT' : 'DELETE' });
  const powers = {};
  if (special?.checked && person?.special) for (const p of ['ban', 'verify', 'label']) { const el = form.elements['can_' + p]; if (el && el.checked !== Boolean(person.special['can_' + p])) powers[p] = el.checked; }
  if (Object.keys(powers).length) await api(`/api/admin/app/listeners/${form.dataset.id}/powers`, { method: 'PATCH', body: powers });
  // Someone else has that @username: ask, then take it (they get a new one).
  if (result.taken) {
    const handle = record.username.trim().replace(/^@+/, '');
    const who = result.taken.name + ' (@' + result.taken.username + ')';
    if (await confirmAction(t('@{u} belongs to {who}. Take it? They get a new username.', { u: handle, who }), { label: t('Take it') })) {
      await api('/api/admin/app/listeners/' + form.dataset.id, { method: 'PATCH', body: { username: handle, take: true } });
    } else toast(t('The username was not changed.'));
  }
  closeModal();
  toast(t('Saved'));
  reload();
}

// Audio files: each YouTube frequency gets its own sound file so the iPhone plays it natively.
// Artist by artist: what is done, waiting or failed, and buttons to act on one artist.
let audioArtists = [];
const pct = (a) => (a.total ? Math.round((a.done / a.total) * 100) : 0);
const media = (url) => (String(url || '').startsWith('/media/') ? url : '');

function audioState(a) {
  // Nothing left to pull (live streams and blocked videos are removed, not waiting): complete.
  if (a.total && !a.waiting && !a.failed) return html`<span class="badge good">${t('Complete')}</span>`;
  if (!Number(a.audio_ok)) return html`<span class="badge">${t('Pulling off')}</span>`;
  if (a.failed) return html`<span class="badge bad">${t('{n} failed', { n: a.failed })}</span>`;
  if (a.audio_priority) return html`<span class="badge live">${t('Pulled first')}</span>`;
  if (a.waiting) return html`<span class="badge warn">${t('{n} waiting', { n: a.waiting })}</span>`;
  return html`<span class="badge">${t('No songs yet')}</span>`;
}

async function audioTab() {
  if (missingTables) return setupNotice();
  const data = await api('/api/admin/app/audio');
  audioArtists = data.artists || [];
  const owner = role() === 'owner';
  const rows = audioArtists.map((a) => html`
    <li class="media-row audio-row">
      ${thumb(a.avatar_url, (a.name || '?').slice(0, 1))}
      <div class="media-info grow">
        <b>${a.name || t('Untitled')}</b>
        <div class="progress" style="margin:8px 0 6px;max-width:420px"><i style="width:${pct(a)}%"></i></div>
        <small>${t('{done} of {total} ready', { done: a.done, total: a.total })} · ${pct(a)}%${a.hidden ? html` · ${t('{n} hidden', { n: a.hidden })}` : ''}</small>
      </div>
      ${audioState(a)}
      ${Number(a.published) ? '' : html`<span class="badge">${t('Hidden from the app')}</span>`}
      <div class="media-actions">${button(t('Manage'), { action: 'audio-artist', id: a.id })}</div>
    </li>`);
  return html`
    ${kpis([
      kpi(t('With their own audio'), data.done + ' / ' + data.total),
      kpi(t('Waiting'), String(data.waiting || 0)),
      kpi(t('Failed'), String(data.failed || 0)),
      kpi(t('Artists complete'), String(audioArtists.filter((a) => a.total && !a.waiting && !a.failed).length) + ' / ' + audioArtists.length),
    ])}
    ${data.signInExpiredAt ? notice(t('The YouTube sign-in ran out on {d}. Pulling is stopped until you save new cookies below. No song lost its tries.', { d: new Date(data.signInExpiredAt).toLocaleString() }), { error: true }) : ''}
    ${can('managers') ? importPanel() : ''}
    ${panel(t('Artists'), rows.length ? html`<ul class="media-list">${rows}</ul>` : empty(t('No artists yet.')), {
      note: t('The puller runs every hour, one artist at a time: whoever has the fewest songs left goes first. Finished artists are never touched again.'),
      aside: button(t('Refresh'), { action: 'audio-refresh' }),
    })}
    ${panel(t('YouTube sign-in for pulling audio'), owner ? html`
      <form id="appCookiesForm">
        <p><span class="badge ${data.signInExpiredAt ? 'bad' : data.cookiesAt ? 'good' : 'warn'}">${data.signInExpiredAt ? t('Ran out') + ' · ' : ''}${data.cookiesAt ? t('Saved {d}', { d: new Date(data.cookiesAt).toLocaleString() }) : t('Not added yet')}</span></p>
        <div class="form-grid">
          ${textarea(t('cookies.txt from YouTube'), 'cookies', '', { rows: 6, placeholder: '# Netscape HTTP Cookie File', wide: true })}
        </div>
        ${formActions(button(t('Save'), { type: 'submit', kind: 'primary' }))}
      </form>` : notice(t('Only the owner can do this.')), { note: t('Use a second YouTube account, not your main one. The file is kept on the server and is never shown again.') })}`;
}

// Your own files: many at once from the phone, or links to them. Each finds its song by name; you
// check the pairs, then they go in.
let bringing = [];
let missingSongs = [];
function importPanel() {
  return panel(t('Bring in your own files'), html`
    <div class="form-grid">
      ${fileInput(t('Choose files (as many as you like)'), 'own_files', AUDIO_TYPES + ',video/mp4,video/quicktime,.mp4,.mov', { multiple: true })}
      ${textarea(t('Or paste links, one on each line'), 'own_links', '', { rows: 3, placeholder: 'https://drive.google.com/file/d/…', wide: true })}
    </div>
    ${formActions(button(t('Find their songs'), { action: 'own-find', kind: 'primary' }))}
    <div id="ownFiles"></div>`, { note: t('Sound files, or a video (its sound is what plays). Google Drive, Dropbox, OneDrive or the file’s own link, open to anyone with it. 48 MB at most each. Only music you own or have permission for.') });
}
function paintBringing() {
  const box = document.getElementById('ownFiles');
  if (!box) return;
  const ready = bringing.filter((x) => x.songId && x.state !== 'done').length;
  render(box, bringing.length ? html`
    <ul class="media-list" style="margin-top:14px">
      ${bringing.map((x, i) => html`
        <li class="media-row" style="flex-wrap:wrap">
          <div class="media-info" style="flex:1 1 100%"><b dir="auto">${x.name}</b><small>${x.note || ''}</small></div>
          <select data-own="${i}" aria-label="${t('Song')}" style="flex:1 1 0;min-width:0;height:40px;border-radius:12px;padding:0 10px;font-size:16px" ${x.state === 'done' || x.state === 'busy' ? raw('disabled') : ''}>
            <option value="">${t('Not one of these')}</option>
            ${missingSongs.map((s) => html`<option value="${s.id}" ${String(s.id) === String(x.songId) ? raw('selected') : ''}>${s.title} · ${String(s.artist).split('|')[0].trim()}</option>`)}
          </select>
          <span class="badge ${x.state === 'done' ? 'good' : x.state === 'failed' ? 'bad' : x.songId && x.sure ? 'good' : 'warn'}">${x.state === 'done' ? t('Ready') : x.state === 'failed' ? t('Failed') : x.state === 'busy' ? x.progress || '…' : x.songId ? (x.sure ? t('Found') : t('Check it')) : t('Pick the song')}</span>
        </li>`)}
    </ul>
    ${ready ? formActions(button(t('Bring in {n}', { n: ready }), { action: 'own-save', kind: 'primary' })) : ''}` : '');
  box.querySelectorAll('[data-own]').forEach((el) => { el.onchange = () => {
    const at = Number(el.dataset.own); const id = Number(el.value) || null;
    // One file for each song.
    if (id) bringing.forEach((x, i) => { if (i !== at && x.songId === id && x.state !== 'done') x.songId = null; });
    bringing[at].songId = id; bringing[at].sure = true; paintBringing();
  }; });
}

let audioOpen = null;
let audioTracks = [];
let audioFilter = 'all';

function trackState(x) {
  if (media(x.media_url)) return html`<span class="badge good">${t('Ready')}</span>`;
  if (!Number(x.published)) return html`<span class="badge">${t('Hidden')}</span>`;
  if (Number(x.audio_tries) >= 3) return html`<span class="badge bad">${t('Failed')}</span>`;
  if (Number(x.audio_tries) > 0) return html`<span class="badge warn">${t('Tried {n} times', { n: x.audio_tries })}</span>`;
  return html`<span class="badge warn">${t('Waiting')}</span>`;
}

function audioModalBody() {
  const a = audioArtists.find((x) => String(x.id) === String(audioOpen)) || {};
  const manager = can('managers');
  const shown = audioTracks.filter((x) => audioFilter === 'all' ? true
    : audioFilter === 'ready' ? media(x.media_url)
    : audioFilter === 'failed' ? !media(x.media_url) && Number(x.audio_tries) >= 3
    : !media(x.media_url) && Number(x.audio_tries) < 3);
  const count = (f) => audioTracks.filter((x) => f === 'ready' ? media(x.media_url) : f === 'failed' ? !media(x.media_url) && Number(x.audio_tries) >= 3 : !media(x.media_url) && Number(x.audio_tries) < 3).length;
  return html`
    <div class="audio-manage">
      <div class="progress" style="margin:0 0 8px"><i style="width:${pct(a)}%"></i></div>
      <p class="muted">${t('{done} of {total} ready', { done: a.done, total: a.total })} · ${pct(a)}% ${audioState(a)}</p>
      ${manager ? html`
        <div class="form-actions" style="justify-content:flex-start;flex-wrap:wrap;gap:8px;margin:12px 0 18px">
          ${button(a.audio_priority ? t('Stop pulling first') : t('Pull this artist first'), { action: 'audio-priority', id: a.id, kind: a.audio_priority ? '' : 'primary' })}
          ${button(t('Check the files'), { action: 'audio-verify', id: a.id })}
          ${button(t('Get new songs from YouTube'), { action: 'audio-sync', id: a.id })}
          ${a.failed ? button(t('Try the failed ones again'), { action: 'audio-retry', id: a.id }) : ''}
          ${button(Number(a.published) ? t('Hide from the app') : t('Show in the app'), { action: 'audio-publish', id: a.id })}
          ${button(t('Permission record'), { action: 'permits', id: a.id })}
          ${button(Number(a.audio_ok) ? t('Turn pulling off') : t('Turn pulling on'), { action: 'audio-toggle', id: a.id })}
          ${a.done ? button(t('Delete the audio files'), { action: 'audio-delete-files', id: a.id, kind: 'danger' }) : ''}
        </div>` : ''}
      <div class="segmented" role="tablist" style="margin-bottom:10px">
        ${[['all', t('All') + ` (${audioTracks.length})`], ['ready', t('Ready') + ` (${count('ready')})`], ['waiting', t('Waiting') + ` (${count('waiting')})`], ['failed', t('Failed') + ` (${count('failed')})`]].map(([key, label]) => html`
          <button class="seg" type="button" aria-selected="${key === audioFilter}" data-action="audio-filter" data-id="${key}">${label}</button>`)}
      </div>
      ${shown.length ? html`<ul class="media-list" style="max-height:52vh;overflow:auto">
        ${shown.slice(0, 300).map((x) => html`
          <li class="media-row" style="flex-wrap:wrap">
            ${thumb(x.artwork_url, '♫')}
            <div class="media-info grow">
              <b>${x.title || t('Untitled')}</b>
              <small>${x.released_at ? new Date(x.released_at).toLocaleDateString('ar-u-nu-latn') : ''}${x.audio_error && !media(x.media_url) ? html` · <span dir="auto">${x.audio_error}</span>` : ''}</small>
              ${media(x.media_url) ? html`<audio controls preload="none" src="${x.media_url}" style="width:100%;max-width:320px;height:32px;margin-top:6px"></audio>` : ''}
            </div>
            ${trackState(x)}
            ${manager ? html`<div class="media-actions">
              ${!media(x.media_url) && Number(x.audio_tries) > 0 ? button(t('Try again'), { action: 'audio-track-retry', id: x.id }) : ''}
              ${String(x.media_url || '').startsWith('/media/audio/') ? button(t('Delete the file'), { action: 'audio-track-delete', id: x.id, kind: 'danger' }) : ''}
            </div>` : ''}
          </li>`)}
      </ul>${shown.length > 300 ? html`<p class="muted">${t('Showing the first 300.')}</p>` : ''}` : empty(t('Nothing here.'))}
    </div>`;
}

async function openAudioArtist(id) {
  audioOpen = id;
  audioFilter = 'all';
  const a = audioArtists.find((x) => String(x.id) === String(id));
  openModal(a?.name || t('Artist'), html`<div id="audioModalBody"><p class="muted">${t('Loading…')}</p></div>`);
  ({ tracks: audioTracks = [] } = await api(`/api/admin/app/audio/artists/${id}`));
  paintAudioModal();
}

function paintAudioModal() {
  const box = document.getElementById('audioModalBody');
  if (box) render(box, audioModalBody());
}

// After an action: fresh numbers for the list and the open artist.
async function refreshAudio() {
  const data = await api('/api/admin/app/audio');
  audioArtists = data.artists || [];
  if (audioOpen) ({ tracks: audioTracks = [] } = await api(`/api/admin/app/audio/artists/${audioOpen}`));
  paintAudioModal();
  const tab = document.querySelector('.app-tab');
  if (tab && currentTabName() === 'audio') render(tab, await audioTab());
}
const currentTabName = () => document.querySelector('.segmented-tabs .seg[aria-selected="true"]')?.dataset.id || '';

async function alertsTab() {
  const songs = tracks.filter((item) => Number(item.published) && item.kind !== 'video');
  if (!can('managers')) return notice(t('Only the owner or an admin can send alerts.'));
  return panel(t('Send an alert'), html`
    <form id="appAlertForm">
      <div class="form-grid">
        ${input(t('Title'), 'title', 'LuKaWaves', { wide: true })}
        ${textarea(t('Message'), 'body', '', { rows: 3, placeholder: 'نزل تردد جديد، اسمعه الحين' })}
        ${select(t('Opens this song when tapped'), 'itemId', '', [['', t('Just open the app')], ...songs.map((song) => [String(song.id), song.title])], { wide: true })}
      </div>
      ${formActions(button(t('Send to everyone'), { type: 'submit', kind: 'primary' }))}
    </form>`, { note: t('Publishing a song or frequency in the app sends an alert on its own.') });
}


/* ---------- Content: the app's own songs, frequencies and videos ---------- */

const trackRow = (item, { showArtist = true } = {}) => html`
  <li class="media-row">
    ${thumb(item.artwork_url, '♫')}
    <div class="media-info">
      <b>${item.title || t('Untitled')}</b>
      <small>
        ${t(KINDS.find(([k]) => k === item.kind)?.[1] || 'Frequency')}
        ${showArtist && artistName(item.artist_id) ? html` · ${artistName(item.artist_id)}` : ''}
        · ${item.media_url ? fileName(item.media_url) : item.youtube_id ? t('Plays from YouTube') : html`<span class="badge warn">${t('Needs a file')}</span>`}
      </small>
    </div>
    <span class="badge ${Number(item.published) ? 'good' : ''}">${Number(item.published) ? t('Published') : t('Draft')}</span>
    <div class="media-actions">
      ${rowButton('words', item.id, t('Lyrics'))}
      ${rowButton('edit', item.id, t('Edit'))}
      ${rowButton('remove', item.id, t('Delete'), 'danger')}
    </div>
  </li>`;

let contentFilter = 'all';

function contentTab() {
  if (missingTables) return setupNotice();
  const shown = tracks.filter((item) => contentFilter === 'all' || (contentFilter === 'draft' ? !Number(item.published) : item.kind === contentFilter));
  const drafts = tracks.filter((item) => !Number(item.published)).length;
  return html`
    <div class="segmented segmented-tabs" role="tablist">
      ${[['all', t('All')], ...[['frequency', t('Frequencies')], ['audio', t('Songs')], ['video', t('Videos')]], ['draft', t('Drafts') + (drafts ? ` (${drafts})` : '')]].map(([key, label]) => html`
        <button class="seg" type="button" role="tab" aria-selected="${key === contentFilter}" data-action="filter" data-id="${key}">${label}</button>`)}
    </div>
    <p class="muted list-note">${t('Only what you publish here shows in the app. The website Player is separate.')}</p>
    ${shown.length ? html`<ul class="media-list">${shown.map((item) => trackRow(item))}</ul>` : empty(t('Nothing here yet'))}`;
}

function openTrackForm(item = {}) {
  const fromYouTube = Boolean(item.youtube_id);
  const modal = openModal(item.id ? t('Edit item') : t('Add to the app'), html`
    <form id="appTrackForm" data-id="${item.id || ''}" novalidate>
      ${fromYouTube ? html`<p class="muted list-note">${t('From the artist channel. It plays from YouTube while the app is open. Add an audio file if you want it to keep playing in the background and on the lock screen.')}</p>` : ''}
      <div class="form-grid">
        ${segmented(t('Type'), 'kind', item.kind || 'frequency', KINDS.map(([k, l]) => [k, t(l)]))}
        ${select(t('Artist'), 'artist_id', String(item.artist_id || artists[0]?.id || ''), [['', t('No artist')], ...artists.map((a) => [String(a.id), a.name])], { wide: true })}
        ${input(t('Title'), 'title', item.title || '', { wide: true })}
        <div class="field wide">
          ${fileInput(t('Audio or video file'), 'media_file', AUDIO_TYPES + ',video/*', { compact: true, hint: item.media_url ? `${t('Current file:')} ${fileName(item.media_url)}` : t('Optional when there is a YouTube link.') })}
        </div>
        <input type="hidden" name="media_url" value="${item.media_url || ''}">
        ${input(t('YouTube link (optional)'), 'youtube_url', item.youtube_id ? 'https://youtu.be/' + item.youtube_id : '', { type: 'url', wide: true, placeholder: 'https://youtu.be/…', hint: t('Plays from YouTube when there is no file.') })}
        <input type="hidden" name="artwork_url" value="${item.artwork_url || ''}">
        <div class="field wide">
          ${item.artwork_url ? html`<img class="art-preview" src="${item.artwork_url}" alt="" style="width:96px;height:96px;object-fit:cover;border-radius:12px">` : ''}
          ${fileInput(t('Cover image (optional)'), 'artwork_file', 'image/*', { compact: true, hint: item.artwork_url ? t('Leave empty to keep the current cover.') : '' })}
        </div>
        <div class="field wide">
          ${fileInput(t('Video in the player (optional)'), 'canvas_file', 'video/*,.mp4,.mov', { compact: true, hint: item.canvas_url ? `${t('Current file:')} ${fileName(item.canvas_url)}` : t('Plays silently in place of the cover, in time with the song. 25 MB is plenty.') })}
          ${item.canvas_url ? toggle('canvas_gone', t('Remove the video'), '', 0) : ''}
        </div>
        ${textarea(t('Description (optional)'), 'description', item.description || '', { rows: 3 })}
        ${input(t('Order'), 'sort_order', item.sort_order ?? 0, { type: 'number' })}
        ${segmented(t('Visibility'), 'published', String(item.published ?? 0), [['1', t('Published')], ['0', t('Draft')]])}
      </div>
      ${statusLine()}
      ${formActions(cancelButton(), button(t('Save'), { type: 'submit', kind: 'primary' }))}
    </form>`);
  requireSquareCrop($('#appTrackForm', modal), 'artwork_file');
}

async function saveTrack(form) {
  const status = form.querySelector('[data-status]');
  const values = formValues(form);
  const record = {
    kind: values.kind, artist_id: Number(values.artist_id) || null, title: String(values.title || '').trim(),
    description: values.description, sort_order: Number(values.sort_order) || 0, published: Number(values.published) ? 1 : 0,
    media_url: values.media_url, artwork_url: values.artwork_url, youtube_url: String(values.youtube_url || '').trim(),
  };
  const file = fileOf(form, 'media_file');
  if (file) {
    const { url } = await uploadFile(file, (p) => { status.textContent = t('Uploading audio… {p}%', { p: Math.round(p * 100) }); });
    record.media_url = url;
    record.title ||= file.name.replace(/\.[^.]+$/, '');
  }
  const cover = fileOf(form, 'artwork_file');
  if (cover) { status.textContent = t('Uploading cover…'); record.artwork_url = (await uploadFile(cover)).url; }
  const video = fileOf(form, 'canvas_file');
  if (video) record.canvas_url = (await uploadFile(video, (p) => { status.textContent = t('Uploading the video… {p}%', { p: Math.round(p * 100) }); })).url;
  else if (form.elements.canvas_gone?.checked) record.canvas_url = '';
  if (!record.title) throw new Error(t('Write a title.'));
  if (record.published && !record.media_url && !record.youtube_url) throw new Error(t('Add the audio file or a YouTube link before publishing.'));
  status.textContent = t('Saving…');
  const id = form.dataset.id;
  await api('/api/admin/app/tracks' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body: record });
  closeModal();
  toast(record.published ? t('Published in the app') : t('Saved as a draft'));
  reload();
}

/* ---------- Artists ---------- */

function artistsTab(artistId) {
  if (missingTables) return setupNotice();
  const artist = artists.find((a) => String(a.id) === String(artistId));
  if (artist) {
    const drafts = tracks.filter((item) => !Number(item.published));
    return html`
      <div class="artist-head" style="display:flex;gap:16px;align-items:center;margin-bottom:16px">
        ${artist.avatar_url ? html`<img src="${artist.avatar_url}" alt="" style="width:84px;height:84px;border-radius:50%;object-fit:cover">` : html`<div class="art-thumb" style="width:84px;height:84px;border-radius:50%">${artist.name.slice(0, 1)}</div>`}
        <div class="grow">
          <h3 style="margin:0">${artist.name}${Number(artist.verified) ? html` <span class="badge good">${t('Verified')}</span>` : ''}</h3>
          <small class="muted">${artist.channel_url
            ? (artist.synced_at ? t('Channel checked {when}', { when: new Date(artist.synced_at).toLocaleString('ar-u-nu-latn') }) : t('Channel not checked yet'))
            : t('No YouTube channel')}</small>
          <br><small class="muted" data-artist-sound>${soundLine(artist)}</small>
        </div>
        <div class="media-actions">
          ${artist.channel_url || artist.topic_url ? button(t('Check the channel now'), { action: 'sync', id: artist.id }) : ''}
          ${artist.spotify_url ? button(t('Read Spotify now'), { action: 'spotify', id: artist.id }) : ''}
          ${drafts.length ? button(t('Publish all'), { action: 'publish-all', id: artist.id, kind: 'primary' }) : ''}
          ${button(t('Add from a link'), { action: 'add-link', id: artist.id, kind: 'primary' })}
          ${button(t('Edit artist'), { action: 'edit-artist', id: artist.id })}
          ${button(t('Back'), { action: 'artists-back' })}
        </div>
      </div>
      ${drafts.length ? html`<p class="muted list-note">${t('{n} drafts are waiting. Publish them all, or open one to edit it first.', { n: drafts.length })}</p>` : ''}
      ${tracks.length ? html`<ul class="media-list">${tracks.map((item) => trackRow(item, { showArtist: false }))}</ul>` : empty(artist.channel_url ? t('No videos yet. Check the channel.') : t('Nothing here yet'))}`;
  }
  // Users who sent up a song have a page for it too: they're with the users, not here.
  const pages = artists.filter((a) => !Number(a.listener_page));
  return html`
    <p class="muted list-note">${t('Each artist has a page in the app. Add a YouTube channel and new videos come here as drafts every hour.')}</p>
    ${pages.length ? html`<ul class="media-list">${pages.map((a) => html`
      <li class="media-row">
        ${a.avatar_url ? html`<img class="art-thumb" src="${a.avatar_url}" alt="" style="border-radius:50%">` : html`<div class="art-thumb" style="border-radius:50%">${a.name.slice(0, 1)}</div>`}
        <div class="media-info">
          <b>${a.name}${Number(a.verified) ? html` <span class="badge good">${t('Verified')}</span>` : ''}</b>
          <small>${t('{n} in the app', { n: a.live || 0 })}${a.tracks - a.live ? html` · <span class="badge warn">${t('{n} drafts', { n: a.tracks - a.live })}</span>` : ''}${a.channel_url ? ' · YouTube' : ''}</small>
        </div>
        <div class="media-actions">
          ${button(t('Open'), { action: 'open-artist', id: a.id })}
          ${rowButton('edit', a.id, t('Edit'))}
          ${can('managers') ? rowButton('remove', a.id, t('Delete'), 'danger') : ''}
        </div>
      </li>`)}</ul>` : empty(t('No artists yet. Add the first one.'))}`;
}

function openArtistForm(artist = {}) {
  openModal(artist.id ? t('Edit artist') : t('Add artist'), html`
    <form id="appArtistForm" data-id="${artist.id || ''}" novalidate>
      <div class="form-grid">
        <input type="hidden" name="name" value="${artist.name && artist.name !== '…' ? artist.name : ''}">
        ${artist.id ? input(t('Username'), 'username', artist.username || '', { placeholder: '@username', hint: t('The artist\'s @username in the app. Anything you write is allowed here; if someone else has it, you\'re asked first.') }) : ''}
        ${textarea(t('YouTube channel (optional)'), 'channel_url', artist.channel_url || '', { rows: 2, placeholder: 'https://www.youtube.com/@…', hint: t('The artist\'s YouTube channel. Only your own or an artist who agreed to it.') })}
        ${textarea(t('YouTube Music (Topic)'), 'topic_url', artist.topic_url || '', { rows: 2, placeholder: 'https://music.youtube.com/channel/…', hint: t('From YouTube Music: the artist page, or a playlist such as Music videos or an album. One link per line.') })}
        ${input(t('Spotify, Apple Music or Deezer (optional)'), 'spotify_url', artist.spotify_url || '', { placeholder: 'https://open.spotify.com/artist/…', hint: t('The artist page on Spotify: every album and single comes in with its real name, cover and date. The sound is then found on the artist\'s YouTube and pulled for artists who agreed.') })}
        ${textarea(t('About'), 'bio', artist.bio || '', { rows: 4, hint: t('The name, photo, cover and about come from the links by themselves.') })}
        <input type="hidden" name="avatar_url" value="${artist.avatar_url || ''}">
        <input type="hidden" name="cover_url" value="${artist.cover_url || ''}">
        ${fileInput(t('Own picture (optional)'), 'avatar_file', 'image/*,.gif', { compact: true, hint: t('Leave empty to use the picture from YouTube. A GIF moves in the app.') })}
        <input type="hidden" name="sort_order" value="${artist.sort_order ?? 0}">
        ${segmented(t('Visibility'), 'published', String(artist.published ?? 1), [['1', t('Published')], ['0', t('Hidden')]])}
        ${toggle('verified', t('Verified artist'), t('Shows the blue badge next to the name in the app.'), Number(artist.verified))}
        ${toggle('owner', t('Owner'), t('The app owner: a black badge with "Owner" instead of the blue one.'), Number(artist.owner))}
        ${toggle('audio_ok', t('The artist agreed to audio files'), t('Their sound is copied into the app so it keeps playing in the background. Only for your own channel or an artist who said yes.'), Number(artist.audio_ok))}
        ${Number(artist.audio_ok) ? '' : input(t('How did they agree?'), 'agreed', '', { placeholder: t('WhatsApp message, call, my own channel…'), hint: t('Needed when the option above is on. Kept in the consent log.') })}
        ${toggle('auto_publish', t('Publish new videos on their own'), t('New videos from the links go live in the app right away. Turn off to get them as drafts.'), Number(artist.auto_publish ?? 1))}
      </div>
      ${artist.id ? artistAccessHtml(artist) : ''}
      ${statusLine()}
      ${formActions(cancelButton(), button(t('Save'), { type: 'submit', kind: 'primary' }))}
    </form>`);
}

// LuKa for Artists: who manages this page from the app, or a one-time code to send them.
function artistAccessHtml(artist) {
  const linked = artist.account_id;
  const who = artist.account ? `${artist.account.name}${artist.account.username ? ' (@' + artist.account.username + ')' : ''}` : '#' + linked;
  return html`<div class="artist-access" data-artist-access="${artist.id}" style="margin-top:18px;padding:14px;border:1px solid var(--line, #333);border-radius:12px">
    <strong>${t('LuKa for Artists')}</strong>
    <p class="muted" style="margin:6px 0 10px">${linked ? t('Managed from the app by {who}.', { who }) : artist.invite_code ? t('Send this code to the artist. They open the app, tap For Artists and enter it.') : t('Give the artist their own page in the app: stats, picture and about.')}</p>
    ${!linked && artist.invite_code ? html`<div style="display:flex;gap:10px;align-items:center;margin-bottom:10px"><code style="font-size:20px;letter-spacing:3px">${artist.invite_code}</code>${button(t('Copy'), { action: 'artist-invite-copy', id: artist.invite_code })}</div>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      ${linked ? button(t('Unlink account'), { action: 'artist-unlink', id: artist.id, kind: 'danger' }) : button(artist.invite_code ? t('New code') : t('Create invite code'), { action: 'artist-invite', id: artist.id })}
    </div>
  </div>`;
}

// Any YouTube / YouTube Music (Topic) link: one song, a playlist or an album. The songs go live
// under this artist and their sound is pulled first.
function openLinkForm(artist) {
  openModal(t('Add from a link'), html`
    <form id="appLinkForm" data-id="${artist.id}" novalidate>
      <div class="form-grid">
        ${input(t('Song, album or playlist link'), 'url', '', { wide: true, placeholder: 'YouTube · YouTube Music · Spotify · Apple Music · Deezer', hint: t('A song, a playlist or an album. It is added to {name}.', { name: artist.name }) })}
        ${segmented(t('Add as'), 'release', '0', [['0', t('Frequencies')], ['1', t('Releases')]])}
      </div>
      ${statusLine()}
      ${formActions(cancelButton(), button(t('Add'), { type: 'submit', kind: 'primary' }))}
    </form>`);
}

async function saveLink(form) {
  const status = form.querySelector('[data-status]');
  const values = formValues(form);
  if (!String(values.url || '').trim()) throw new Error(t('Paste a link first.'));
  status.textContent = t('Reading the link…');
  const id = form.dataset.id;
  const r = await api(`/api/admin/app/artists/${id}/link`, { method: 'POST', body: { url: String(values.url).trim(), release: values.release === '1' } });
  closeModal();
  // Plain answer: what was added, what was already there (and whether its sound is ready), and pulling.
  if (r.title && !r.added) {
    toast(r.ready ? t('“{title}” is already in the app with its sound.', { title: r.title }) : t('“{title}” is already in the app; its sound is being pulled.', { title: r.title }));
  } else {
    const parts = [];
    if (r.added) parts.push(t('{n} added', { n: r.added }));
    if (r.ready) parts.push(t('{n} already in the app with their sound', { n: r.ready }));
    if (r.already - r.ready > 0) parts.push(t('{n} were already there', { n: r.already - r.ready }));
    if (r.other) parts.push(t('{n} belong to another artist', { n: r.other }));
    if (r.waiting) parts.push(r.audioOk ? t('Pulling the sound now') : t('Pulling is off for this artist'));
    toast(parts.join(' · ') || t('Nothing new in that link.'));
  }
  reload();
}

async function saveArtist(form) {
  const status = form.querySelector('[data-status]');
  const values = formValues(form);
  const record = { username: form.elements.username ? String(values.username || '') : undefined, audio_ok: form.elements.audio_ok?.checked ? 1 : 0, owner: form.elements.owner?.checked ? 1 : 0, verified: form.elements.verified?.checked ? 1 : 0, auto_publish: form.elements.auto_publish?.checked ? 1 : 0, agreed: String(values.agreed || '').trim(), name: String(values.name || '').trim(), channel_url: String(values.channel_url || '').trim(), topic_url: String(values.topic_url || '').trim(), spotify_url: String(values.spotify_url || '').trim(), bio: values.bio, avatar_url: values.avatar_url, cover_url: values.cover_url, sort_order: Number(values.sort_order) || 0, published: Number(values.published) ? 1 : 0 };
  if (!record.channel_url && !record.topic_url && !record.spotify_url) throw new Error(t('Add a YouTube channel, a YouTube Music (Topic) link or a Spotify link.'));
  const links = sortArtistLinks(record);
  if (links.bad === 'music') throw new Error(t('Use the artist\'s Spotify, Apple Music or Deezer link.'));
  if (links.bad) throw new Error(t('Use youtube.com links, one per line.'));
  if (record.audio_ok && form.elements.agreed && !record.agreed) throw new Error(t('Write how the artist agreed.'));
  Object.assign(record, { channel_url: links.channel.join('\n'), topic_url: links.topic.join('\n'), spotify_url: links.music[0] || '' });
  const photo = fileOf(form, 'avatar_file');
  if (photo) { status.textContent = t('Uploading photo…'); record.avatar_url = (await uploadFile(photo)).url; }
  const cover = fileOf(form, 'cover_file');
  if (cover) { status.textContent = t('Uploading cover…'); record.cover_url = (await uploadFile(cover)).url; }
  status.textContent = record.channel_url || record.topic_url ? t('Saving and reading the channel…') : t('Saving…');
  const id = form.dataset.id;
  const send = () => api('/api/admin/app/artists' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body: record, timeout: 90_000 })
    .catch((e) => { const [, said, who] = String(e.message).match(/^(That channel already belongs to another artist): (.*)$/) || []; e.message = said ? t(said) + ': ' + who : t(e.message); throw e; });
  let result = await send();
  // A video's link: its channel is shown first, and saved only if it's the right one.
  if (result.confirm) {
    if (!(await confirmAction(t('That is a video by {who}. Use their channel?', { who: result.confirm.name }), { label: t('Use it') }))) { status.textContent = ''; return; }
    Object.assign(record, { channel_url: result.confirm.channel_url, topic_url: result.confirm.topic_url, sure: 1 });
    result = await send();
  }
  if (result.exists) { closeModal(); toast(t('{who} is already here.', { who: result.exists.name })); go('app', { tab: 'artists', artist: result.exists.id }); return; }
  if (result.gone) {
    if (!(await confirmAction(t('{who} was removed before. Bring the page back with its songs?', { who: result.gone.name }), { label: t('Bring back') }))) { status.textContent = ''; return; }
    const back = await api(`/api/admin/app/artists/${result.gone.id}/back`, { method: 'POST' });
    closeModal(); toast(t('{who} is back with {n} songs.', { who: result.gone.name, n: back.songs })); go('app', { tab: 'artists', artist: result.gone.id }); return;
  }
  // The @username went with the save (no app rules from here). Someone else has it: ask, then take it.
  if (id && result.taken) {
    const who = result.taken.name + ' (@' + result.taken.username + ')';
    const handle = String(values.username || '').trim().replace(/^@+/, '');
    if (await confirmAction(t('@{u} belongs to {who}. Take it? They get a new username.', { u: handle, who }), { label: t('Take it') })) {
      await api(`/api/admin/app/artists/${id}/username`, { method: 'POST', body: { username: handle, take: true } });
    } else toast(t('The username was not changed.'));
  }
  closeModal();
  const sp = result.spotify;
  toast((result.added ? t('Saved. {n} videos came from the channel.', { n: result.added }) : t('Saved')) + (sp?.error ? ' · ' + sp.error : sp ? ' · ' + t('Spotify: {n} new songs, {m} matched.', { n: sp.added || 0, m: sp.linked || 0 }) : ''));
  if (!id && result.artist) go('app', { tab: 'artists', artist: result.artist.id });
  else reload();
}

let currentTab = 'preview';
let currentArtist = '';
let signInOut = null;
let soundTimer = 0;

/** How far an artist's songs are, and why it's standing still when it is. */
function soundLine(artist) {
  const s = artist.sound; if (!s || !(s.ready + s.waiting + s.failed)) return '';
  const parts = [t('{n} of {m} songs have their sound', { n: s.ready, m: s.ready + s.waiting + s.failed })];
  if (s.waiting) parts.push(!Number(artist.audio_ok) ? t('Pulling is off for this artist') : signInOut ? t('Pulling is stopped: the YouTube sign-in ran out') : t('Pulling the sound now'));
  if (s.failed) parts.push(t('{n} could not be pulled', { n: s.failed }));
  if (!s.ready) parts.push(t('The page shows in the app once one song is ready'));
  return parts.join(' · ');
}
/** The line keeps itself fresh while songs are still coming. */
function watchSound() {
  clearTimeout(soundTimer);
  const id = currentArtist; const now = artists.find((a) => String(a.id) === id);
  if (!id || !now?.sound?.waiting || !Number(now.audio_ok) || signInOut) return;
  soundTimer = setTimeout(async () => {
    if (currentArtist !== id || !document.querySelector('[data-artist-sound]')) return;
    const got = await api('/api/admin/app/artists').catch(() => null);
    if (got && currentArtist === id) { artists = got.artists; signInOut = got.signInExpiredAt; const line = document.querySelector('[data-artist-sound]'); const a = artists.find((x) => String(x.id) === id); if (line && a) line.textContent = soundLine(a); }
    watchSound();
  }, 15000);
}

async function load(view, params = {}) {
  currentTab = TABS.some(([key]) => key === params.tab) ? params.tab : 'preview';
  currentArtist = currentTab === 'artists' ? String(params.artist || '') : '';
  ({ settings = {} } = await api('/api/admin/settings'));
  readConfig();
  if (currentTab !== 'preview') await loadCatalog(currentArtist);
  if (currentArtist && !missingTables) { const got = await api('/api/admin/app/artists'); artists = got.artists || []; signInOut = got.signInExpiredAt || null; }
  watchSound();
  const body = currentTab === 'home' ? await homeTab()
    : currentTab === 'content' ? contentTab()
    : currentTab === 'artists' ? artistsTab(currentArtist)
    : currentTab === 'listeners' ? await listenersTab()
    : currentTab === 'waves' ? await wavesTab()
    : currentTab === 'audio' ? await audioTab()
    : currentTab === 'alerts' ? await alertsTab()
    : previewTab();
  render(view, html`
    ${pageHeading(t('App'), {
      intro: t('Everything in the iPhone app comes from here. It is separate from the website.'),
      actions: currentTab === 'preview' ? [button(t('Reload'), { action: 'reload-app' }), button(t('Open full screen'), { action: 'open-app' })]
        : currentTab === 'content' ? button(t('Add to the app'), { action: 'add-track', kind: 'primary' })
        : currentTab === 'artists' && !currentArtist ? button(t('Add artist'), { action: 'add-artist', kind: 'primary' })
        : currentTab === 'artists' ? button(t('Add to the app'), { action: 'add-track', kind: 'primary' }) : '',
    })}
    ${tabs(currentTab)}
    <div class="app-tab">${body}</div>`);
  // On a phone the tabs scroll sideways: keep the chosen one in sight.
  view.querySelector('.segmented-tabs [aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

function move(from, to) {
  const form = document.getElementById('appHomeForm');
  if (form) config.sections.forEach((section) => { section.on = Boolean(form.elements['section_' + section.id]?.checked); });
  const list = config.sections;
  if (to < 0 || to >= list.length) return;
  [list[from], list[to]] = [list[to], list[from]];
  homeTab().then((body) => render(document.querySelector('.app-tab'), body));
}

export default {
  id: 'app',
  title: 'App',
  group: 'site',
  access: 'workspace',
  icon: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  load,
  actions: {
    tab: (key) => go('app', { tab: key }),
    'reload-app': () => { const frame = document.getElementById('appPreview'); if (frame) frame.src = SRC; },
    'open-app': () => window.open(SRC, '_blank', 'noopener'),
    'move-up': (i) => move(Number(i), Number(i) - 1),
    'move-down': (i) => move(Number(i), Number(i) + 1),
    filter: (key) => { contentFilter = key; render(document.querySelector('.app-tab'), contentTab()); },
    'add-track': () => openTrackForm({ artist_id: currentArtist || undefined }),
    'add-artist': () => openArtistForm(),
    'open-artist': (id) => go('app', { tab: 'artists', artist: id }),
    'artists-back': () => go('app', { tab: 'artists' }),
    // Audio files, one artist at a time.
    'own-find': async () => {
      const files = [...(document.querySelector('[name="own_files"]')?.files || [])];
      const links = String(document.querySelector('[name="own_links"]')?.value || '').split(/\s+/).filter((x) => /^https:\/\//.test(x)).slice(0, 40);
      if (!files.length && !links.length) throw new Error(t('Choose files or paste links first.'));
      ({ tracks: missingSongs = [] } = await api('/api/admin/app/audio/missing'));
      if (!missingSongs.length) { toast(t('Every song already has its file.')); return; }
      bringing = files.map((file) => (file.size > 48 * 1024 * 1024 ? { name: file.name, state: 'failed', note: t('The file is too big (48 MB at most).') } : { name: file.name, file }));
      // A link's name is only known once its file is here, so links are fetched first.
      for (const [i, link] of links.entries()) {
        toast(t('Getting link {n} of {m}…', { n: i + 1, m: links.length }));
        try { const got = await api('/api/admin/app/audio/from-link', { method: 'POST', body: { url: link }, timeout: 90000 }); bringing.push({ name: got.name || link, url: got.url }); }
        catch (error) { bringing.push({ name: link, state: 'failed', note: t(error.message) }); }
      }
      const open = bringing.filter((x) => x.state !== 'failed');
      matchFiles(open.map((x) => x.name), missingSongs).forEach((m, i) => { open[i].songId = m.id; open[i].sure = m.sure; });
      paintBringing();
    },
    'own-save': async () => {
      const list = bringing.filter((x) => x.songId && x.state !== 'done' && x.state !== 'busy');
      let done = 0;
      for (const x of list) {
        x.state = 'busy'; x.note = ''; paintBringing();
        try {
          if (!x.url) x.url = (await uploadFile(x.file, (p) => { const now = Math.round(p * 100) + '%'; if (now !== x.progress) { x.progress = now; paintBringing(); } })).url;
          await api('/api/admin/app/audio/attach', { method: 'POST', body: { id: x.songId, url: x.url } });
          x.state = 'done'; done++;
        } catch (error) { x.state = 'failed'; x.note = t(error.message); }
        paintBringing();
      }
      toast(t('{n} songs got their files.', { n: done }));
    },
    'audio-refresh': () => refreshAudio().then(() => toast(t('Updated'))),
    'audio-artist': (id) => openAudioArtist(id),
    'audio-filter': (key) => { audioFilter = key; paintAudioModal(); },
    'audio-priority': async (id) => {
      const a = audioArtists.find((x) => String(x.id) === String(id));
      await api(`/api/admin/app/audio/artists/${id}/priority`, { method: 'POST', body: { on: !a?.audio_priority } });
      // "Pull first" does nothing while pulling is switched off for the artist: say so.
      toast(a?.audio_priority ? t('Back to the normal order') : !Number(a?.audio_ok) ? t('Pulling is off for this artist: turn it on so it can go first.') : t('This artist is pulled first in the next run (within the hour).'));
      await refreshAudio();
    },
    // Checks every file of the artist, then: all there → Complete; something missing or still
    // waiting → pulling turns on for this artist and it goes first in the next run.
    'audio-verify': async (id) => {
      let offset = 0; let missing = 0; let checked = 0;
      toast(t('Checking the files…'));
      for (let i = 0; i < 200 && offset !== null; i++) {
        const answer = await api(`/api/admin/app/audio/artists/${id}/verify?offset=${offset}`, { method: 'POST' });
        missing += answer.missing; checked += answer.checked; offset = answer.next;
      }
      const data = await api('/api/admin/app/audio');
      audioArtists = data.artists || [];
      const a = audioArtists.find((x) => String(x.id) === String(id)) || {};
      const left = Number(a.waiting || 0) + Number(a.failed || 0);
      if (!left) {
        toast(t('All {n} files are there. Complete.', { n: checked }));
      } else if (!Number(a.audio_ok)) {
        // Checking never says yes for the artist: that's only the "Turn pulling on" button, which asks.
        toast(t('{n} songs are missing. Pulling is off for this artist, so they were left alone.', { n: left }));
      } else {
        if (a.failed) await api(`/api/admin/app/audio/artists/${id}/retry`, { method: 'POST' });
        await api(`/api/admin/app/audio/artists/${id}/priority`, { method: 'POST', body: { on: true } });
        toast(t('{n} songs are missing. Pulling goes on for this artist first.', { n: left }));
      }
      await refreshAudio();
    },
    'audio-sync': async (id) => {
      toast(t('Checking the channel…'));
      const { added } = await api(`/api/admin/app/artists/${id}/sync`, { method: 'POST' });
      toast(added ? t('{n} new videos came in.', { n: added }) : t('No new videos.'));
      await refreshAudio();
    },
    'audio-retry': async (id) => {
      await api(`/api/admin/app/audio/artists/${id}/retry`, { method: 'POST' });
      toast(t('They get three new tries in the next run.'));
      await refreshAudio();
    },
    'audio-publish': async (id) => {
      const a = audioArtists.find((x) => String(x.id) === String(id));
      await api(`/api/admin/app/audio/artists/${id}/settings`, { method: 'PATCH', body: { published: !Number(a?.published) } });
      toast(Number(a?.published) ? t('Hidden from the app') : t('Shown in the app'));
      await refreshAudio();
    },
    // Who agreed to their sound being in the app, when, and how (a message, a contract...).
    permits: async (id) => {
      const a = audioArtists.find((x) => String(x.id) === String(id));
      const { permits } = await api(`/api/admin/app/audio/artists/${id}/permits`);
      const modal = openModal(t('Permission record') + ' · ' + (a?.name || ''), html`
        ${permits.length ? table([t('When'), t('What'), t('By'), t('Note')], permits.map((p) => html`<tr><td>${new Date(p.at).toLocaleString()}</td><td>${p.ok ? t('Allowed') : t('Turned off')}</td><td>${p.by_artist ? p.who + ' · ' + t('the artist') : p.who}</td><td class="start">${p.note || '—'}</td></tr>`)) : html`<p class="muted">${t('Nothing written down yet.')}</p>`}
        <form id="permitForm">${textarea(t('How they agreed (a message, a call, a contract, and its date)'), 'note')}${formActions(cancelButton(), button(t('Write it down'), { type: 'submit' }))}</form>`);
      $('#permitForm').onsubmit = async (e) => { e.preventDefault(); const { note } = formValues(e.target); if (!String(note || '').trim()) return; await api(`/api/admin/app/audio/artists/${id}/permits`, { method: 'POST', body: { note } }); closeModal(); toast(t('Written down')); };
      return modal;
    },
    'audio-toggle': async (id) => {
      const a = audioArtists.find((x) => String(x.id) === String(id));
      if (!Number(a?.audio_ok) && !(await confirmAction(t('Pull audio for this artist? Only for your own channel or artists who agreed.'), { label: t('Turn pulling on') }))) return;
      await api(`/api/admin/app/audio/artists/${id}/settings`, { method: 'PATCH', body: { audio_ok: !Number(a?.audio_ok) } });
      await refreshAudio();
    },
    'audio-delete-files': async (id) => {
      if (!(await confirmAction(t('Delete every audio file of this artist? Their songs stop playing until they are pulled again.'), { danger: true }))) return;
      const { removed } = await api(`/api/admin/app/audio/artists/${id}/files`, { method: 'DELETE' });
      toast(t('{n} files deleted', { n: removed }));
      await refreshAudio();
    },
    'audio-track-retry': async (id) => {
      await api(`/api/admin/app/audio/tracks/${id}/retry`, { method: 'POST' });
      toast(t('It gets three new tries in the next run.'));
      await refreshAudio();
    },
    'audio-track-delete': async (id) => {
      if (!(await confirmAction(t('Delete this audio file? It is pulled again in the next run.'), { danger: true }))) return;
      await api(`/api/admin/app/audio/tracks/${id}`, { method: 'DELETE' });
      toast(t('Deleted'));
      await refreshAudio();
    },
    'wave-remove': async (id) => {
      if (!(await confirmAction(t('Take this wave down everywhere?'), { danger: true, label: t('Remove') }))) return;
      await api(`/api/admin/app/waves/${id}`, { method: 'PATCH', body: { status: 'removed' } });
      toast(t('Removed'));
      reload();
    },
    'wave-restore': async (id) => { await api(`/api/admin/app/waves/${id}`, { method: 'PATCH', body: { status: 'live' } }); toast(t('Restored')); reload(); },
    ...Object.fromEntries(['story', 'comment'].flatMap((kind) => [
      [kind + '-down', async (id) => { if (!(await confirmAction(t('Take this down?'), { danger: true, label: t('Remove') }))) return; await api(`/api/admin/app/safety/${kind}/${id}`, { method: 'PATCH', body: { remove: true } }); toast(t('Removed')); reload(); }],
      [kind + '-fine', async (id) => { await api(`/api/admin/app/safety/${kind}/${id}`, { method: 'PATCH', body: { remove: false } }); toast(t('Kept')); reload(); }],
    ])),
    'appeal-yes': async (id) => { await api(`/api/admin/app/waves/${id}`, { method: 'PATCH', body: { status: 'live' } }); toast(t('Restored')); reload(); },
    'appeal-no': async (id) => { await api(`/api/admin/app/waves/${id}`, { method: 'PATCH', body: { appeal: false } }); toast(t('Kept down')); reload(); },
    'wave-keep': async (id) => { await api(`/api/admin/app/waves/${id}`, { method: 'PATCH', body: { keep: true } }); toast(t('Kept')); reload(); },
    'edit-listener': (id) => openListenerForm(listeners.find((p) => String(p.id) === String(id))),
    'edit-artist': (id) => openArtistForm(artists.find((a) => String(a.id) === String(id))),
    'add-link': (id) => openLinkForm(artists.find((a) => String(a.id) === String(id)) || { id, name: '' }),
    'artist-invite': async (id) => {
      const { code } = await api(`/api/admin/app/artists/${id}/invite`, { method: 'POST' });
      const a = artists.find((x) => String(x.id) === String(id));
      if (a) { a.invite_code = code; a.account_id = null; }
      const box = document.querySelector(`[data-artist-access="${id}"]`);
      if (box && a) box.outerHTML = String(artistAccessHtml(a));
      toast(t('Invite code ready'));
    },
    'artist-invite-copy': async (code) => { await navigator.clipboard.writeText(code).catch(() => {}); toast(t('Copied')); },
    'artist-unlink': async (id) => {
      if (!(await confirmAction(t('Remove this account from the artist page?'), { label: t('Unlink account') }))) return;
      await api(`/api/admin/app/artists/${id}/unlink`, { method: 'POST' });
      const a = artists.find((x) => String(x.id) === String(id));
      if (a) { a.account_id = null; a.invite_code = null; a.account = null; }
      const box = document.querySelector(`[data-artist-access="${id}"]`);
      if (box && a) box.outerHTML = String(artistAccessHtml(a));
      toast(t('Unlinked'));
    },
    'publish-all': async (id) => {
      if (!(await confirmAction(t('Publish every draft of this artist in the app?'), { label: t('Publish all') }))) return;
      const { published } = await api(`/api/admin/app/artists/${id}/publish`, { method: 'POST' });
      toast(t('{n} published', { n: published }));
      reload();
    },
    spotify: async (id) => {
      toast(t('Reading Spotify…'));
      try {
        const r = await api(`/api/admin/app/artists/${id}/spotify`, { method: 'POST' });
        toast((r.source ? r.source + ': ' : '') + t('{n} new songs, {m} matched.', { n: r.added || 0, m: r.linked || 0 }) + ' ' + t('Their sound is being looked for on YouTube now.'));
      } catch (e) { toast(e.message || t('Spotify could not be read.')); }
      reload();
    },
    sync: async (id) => {
      toast(t('Checking the channel…'));
      const { added } = await api(`/api/admin/app/artists/${id}/sync`, { method: 'POST' });
      // The full read of every video runs on GitHub and takes a few minutes.
      toast((added ? t('{n} new videos came in.', { n: added }) + ' ' : '') + t('Reading every video of the links now; they show here within minutes.'));
      reload();
    },
    words: (id) => { const item = tracks.find((x) => String(x.id) === String(id)); if (item) openWords(item); },
    edit: (id) => {
      if (currentTab === 'artists' && !currentArtist) return openArtistForm(artists.find((a) => String(a.id) === String(id)));
      return openTrackForm(tracks.find((item) => String(item.id) === String(id)));
    },
    remove: async (id) => {
      if (currentTab === 'listeners') {
        if (!(await confirmAction(t('Delete this user with their likes and playlists?'), { danger: true }))) return;
        await api(`/api/admin/app/listeners/${id}`, { method: 'DELETE' });
      } else if (currentTab === 'artists' && !currentArtist) {
        if (!(await confirmAction(t('Delete this artist and everything under them in the app?'), { danger: true }))) return;
        await api(`/api/admin/app/artists/${id}`, { method: 'DELETE' });
      } else {
        if (!(await confirmAction(t('Delete this {item}? This cannot be undone.', { item: tracks.find((x) => String(x.id) === String(id))?.title || '' }), { danger: true }))) return;
        await api(`/api/admin/app/tracks/${id}`, { method: 'DELETE' });
      }
      toast(t('Deleted'));
      reload();
    },
  },
  forms: {
    appTrackForm: saveTrack,
    appArtistForm: saveArtist,
    appLinkForm: saveLink,
    appListenerForm: saveListener,
    appHomeForm: async (form) => {
      const values = formValues(form);
      const next = {
        ...config,
        featured_id: Number(values.featured_id) || null,
        greeting_ar: String(values.greeting_ar || '').trim().slice(0, 60),
        greeting_en: String(values.greeting_en || '').trim().slice(0, 60),
        notice: String(values.notice || '').trim().slice(0, 200),
        sections: config.sections.map((section) => ({ id: section.id, on: Boolean(form.elements['section_' + section.id]?.checked) })),
      };
      await saveConfig(next);
      toast(t('Home screen saved'));
      reload();
    },
    appCookiesForm: async (form) => {
      const cookies = String(formValues(form).cookies || '').trim();
      if (!cookies) throw new Error(t('Paste the cookies.txt text first.'));
      await api('/api/admin/app/audio/cookies', { method: 'PUT', body: { cookies } });
      toast(t('Saved'));
      reload();
    },
    appAlertForm: async (form) => {
      const values = formValues(form);
      if (!String(values.body || '').trim()) throw new Error(t('Write the message.'));
      if (!(await confirmAction(t('Send this alert to everyone who has the app?'), { label: t('Send') }))) return;
      await api('/api/admin/app/notify', { method: 'POST', body: values });
      toast(t('Sent. Phones with the app show it as a notification.'));
      form.reset();
    },
  },
};
