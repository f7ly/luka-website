/** WhatsApp: the number that sends codes and ticket alerts. The owner's alone. */
import { api } from '../core/api.js';
import { formValues, html, render } from '../core/dom.js';
import { dateTime, num } from '../core/format.js';
import { t } from '../core/i18n.js';
import { reload } from '../core/router.js';
import { button, cancelButton, closeModal, empty, formActions, input, kpi, kpis, notice, openModal, pageHeading, panel, segmented, textarea, toast } from '../core/ui.js';

const WHY = {
  link: 'The number isn’t linked. Link it, then try again.',
  day: 'The day’s limit was reached.',
  busy: 'The number is busy. Try again in a moment.',
  gone: 'This number isn’t on WhatsApp.',
  line: 'The connection to WhatsApp failed.',
  unanswered: 'WhatsApp didn’t answer.',
  phone: 'Write a Gulf mobile number.',
  linked: 'The number is already linked.',
  empty: 'Write the message.',
  long: 'The message is too long.',
};
const NAMES = { code: 'Sign-in code', ticket_new: 'Ticket opened', ticket_reply: 'Reply on a ticket', ticket_in_progress: 'Ticket in progress', ticket_closed: 'Ticket closed', ticket_open: 'Ticket opened again', ticket_state: 'Ticket state changed' };
const STATES = { sending: ['Sending', 'warn'], sent: ['Sent', 'good'], delivered: ['Delivered', 'good'], failed: ['Failed', 'bad'] };
const reason = (r, needs = '') => (r.why === 'needs' ? t('Keep {x} in the message.', { x: '{' + needs + '}' }) : t(WHY[r.why] || WHY.line));
const state = (s) => html`<span class="badge ${STATES[s]?.[1] || ''}">${t(STATES[s]?.[0] || s)}</span>`;
const line = (name, value) => html`<li class="media-row"><div class="media-info grow"><b>${name}</b></div>${value}</li>`;
const row = (name, about, value) => html`<li class="media-row"><div class="media-info grow"><b>${name}</b><small style="white-space:normal">${about}</small></div>${value}</li>`;

let words = [];
async function load(view) {
  const d = await api('/api/admin/whatsapp'); words = d.words;
  render(view, html`
    ${pageHeading(t('WhatsApp'), { actions: html`${d.linked ? button(t('Send me a code'), { action: 'try' }) : ''}${button(t('Refresh'), { action: 'refresh' })}` })}
    ${d.linked ? '' : notice(t('The number isn’t linked, so nothing is being sent.'), { error: true })}
    ${kpis([kpi(t('Sent today'), num(d.today.sent + d.today.delivered), t('of {n}', { n: num(d.today.most) })), kpi(t('Failed today'), num(d.today.failed)), kpi(t('Codes in 24 hours'), num(d.codes.asked), t('{n} entered right', { n: num(d.codes.right) })), kpi(t('Free use today'), Math.round((d.today.spent / d.today.mostSpent) * 100) + '%')])}
    ${panel(t('The number'), html`<ul class="media-list">
      ${line(t('Connection'), html`<span class="badge ${d.linked ? 'good' : 'bad'}">${d.linked ? t('Linked') : t('Not linked')}</span>${d.linked ? '' : button(t('Link the number'), { action: 'link', kind: 'small primary' })}`)}
      ${line(t('Last connected'), html`<span>${dateTime(d.seen)}</span>`)}
      ${line(t('Signing in with a number'), html`<span class="badge ${d.everyone ? 'good' : ''}">${d.everyone ? t('Open to everyone') : t('Trial numbers only')}</span>`)}</ul>`)}
    ${panel(t('Message texts'), html`<ul class="media-list">${d.words.map((w) => html`
      <li class="media-row"><div class="media-info grow"><b>${t(NAMES[w.kind] || w.kind)}</b><small dir="rtl" style="white-space:pre-line">${w.ar}</small></div>${button(t('Edit'), { action: 'words', id: w.kind, kind: 'small' })}</li>`)}</ul>`)}
    ${panel(t('Sending log'), d.log.length ? html`<ul class="media-list">${d.log.map((r) => row(t(NAMES[r.kind] || r.kind), html`${dateTime(r.at)}<br><bdi dir="ltr">+${r.who}</bdi>${r.why ? html`<br>${reason(r)}` : ''}${r.tries > 1 ? html`<br>${t('Tried {n} times', { n: num(r.tries) })}` : ''}`, state(r.state)))}</ul>` : empty(t('Nothing sent yet')))}
    ${panel(t('People with a number'), d.people.length ? html`<ul class="media-list">${d.people.map((p) => row(p.name || p.username, html`${p.username ? html`<bdi dir="ltr">@${p.username}</bdi><br>` : ''}<bdi dir="ltr">${p.phone}</bdi>`, html`<small>${dateTime(p.at)}</small>`))}</ul>` : empty(t('Nobody yet')))}`);
}

