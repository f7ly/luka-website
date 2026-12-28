/** Requests to be verified, the owner's alone: the list, one request with its checks, and the decision. */
import { api } from '../core/api.js';
import { $, formValues, html, raw, render } from '../core/dom.js';
import { date, dateTime, num } from '../core/format.js';
import { ageFrom } from '../core/id-reader.js';
import { lang, t } from '../core/i18n.js';
import { go, reload } from '../core/router.js';
import { button, cancelButton, closeModal, confirmAction, empty, formActions, openModal, pageHeading, panel, thumb, toast } from '../core/ui.js';
import { refreshRequests } from '../core/notifications.js';

const API = '/api/admin/verify';
const ICONS = {
  id: '<rect x="2.5" y="5" width="19" height="14" rx="3.5"/><circle cx="8.3" cy="11" r="2"/><path d="M5.500 16c.6-1.400 1.600-2 2.800-2s2.200.6 2.800 2M14.500 10h4M14.500 14h3"/>',
  youtube: '<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10.300 9.300v5.400l4.600-2.700z" fill="currentColor" stroke="none"/>',
  tiktok: '<path d="M9 18V6l11-2v11.500"/><circle cx="6.5" cy="18" r="2.7"/><circle cx="17.5" cy="15.5" r="2.7"/>',
  instagram: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="16.7" cy="7.3" r=".7" fill="currentColor"/>',
  spotify: '<path d="M2.500 13.500h3.200L9.200 4l4 16 2.600-7.500h2.600"/><circle cx="20.3" cy="12.5" r="1.5"/>',
  person: '<circle cx="12" cy="8" r="3.9"/><path d="M4.800 20a7.300 7.300 0 0 1 14.400 0"/>',
  shield: '<path d="M12 3l7.500 2.800v5.400c0 4.700-3.100 8.200-7.500 9.800-4.400-1.600-7.500-5.100-7.500-9.800V5.800z"/><path d="M8.800 12l2.300 2.300 4.200-4.600"/>',
  clock: '<path d="M14.800 4.200A8.300 8.300 0 1 0 19.900 9.500M12 7.600V12l2.900 1.900"/><circle cx="18.7" cy="5.6" r="1.55" fill="currentColor" stroke="none"/>',
  link: '<path d="M10 14a4.500 4.500 0 0 0 6.500.300l3-3a4.500 4.500 0 0 0-6.400-6.400l-1.300 1.300"/><path d="M14 10a4.500 4.500 0 0 0-6.500-.300l-3 3a4.500 4.500 0 0 0 6.400 6.400l1.300-1.300"/>',
  pen: '<path d="M4.200 19.800l1-4.800L15 5.200a2 2 0 0 1 2.800 0l1 1a2 2 0 0 1 0 2.800L9 18.800z"/><circle cx="18.7" cy="19" r="1.45" fill="currentColor" stroke="none"/>',
  back: '<path d="M14.8 5.200 8 12l6.800 6.800"/>', next: '<path d="M9.200 5.200 16 12l-6.800 6.800"/>', tick: '<path d="M5 12.500l4.700 4.700L19.500 7.300"/>', cross: '<path d="M7 7l10 10M17 7L7 17"/>',
};
const icon = (name, size = 25, thick = 1.8, flip = '') => html`<svg class="${flip}" width="${size}" height="${size}" viewBox="0 0 24 24" stroke-width="${thick}" aria-hidden="true">${raw(ICONS[name])}</svg>`;
const NAMES = { age: ['id', 'Age'], youtube: ['youtube', 'YouTube'], tiktok: ['tiktok', 'TikTok'], instagram: ['instagram', 'Instagram'], spotify: ['spotify', 'Spotify'], name: ['person', 'Name'], broke: ['shield', 'Violations'], since: ['clock', 'Account age'] };
const REASONS = { id: ['id', 'ID isn’t clear', 0], young: ['clock', 'Under 18', 30], links: ['link', 'Links don’t match', 0], unknown: ['person', 'Not known enough yet', 30], own: ['pen', 'Write a reason', 30] };
const SAID = { sent: 'Request sent', opened: 'ID photo opened', read: 'ID photo checked by itself', yes: 'Verified', no: 'Declined', withdrawn: 'Request withdrawn', renamed: 'Changed their name', kept: 'Badge kept', taken: 'Badge taken', late: 'Closed after 14 days' };
const WHY = { fake: 'Pretending to be someone', spam: 'Spam', abuse: 'Insults', nudity: 'Nudity or sexual content', violence: 'Violence or self-harm', rights: 'Someone’s rights', other: 'Other' };
const at = (name) => html`<bdi dir="ltr">@${name}</bdi>`;
const face = (p) => (p.avatar ? html`<img src="${p.avatar}" alt="">` : html`<span>${(p.name || '?').slice(0, 1)}</span>`);
const short = (n) => (n >= 1e6 ? `${Math.floor(n / 1e5) / 10}M` : n >= 1e3 ? `${Math.floor(n / 100) / 10}K` : num(n)).replace('.0', '');

