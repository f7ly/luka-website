/** Messages: support tickets from the website, plus saved quick replies. */
import { api } from '../core/api.js';
import { $, $$, html, render } from '../core/dom.js';
import { dateTime, num } from '../core/format.js';
import { t } from '../core/i18n.js';
import { reportTickets } from '../core/notifications.js';
import { role } from '../core/session.js';
import { reload } from '../core/router.js';
import { isWaiting, lastSender, replies } from '../core/tickets.js';
import { badge, button, empty, formActions, kpi, kpis, pageHeading, panel, toast } from '../core/ui.js';

let tickets = [];

const canEditReplies = () => ['owner', 'admin', 'support'].includes(role());

// Tickets from the app: the listener's picture, name and badge.
function listenerHead(person) {
  const pic = /^\/media\//.test(person.avatar || '')
    ? html`<img class="ticket-card-avatar" src="${person.avatar}" alt="">`
    : html`<span class="ticket-card-avatar">${(person.name || '?').slice(0, 1).toUpperCase()}</span>`;
  return html`${pic}<span>${person.name}</span>${person.verified === 'official' ? html`<img class="ticket-card-badge" src="/assets/brand/official-dark.svg" alt="">` : person.verified ? html`<svg class="ticket-card-badge" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="${person.verified === 'pink' ? '#ff5fa8' : '#4cb3ff'}"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>` : ''}<small class="ticket-card-from">${t('From the app')}</small>`;
}

function card(ticket) {
  const waiting = isWaiting(ticket);
  const id = String(ticket.id);
  const preview = String(ticket.message || '').trim().slice(0, 190);
  return html`
    <article class="ticket-card ${waiting ? 'is-waiting' : ''}">
      <div class="ticket-card-main">
        <div class="ticket-card-top"><span class="ticket-number">#${id}</span>${badge(waiting ? 'waiting' : ticket.status)}${ticket.ai_mode ? html`<span class="ticket-ai-chip">${t('Auto reply is answering')}</span>` : ticket.ai_handoff ? html`<span class="ticket-ai-chip is-handoff">${t('Handed over by auto reply')}</span>` : ''}</div>
        <h3 class="ticket-card-who">${ticket.listener ? listenerHead(ticket.listener) : (ticket.name || t('Visitor'))}</h3>
        <p class="ticket-card-preview">${preview || t('No message text')}</p>
        <div class="ticket-card-foot">
          <span>${t('{n} replies', { n: num(replies(ticket).length) })}</span>
          <span>${t('Last activity')} ${dateTime(ticket.updated_at || ticket.created_at)}</span>
          <span>${lastSender(ticket) === 'admin' ? t('Last reply: you') : t('Last reply: visitor')}</span>
        </div>
      </div>
      <a class="btn small ${waiting ? 'primary' : ''}" href="/ticket.html?id=${encodeURIComponent(id)}&admin=1">${waiting ? t('Reply') : t('Open')}</a>
    </article>`;
}

function filtered(view) {
  const query = String($('#ticketSearch', view).value || '').trim().toLowerCase();
  const status = $('#ticketStatusFilter', view).value;
  return tickets
    .filter((tk) => {
      const text = [tk.id, tk.name, tk.message].join(' ').toLowerCase();
      const statusOk = status === 'all' || (status === 'waiting' ? isWaiting(tk) : tk.status === status);
      return statusOk && (!query || text.includes(query));
    })
    .sort((a, b) => Number(isWaiting(b)) - Number(isWaiting(a))
      || new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));
}

function refreshList(view) {
  const list = filtered(view);
  render($('#ticketCards', view), list.length ? list.map(card) : html`<div class="ticket-empty">${t('No messages match this view.')}</div>`);
  $('#ticketResultCount', view).textContent = t('{shown} of {total}', { shown: num(list.length), total: num(tickets.length) });
}

const replyRow = (item) => html`
  <div class="quick-reply-item">
    <input name="qr_title" maxlength="60" placeholder="${t('Short name')}" value="${item?.title || ''}">
    <textarea name="qr_text" rows="2" placeholder="${t('Reply text')}">${item?.text || ''}</textarea>
    <button type="button" class="btn small danger" data-action="remove-reply">${t('Remove')}</button>
  </div>`;

function quickReplies(list) {
  if (!canEditReplies()) {
    return list.length
      ? list.map((x) => html`<div class="list-row"><div class="grow"><b>${x.title || ''}</b><small>${x.text}</small></div></div>`)
      : empty(t('No quick replies yet'));
  }
  return html`
    <form id="quickRepliesForm">
      <div id="quickReplyList">${(list.length ? list : [null]).map(replyRow)}</div>
      ${formActions(button(t('Add a reply'), { action: 'add-reply' }), button(t('Save quick replies'), { type: 'submit', kind: 'primary' }))}
    </form>`;
}