const ask = (body) => api('/api/admin/whatsapp', { method: 'POST', body, timeout: 40_000 });
async function send(body, said, needs) { const r = await ask(body); if (!r.ok) throw new Error(reason(r, needs)); closeModal(); toast(said); }

function tryForm() {
  const box = openModal(t('Send me a code'), html`
    <form id="tryForm"><div class="form-grid">${input(t('Your number'), 'phone', '', { required: true, wide: true, placeholder: '05' })}${segmented(t('Language'), 'lang', 'ar', [['ar', 'العربية'], ['en', 'English']])}</div>
      ${formActions(cancelButton(), button(t('Send'), { type: 'submit', kind: 'primary' }))}</form>`).querySelector('[name=phone]');
  Object.entries({ inputmode: 'tel', autocomplete: 'off', dir: 'ltr' }).forEach(([k, v]) => box.setAttribute(k, v));
}
function wordsForm(kind) {
  const w = words.find((x) => x.kind === kind); if (!w) return;
  const m = openModal(t(NAMES[kind] || kind), html`
    <form id="wordsForm" data-id="${kind}"><div class="form-grid">${textarea('العربية', 'ar', w.ar, { rows: 7 })}${textarea('English', 'en', w.en, { rows: 7 })}</div>
      ${formActions(cancelButton(), button(t('Save'), { type: 'submit', kind: 'primary' }))}</form>`);
  m.querySelector('[name=ar]').dir = 'rtl'; m.querySelector('[name=en]').dir = 'ltr';
}

export default {
  id: 'whatsapp',
  title: 'WhatsApp',
  group: 'admin',
  access: 'owner',
  icon: '<path d="M4 20l1.300-4A8 8 0 1 1 8.200 19z"/><path d="M9 9.200c0 3 2.800 5.800 5.800 5.800l1-1.700-2-1.100-.9.800a4.500 4.500 0 0 1-2-2l.8-.9-1.100-2z"/>',
  load,
  actions: {
    refresh: () => reload(), try: tryForm, words: wordsForm,
    link: async () => {
      const r = await ask({ do: 'link' }); if (!r.ok) throw new Error(reason(r));
      openModal(t('Link the number'), html`<p>${t('On the alerts phone: WhatsApp › Linked devices › Link a device › Link with phone number, then type this code.')}</p><p dir="ltr" style="font-size:34px;font-weight:700;text-align:center;letter-spacing:3px;margin:18px 0">${r.code}</p>${formActions(cancelButton())}`);
    },
  },
  forms: {
    tryForm: async (form) => { const v = formValues(form); await send({ do: 'try', phone: v.phone, lang: v.lang }, t('Sent. Look at your WhatsApp.')); reload(); },
    wordsForm: async (form) => {
      const kind = form.dataset.id; const w = words.find((x) => x.kind === kind); const v = formValues(form);
      for (const lang of ['ar', 'en']) if (v[lang] !== w[lang]) { if (!String(v[lang] || '').trim()) throw new Error(t(WHY.empty)); const r = await ask({ do: 'words', kind, lang, text: v[lang] }); if (!r.ok) throw new Error(reason(r, w.needs)); }
      closeModal(); toast(t('Saved')); reload();
    },
  },
};