/** What a check found, in words. */
function words(c) {
  if (c.key === 'age') return c.state === 'wait' ? t('Checking…') : c.state === 'none' ? t('The photo is gone') : c.sure ? t('You confirmed 18 or older') : c.age === undefined ? t('We couldn’t be sure of the date') : t('From the ID: {n}', { n: c.age });
  switch (c.said) {
    case 'channel': return c.subscribers === null ? t('Since {year}', { year: c.since }) : t('{n} subscribers, since {year}', { n: short(c.subscribers), year: c.since });
    case 'opens': return t('Link opens');
    case 'gone': return t('There’s no such account');
    case 'blocked': return t('The site didn’t say');
    case 'shared': return html`${t('Also in')} ${at(c.name)}`;
    case 'near': return html`${t('Close to')} ${at(c.name)}`;
    case 'alone': return t('Not like any verified account');
    case 'broke': return t('{n} broke the rules', { n: c.n });
    case 'reported': return t('Reported by {n}', { n: c.n });
    case 'none': return t('None');
    case 'since': return t('Since {date}', { date: date(c.at) });
    default: return '';
  }
}
const mark = (c) => (c.state === 'good' ? icon('tick', 21, 2.4) : c.state === 'bad' ? html`<span class="vf-no" aria-label="${t('Not passed')}">${icon('cross', 15, 3)}</span>` : c.state === 'wait' ? html`<span class="vf-wait"></span>` : html`<span class="vf-look">${lang() === 'ar' ? 'شيك بنفسك' : 'Look'}</span>`);
/** A row goes somewhere when there's something to look at: the account's page, or, for the age, the photo and a word on it. */
function row(c) {
  const [i, name] = NAMES[c.key]; const inside = html`<i>${icon(i)}</i><span class="vf-words"><b>${t(name)}</b><small>${words(c)}</small></span>${mark(c)}`;
  return c.link ? html`<a class="vf-row" href="${c.link}" target="_blank" rel="noopener noreferrer">${inside}</a>` : c.key === 'age' && c.state !== 'wait' && c.state !== 'none' ? html`<button class="vf-row" type="button" data-action="age">${inside}</button>` : html`<div class="vf-row">${inside}</div>`;
}

let now = null; // the request that's open
function drawChecks() {
  const box = $('#vfChecks'); if (!box || !now) return;
  render(box, html`${now.checks.map(row)}`); $('#vfScore').textContent = `${now.checks.filter((c) => c.state === 'good').length}/${now.checks.length}`;
}
const setAge = (r, check) => { r.checks[0] = { key: 'age', ...check }; if (now === r) drawChecks(); };
/** The picture, by a link that's good for a minute. */
async function photoOf(r, read) {
  const { url } = await api(`${API}/${r.id}/photo`, { method: 'POST', body: { read } }); const got = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
  if (!got.ok) throw new Error(t('The photo is gone')); return got.blob();
}
async function readAge(r) {
  try { const found = await ageFrom(await photoOf(r, true)); if (r.checks[0].state === 'wait') setAge(r, found ? { state: found.age >= 18 ? 'good' : 'bad', age: found.age } : { state: 'look' }); }
  catch { if (r.checks[0].state === 'wait') setAge(r, { state: 'look' }); }
}

async function one(view, id) {
  const r = await api(`${API}/${id}`, { timeout: 40_000 }); const ask = r.kind === 'ask'; now = r;
  if (ask) r.checks.unshift({ key: 'age', ...(r.photo ? { state: 'wait' } : r.ageOk ? { state: 'good', sure: true } : { state: 'none' }) });
  render(view, html`<div class="vf">
    <header class="vf-head"><button type="button" data-action="back" aria-label="${t('Back')}">${icon('back', 26, 2.1, 'vf-flip')}</button><h2>${t('Request')}</h2></header>
    <div class="vf-who"><span class="vf-face">${face(r.who)}</span><div class="vf-words"><strong>${r.who.name}</strong>${r.who.username ? html`<small>${at(r.who.username)}</small>` : ''}</div><div class="vf-score"><strong id="vfScore"></strong><small>${t('checks passed')}</small></div></div>
    ${ask ? '' : html`<div class="vf-card"><div class="vf-row"><i>${icon('pen')}</i><span class="vf-words"><b>${t('Changed their name')}</b><small>${t('It was')} <bdi>${r.was?.name || ''}</bdi> ${r.was?.username ? at(r.was.username) : ''}</small></span></div></div>`}
    <div class="vf-card" id="vfChecks"></div>
    ${r.photo ? html`<div class="vf-card"><button class="vf-row" type="button" data-action="photo"><i>${icon('id')}</i><span class="vf-words"><b>${t('Open ID photo')}</b><small>${t('Closes after 1 minute')}</small></span>${icon('next', 18, 2.2, 'vf-flip vf-dim')}</button></div>` : ''}
    ${r.status === 'open' ? html`<div class="vf-end"><button type="button" data-action="${ask ? 'decline' : 'take'}" ${ask ? '' : raw(`data-id="${Number(r.who.id)}"`)}>${ask ? t('Decline') : t('Take the badge')}</button><button class="vf-main" type="button" data-action="accept">${ask ? t('Verify') : t('Keep it')}</button></div>` : ''}</div>`);
  drawChecks(); if (ask && r.photo && r.status === 'open') readAge(r);
}

