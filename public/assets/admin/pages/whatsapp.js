/** WhatsApp: the number that sends codes and ticket alerts. The owner's alone. */
import { api } from '../core/api.js';
import { formValues, html, render } from '../core/dom.js';
import { date } from '../core/format.js';
import { t } from '../core/i18n.js';
import { reload } from '../core/router.js';
import { button, cancelButton, closeModal, empty, formActions, input, notice, openModal, pageHeading, panel, toast } from '../core/ui.js';

const WHY = {
  key: 'The key has ended or is wrong. Make a new one in Meta and put it in WHATSAPP_TOKEN.',
  allowed: 'The key isn’t allowed to do this. Give its user full control of the WhatsApp account and the app.',
  id: 'Meta doesn’t know this ID, or the key can’t see it.',
  list: 'This number isn’t in the test list at Meta.',
  pay: 'Meta needs a payment method, or the payment has a problem.',
  template: 'The template is missing from this WhatsApp account, or it isn’t approved.',
  register: 'The number isn’t registered yet. Press Register the number.',
  pin: 'That PIN is wrong. The number already has a PIN of its own.',
  pinWait: 'Too many wrong PINs. Wait, then try again.',
  verify: 'The number has to be verified in Meta first.',
  many: 'Too many tries. Wait, then try again.',
  gone: 'The number was just removed from WhatsApp. Wait 5 minutes, then try again.',
  reach: 'This number can’t be reached on WhatsApp.',
  stopped: 'Meta stopped this account. Look at the message in WhatsApp Manager.',
  same: 'A number can’t send to itself.',
  busy: 'Meta didn’t answer. Try again in a little while.',
  phone: 'Write a Gulf mobile number.',
  sixDigits: 'The PIN is 6 digits.',
  noCopy: 'No other account has this message to copy.',
  company: 'The company didn’t send it. Try again in a little while.',
  companyKey: 'The company’s key is wrong. Copy it again into AUTHENTICA_KEY.',
  noCompany: 'There’s no key yet. Put it in AUTHENTICA_KEY.',
  other: 'Meta said no.',
};
const reason = (r) => (r.said || t(WHY[r.why] || WHY.other)) + (r.no ? ` (${r.no})` : '');
const mark = (good, yes, no) => html`<span class="badge ${good ? 'good' : 'bad'}">${good ? yes : no}</span>`;
const template = (state, id, name) => (!state ? button(t('Add'), { action: name, id, kind: 'small' }) : state === 'APPROVED' ? mark(true, t('Approved')) : html`<span class="badge ${state === 'PENDING' ? 'warn' : 'bad'}">${state === 'PENDING' ? t('In review') : t('Rejected')}</span>`);
const line = (name, value) => html`<li class="media-row"><div class="media-info grow"><b>${name}</b></div>${value}</li>`;

const number = (n) => html`
  <li class="media-row" style="flex-wrap:wrap"><div class="media-info" style="flex:1 0 100%"><b dir="ltr">${n.phone}</b><small>${n.name}</small></div>
    ${n.using ? html`<span class="badge good">${t('Sending from it')}</span>` : ''}
    ${mark(n.status === 'CONNECTED' && n.cloud, t('Connected'), t('Not registered'))}
    <div class="row-actions">
      ${button(t('Register the number'), { action: 'register', id: n.id, kind: 'small' })}
      ${button(t('Send me a code'), { action: 'try', id: n.id, kind: 'small' })}
    </div></li>`;

const account = (a) => panel(a.name || a.id, html`
  ${a.why ? notice(reason(a), { error: true }) : ''}
  <ul class="media-list">
    ${a.numbers.map(number)}
    ${a.templates ? html`${line(t('Code message'), template(a.templates.login_code, a.id, 'codeMessage'))}${line(t('Ticket message'), template(a.templates.ticket_reply, a.id, 'ticketMessage'))}` : ''}
    ${line(t('Delivery reports'), a.reports ? mark(true, t('On')) : button(t('Turn on'), { action: 'reports', id: a.id, kind: 'small' }))}
  </ul>`, { aside: html`<small dir="ltr">${a.id}</small>` });

