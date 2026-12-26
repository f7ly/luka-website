/** A song's words in the dashboard: pasted, then timed with a tap (or Space) as each line starts. */
import { api } from '../../core/api.js';
import { html, render } from '../../core/dom.js';
import { t } from '../../core/i18n.js';
import { button, cancelButton, closeModal, confirmAction, formActions, openModal, statusLine, textarea, toast } from '../../core/ui.js';
import { backTo, before, clock, linesOf, tapped, written } from '../../core/time-words.js';

const say = (modal, error) => { const s = modal.querySelector('[data-status]'); if (s) s.textContent = t(error?.message || 'Something went wrong. Try again.'); };
async function save(item, lyrics) {
  await api('/api/admin/app/tracks/' + item.id + '/words', { method: 'PATCH', body: { lyrics } });
  item.lyrics = lyrics; closeModal(); toast(t('Saved'));
}

export function openWords(item) {
  const modal = openModal(item.title || t('Lyrics'), html`
    <form class="words-form" novalidate>
      ${textarea(t('Lyrics'), 'lyrics', item.lyrics || '', { rows: 12, wide: true })}
      ${statusLine()}
      ${formActions(cancelButton(), item.media_url ? html`<button class="btn" type="button" data-time>${t('Time the lines')}</button>` : '', button(t('Save'), { type: 'submit', kind: 'primary' }))}
    </form>`);
  const box = modal.querySelector('textarea'); const time = modal.querySelector('[data-time]');
  box.dir = 'auto'; box.maxLength = 12000;
  const look = () => { if (time) time.disabled = linesOf(box.value).length < 3; };
  box.addEventListener('input', look); look();
  modal.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault(); e.stopPropagation(); const b = e.target.querySelector('[type=submit]'); b.disabled = true;
    try { await save(item, box.value.trim()); } catch (error) { say(modal, error); b.disabled = false; }
  });
  time?.addEventListener('click', () => openTimer(item, box.value));
}

function openTimer(item, text) {
  let lines = backTo(linesOf(text), 0); let busy = false;
  const modal = openModal(item.title || t('Lyrics'), html`
    <div class="word-timer">
      <ol class="word-lines"></ol>
      <audio controls preload="auto" src="${item.media_url}"></audio>
      ${statusLine()}
      <div class="word-taps">
        <button class="btn" type="button" data-back>${t('Undo')}</button>
        <button class="btn primary word-tap" type="button" data-tap></button>
      </div>
    </div>`);
  const song = modal.querySelector('audio'); const list = modal.querySelector('ol'); const tap = modal.querySelector('[data-tap]'); const undo = modal.querySelector('[data-back]');
  const next = () => lines.findIndex((l) => l.at === null);
  const paint = () => {
    const n = next();
    render(list, html`${lines.map((l, i) => html`<li class="${i === n ? 'now' : ''}"><button type="button" data-line="${i}" ${l.at === null ? 'disabled' : ''}><time>${l.at === null ? '' : clock(l.at)}</time><span dir="auto">${l.text}</span></button></li>`)}`);
    tap.textContent = t(n < 0 ? 'Save' : song.paused ? 'Play' : 'Tap when the line starts'); undo.disabled = lines[0]?.at === null;
    const row = list.children[n < 0 ? lines.length - 1 : n]; if (row) list.scrollTo({ top: row.offsetTop - list.offsetTop - list.clientHeight / 2 + 24, behavior: 'smooth' });
  };
  const play = () => song.play().catch((error) => say(modal, error));
  const press = async () => {
    const n = next();
    if (n < 0) { if (busy) return; busy = true; song.pause(); try { await save(item, written(lines)); } catch (error) { busy = false; say(modal, error); } return; }
    if (song.paused) { play(); return; }
    lines = tapped(lines, n, song.currentTime); paint();
  };
  const back = (i) => { if (i < 0) return; song.currentTime = i ? before(lines, i) : 0; lines = backTo(lines, i); paint(); play(); };
  tap.addEventListener('click', press);
  undo.addEventListener('click', () => { const n = next(); back((n < 0 ? lines.length : n) - 1); });
  list.addEventListener('click', (e) => { const b = e.target.closest('[data-line]'); if (b && !b.disabled) back(Number(b.dataset.line)); });
  song.addEventListener('play', paint); song.addEventListener('pause', paint);
  // Space taps, wherever the focus is; it's let go of when the box closes.
  const key = (e) => {
    if (!modal.isConnected) { document.removeEventListener('keydown', key, true); return; }
    if (e.code !== 'Space' || document.querySelector('.confirm-layer')) return;
    e.preventDefault(); e.stopPropagation(); if (!e.repeat) press();
  };
  document.addEventListener('keydown', key, true);
  // Closing with taps made asks first.
  modal.parentElement.addEventListener('click', async (e) => {
    const x = e.target.closest('[data-close-modal]'); if (!x || (x !== e.target && x.tagName !== 'BUTTON') || lines[0]?.at === null) return;
    e.stopPropagation(); if (await confirmAction(t('Leave without saving?'), { label: t('Leave') })) { song.pause(); closeModal(); }
  });
  paint(); tap.focus();
}