const person = (p, more, end) => html`<li class="media-row">${thumb(p.avatar, (p.name || '?').slice(0, 1))}<div class="media-info grow"><b>${p.name}</b><small>${p.username ? at(p.username) : ''}${more ? html` · ${more}` : ''}</small></div>${end}</li>`;
async function load(view, params) {
  now = null; closePhoto(); if (params?.id) { await one(view, Number(params.id)); return; }
  const d = await api(API);
  render(view, html`<div class="vf-list">${pageHeading(t('Verification requests'), { actions: button(t('Refresh'), { action: 'refresh' }) })}
    ${panel('', html`<label class="switch-row"><span class="grow"><b>${t('Open to everyone')}</b><small>${t('Off: only you have the page in the app.')}</small></span><span class="switch"><input type="checkbox" id="verifyOpen" ${d.open ? raw('checked') : ''}><span></span></span></label>`)}
    ${panel(t('New'), d.requests.length ? html`<ul class="media-list">${d.requests.map((r) => person(r.who, dateTime(r.at), html`${r.kind === 'renamed' ? html`<span class="badge warn">${t('New name')}</span>` : ''}${button(t('Open'), { action: 'open', id: r.id, kind: 'small' })}`))}</ul>` : empty(t('No requests now')))}
    ${d.reports.length ? panel(t('Reports about accounts'), html`<ul class="media-list">${d.reports.map((r) => person(r.who, html`${r.reasons.map((x) => t(WHY[x] || x)).join(lang() === 'ar' ? '، ' : ', ')}${r.by?.username ? html` · ${at(r.by.username)}` : ''}${r.note ? html` · ${r.note}` : ''}`, html`${r.like ? html`<span class="badge bad">${t('Passing for')} ${at(r.like.username || r.like.name)}</span>` : ''}${button(t('Done'), { action: 'handled', id: r.id, kind: 'small' })}`))}</ul>`) : ''}
    ${panel(t('Verified accounts'), html`<ul class="media-list">${d.verified.map((p) => person(p, '', p.fixed ? '' : button(t('Take the badge'), { action: 'take', id: p.id, kind: 'small' })))}</ul>`)}
    ${d.log.length ? panel(t('Every decision'), html`<ul class="media-list">${d.log.map((l) => html`<li class="media-row"><div class="media-info grow"><b>${t(SAID[l.act] || l.act)}</b><small>${l.who?.name || t('A deleted account')} · ${dateTime(l.at)}${l.by ? html` · ${l.by === 'owner' ? t('The owner') : l.by}` : ''}${l.reason ? html` · ${REASONS[l.reason] ? t(REASONS[l.reason][1]) : l.reason}` : ''}</small></div></li>`)}</ul>`) : ''}</div>`);
  $('#verifyOpen').addEventListener('change', async (e) => { const on = e.target.checked; try { await api(API + '/open', { method: 'POST', body: { on } }); toast(on ? t('Everyone has the page now') : t('Only you have the page now')); } catch (error) { e.target.checked = !on; toast(error.message, { error: true }); } });
}

/* ---------- The photo: on screen for a minute at most ---------- */
let shut = null;
function closePhoto() { shut?.(); }
async function openPhoto() {
  if (!now) return; const url = URL.createObjectURL(await photoOf(now, false)); const layer = document.createElement('div'); layer.className = 'vf-photo'; render(layer, html`<img src="${url}" alt="${t('ID photo')}"><time>1:00</time>`);
  const until = Date.now() + 60_000; const tick = setInterval(() => { const left = Math.ceil((until - Date.now()) / 1000); if (left <= 0) closePhoto(); else if (left < 60) layer.querySelector('time').textContent = `0:${String(left).padStart(2, '0')}`; }, 250);
  const key = (e) => { if (e.key === 'Escape') closePhoto(); };
  shut = () => { shut = null; clearInterval(tick); document.removeEventListener('keydown', key); URL.revokeObjectURL(url); layer.remove(); };
  layer.addEventListener('click', closePhoto); document.addEventListener('keydown', key); window.addEventListener('hashchange', closePhoto, { once: true }); document.body.append(layer);
}