let typed = '';
async function load(view) {
  const d = await api('/api/admin/whatsapp' + (typed ? '?account=' + typed : ''));
  render(view, html`
    ${pageHeading(t('WhatsApp'), { actions: button(t('Refresh'), { action: 'refresh' }) })}
    ${d.key.ok ? '' : notice(d.key.set ? reason(d.key) : t('There’s no key yet. Put it in WHATSAPP_TOKEN.'), { error: true })}
    ${panel(t('Sending company'), html`<ul class="media-list">${line('Authentica', html`${mark(d.company, t('Sending from it'), t('Not added'))}${d.company ? button(t('Send me a code'), { action: 'tryCompany', kind: 'small' }) : ''}`)}</ul>`)}
    ${panel('', html`<ul class="media-list">
      ${line(t('Key'), html`${d.key.ok && d.key.until ? html`<small>${t('Ends')} ${date(d.key.until)}</small>` : ''}${mark(d.key.ok, d.key.until ? t('Working') : t('Permanent'), t('Not working'))}`)}
      ${(d.key.missing || []).map((m) => line(m, mark(false, '', t('Missing'))))}
      ${line(t('Signing in with a number'), html`<span class="badge ${d.open ? 'good' : ''}">${d.open ? t('Open to everyone') : t('Only you')}</span>`)}</ul>`)}
    ${d.accounts.map(account)}
    ${d.key.ok && !d.accounts.length ? empty(t('The key has no WhatsApp account')) : ''}
    ${d.key.ok ? panel(t('Another account'), html`<form id="accountForm"><div class="form-grid">${input(t('WhatsApp account ID'), 'account', typed, { required: true })}</div>
      ${formActions(button(t('Show'), { type: 'submit' }))}</form>`) : ''}`);
}

const numeric = (modal, name, more) => { const box = modal.querySelector(`[name=${name}]`); Object.entries({ inputmode: 'numeric', autocomplete: 'off', dir: 'ltr', ...more }).forEach(([k, v]) => box.setAttribute(k, v)); };
const registerForm = (id) => numeric(openModal(t('Register the number'), html`
  <form id="registerForm" data-id="${id}"><div class="form-grid">${input(t('A 6-digit PIN'), 'pin', '', { required: true, wide: true })}</div>
    ${notice(t('Keep this PIN: Meta asks for it if the number is registered again. It isn’t saved here.'))}
    ${formActions(cancelButton(), button(t('Register the number'), { type: 'submit', kind: 'primary' }))}</form>`), 'pin', { maxlength: '6', pattern: '[0-9]{6}' });
const tryForm = (id) => numeric(openModal(t('Send me a code'), html`
  <form id="tryForm" data-id="${id}"><div class="form-grid">${input(t('Your number'), 'phone', '', { required: true, wide: true, placeholder: '05' })}</div>
    ${formActions(cancelButton(), button(t('Send'), { type: 'submit', kind: 'primary' }))}</form>`), 'phone', { inputmode: 'tel' });

async function send(body, said) {
  const r = await api('/api/admin/whatsapp', { method: 'POST', body, timeout: 30_000 });
  if (!r.ok) throw new Error(reason(r));
  closeModal(); toast(said);
}

export default {
  id: 'whatsapp',
  title: 'WhatsApp',
  group: 'admin',
  access: 'owner',
  icon: '<path d="M4 20l1.300-4A8 8 0 1 1 8.200 19z"/><path d="M9 9.200c0 3 2.800 5.800 5.800 5.800l1-1.700-2-1.100-.9.800a4.500 4.500 0 0 1-2-2l.8-.9-1.100-2z"/>',
  load,
  actions: {
    refresh: () => reload(), register: registerForm, try: tryForm, tryCompany: () => tryForm('company'),
    codeMessage: async (id) => { await send({ do: 'template', id, name: 'login_code' }, t('Sent to Meta for approval')); reload(); },
    ticketMessage: async (id) => { await send({ do: 'template', id, name: 'ticket_reply' }, t('Sent to Meta for approval')); reload(); },
    reports: async (id) => { await send({ do: 'reports', id }, t('Turned on')); reload(); },
  },
  forms: {
    accountForm: async (form) => { typed = String(formValues(form).account || '').replace(/\D/g, ''); reload(); },
    registerForm: async (form) => { await send({ do: 'register', id: form.dataset.id, pin: formValues(form).pin }, t('The number is registered')); reload(); },
    tryForm: (form) => send({ do: form.dataset.id === 'company' ? 'tryCompany' : 'try', id: form.dataset.id, phone: formValues(form).phone }, t('Sent. Look at your WhatsApp.')),
  },
};