async function load(view) {
  const [list, saved, ai] = await Promise.all([
    api('/api/admin/tickets'),
    api('/api/admin/tickets/quick-replies').catch(() => ({ quickReplies: [] })),
    api('/api/admin/tickets/ai').catch(() => ({ on: false, ready: false })),
  ]);
  tickets = Array.isArray(list.tickets) ? list.tickets : [];
  const count = (status) => tickets.filter((tk) => tk.status === status).length;

  render(view, html`
    ${pageHeading(t('Messages'), { intro: t('Support tickets sent from the website. Messages waiting for your reply are listed first.') })}
    ${kpis([
      kpi(t('Waiting for reply'), num(tickets.filter(isWaiting).length)),
      kpi(t('In progress'), num(count('in_progress'))),
      kpi(t('Closed'), num(count('closed'))),
      kpi(t('All messages'), num(tickets.length)),
    ])}
    ${panel(t('Conversations'), html`
      <div class="ticket-inbox-toolbar">
        <input id="ticketSearch" type="search" autocomplete="off" placeholder="${t('Search by number, name or message')}" aria-label="${t('Search messages')}">
        <select id="ticketStatusFilter" aria-label="${t('Filter messages')}">
          <option value="all">${t('All')}</option>
          <option value="waiting">${t('Waiting for reply')}</option>
          <option value="open">${t('Open')}</option>
          <option value="in_progress">${t('In progress')}</option>
          <option value="closed">${t('Closed')}</option>
        </select>
      </div>
      <div class="ticket-list-heading"><span id="ticketResultCount"></span></div>
      <div id="ticketCards" class="ticket-cards"></div>`,
      { note: t('Closed tickets are deleted automatically one day after they close.') })}
    ${panel(t('Auto replies'), html`
      <div class="list-row">
        <div class="grow">
          <b>${!ai.ready ? t('Waiting for its key') : ai.on ? t('On: auto replies answer new tickets from the app first') : t('Off: tickets wait for you')}</b>
          <small>${t('It hands the ticket to you when the listener asks for a person, and stops on a ticket as soon as you reply.')}</small>
        </div>
        ${ai.ready ? button(ai.on ? t('Turn off') : t('Turn on'), { action: 'toggle-ai', id: ai.on ? 'off' : 'on', kind: ai.on ? '' : 'primary' }) : ''}
      </div>`)}
    ${panel(t('Quick replies'), quickReplies(Array.isArray(saved.quickReplies) ? saved.quickReplies : []),
      { note: t('Saved answers you can insert while replying to a ticket.') })}`);

  refreshList(view);
  reportTickets(tickets);
  // Live: the list is read again every second while this page is open, so new tickets and
  // replies show up without reloading. Stops by itself when you leave the page.
  let last = JSON.stringify(tickets.map((tk) => [tk.id, tk.status, tk.updated_at, tk.user_replies]));
  let busy = false;
  const timer = setInterval(async () => {
    if (!document.contains(view) || !$('#ticketCards', view)) { clearInterval(timer); return; }
    if (document.hidden || busy) return;
    busy = true;
    try {
      const next = await api('/api/admin/tickets');
      const list = Array.isArray(next.tickets) ? next.tickets : [];
      const sig = JSON.stringify(list.map((tk) => [tk.id, tk.status, tk.updated_at, tk.user_replies]));
      if (sig !== last) {
        last = sig;
        tickets = list;
        refreshList(view);
        reportTickets(tickets);
      }
    } catch { /* try again next second */ } finally { busy = false; }
  }, 1000);
  $('#ticketSearch', view).addEventListener('input', () => refreshList(view));
  $('#ticketStatusFilter', view).addEventListener('change', () => refreshList(view));
}

export default {
  id: 'tickets',
  title: 'Messages',
  group: 'inbox',
  access: 'tickets',
  icon: '<path d="M4 5h16v11H9l-5 4z"/>',
  load,
  actions: {
    'add-reply': () => {
      const list = $('#quickReplyList');
      list.insertAdjacentHTML('beforeend', String(replyRow(null)));
      $$('input', list).at(-1)?.focus();
    },
    'remove-reply': (_id, el) => el.closest('.quick-reply-item').remove(),
    'toggle-ai': async (id) => {
      await api('/api/admin/tickets/ai', { method: 'PUT', body: { on: id === 'on' } });
      toast(id === 'on' ? t('Auto replies on') : t('Auto replies off'));
      reload();
    },
  },
  forms: {
    quickRepliesForm: async (form) => {
      const rows = $$('.quick-reply-item', form)
        .map((row) => ({ title: row.querySelector('[name=qr_title]').value.trim(), text: row.querySelector('[name=qr_text]').value.trim() }))
        .filter((row) => row.text);
      await api('/api/admin/tickets/quick-replies', { method: 'PUT', body: { quickReplies: rows } });
      toast(t('Quick replies saved'));
    },
  },
};