/* ---------- The decision ---------- */
async function decide(body) {
  const r = now; await api(`${API}/${r.id}/decide`, { method: 'POST', body: { ...body, ageOk: r.checks[0]?.key === 'age' && r.checks[0].state === 'good' }, timeout: 30_000 });
  closeModal(); toast(body.yes ? (r.kind === 'ask' ? t('Verified') : t('Badge kept')) : t('Declined')); refreshRequests(); go('verify');
}
async function accept() {
  const age = now.kind === 'ask' ? now.checks[0] : null;
  if (age && age.state !== 'good' && !await confirmAction(t('The age check didn’t pass. Did you see that they’re 18 or older?'), { label: t('Yes, verify') })) return;
  await decide({ yes: true });
}
function decline() {
  const first = now.checks[0]?.age < 18 ? 'young' : 'id'; const sheet = $('#modalRoot');
  render(sheet, html`<div class="modal-backdrop vf-shade" data-close-modal><form id="declineForm" class="vf-sheet" role="dialog" aria-modal="true" aria-label="${t('Why not?')}">
    <span class="vf-grip"></span><h2>${t('Why not?')}</h2><p>${t('They see this reason')}</p>
    <div class="vf-card">${Object.entries(REASONS).map(([key, [i, label]]) => html`<label class="vf-row"><i>${icon(i)}</i><span class="vf-words"><b>${t(label)}</b></span><input type="radio" name="reason" value="${key}" ${key === first ? raw('checked') : ''}></label>`)}</div>
    <input class="vf-own" name="words" maxlength="200" placeholder="${t('Write a reason')}" aria-label="${t('Write a reason')}" hidden>
    <button class="vf-again" type="button" id="vfAgain"><span>${t('Can apply again')}</span><span class="vf-when" id="vfWhen"></span></button>
    <button class="vf-main vf-red" type="submit">${t('Decline')}</button></form></div>`);
  const form = $('#declineForm'); form.dataset.wait = '30'; const chosen = () => form.elements.reason.value;
  const show = () => { const own = chosen() === 'own'; const days = own ? Number(form.dataset.wait) : REASONS[chosen()][2]; form.elements.words.hidden = !own; form.elements.words.required = own; $('#vfWhen').textContent = days ? t('After 30 days') : t('Now'); $('#vfAgain').disabled = !own; };
  form.addEventListener('change', () => { show(); if (chosen() === 'own') form.elements.words.focus(); }); $('#vfAgain').addEventListener('click', () => { form.dataset.wait = form.dataset.wait === '30' ? '0' : '30'; show(); }); show();
}
function age() {
  openModal(t('Age'), html`<p>${t('Look at the date of birth on the photo first.')}</p>${formActions(cancelButton(), button(t('Under 18'), { action: 'under' }), button(t('18 or older'), { action: 'adult', kind: 'primary' }))}`);
}
const take = (id) => openModal(t('Take the badge'), html`<form id="takeForm" data-id="${id}"><div class="form-grid"><div class="field wide"><label for="f_reason">${t('Reason')}</label><input id="f_reason" name="reason" maxlength="200" required><span class="hint">${t('They see this reason')}</span></div></div>${formActions(cancelButton(), button(t('Take the badge'), { type: 'submit', kind: 'danger' }))}</form>`);

export default {
  id: 'verify',
  title: 'Verification requests',
  group: 'admin',
  access: 'owner',
  icon: ICONS.shield,
  load,
  actions: {
    refresh: () => reload(), back: () => go('verify'), open: (id) => go('verify', { id }), photo: openPhoto, decline, accept, age, take,
    adult: () => { closeModal(); setAge(now, { state: 'good', sure: true }); }, under: () => { closeModal(); setAge(now, { state: 'bad', age: undefined }); decline(); $('#declineForm').elements.reason.value = 'young'; $('#declineForm').dispatchEvent(new Event('change')); },
    handled: async (id) => { await api(`${API}/reports/${id}`, { method: 'POST', body: {} }); reload(); },
  },
  forms: {
    declineForm: (form) => { const v = formValues(form); return decide({ yes: false, reason: v.reason, words: v.words, wait: form.dataset.wait === '30' }); },
    takeForm: async (form) => { await api(API + '/take', { method: 'POST', body: { account: Number(form.dataset.id), reason: formValues(form).reason } }); closeModal(); toast(t('Badge taken')); refreshRequests(); if (now) go('verify'); else reload(); },
  },
};
