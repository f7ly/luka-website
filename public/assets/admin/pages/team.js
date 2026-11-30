/** Team: invite people and choose what each one can do. */
import { api } from '../core/api.js';
import { formValues, html, render } from '../core/dom.js';
import { date, num } from '../core/format.js';
import { t } from '../core/i18n.js';
import { reload } from '../core/router.js';
import { getSession, isOwner } from '../core/session.js';
import {
  badge, button, cancelButton, closeModal, empty, formActions, input, kpi, kpis, notice, openModal,
  pageHeading, panel, select, table, toast,
} from '../core/ui.js';

const ROLE_HELP = [
  ['Owner', 'Everything, including the team and maintenance mode.'],
  ['Admin', 'Everything except changing other admins. Can turn maintenance on or off.'],
  ['Editor', 'Catalog, release info, player library, files, website pages and campaigns. No messages.'],
  ['Analyst', 'Can look at everything but cannot change anything.'],
  ['Support', 'Messages only: reply and change ticket status.'],
];

let members = [];

const roleOptions = () => [
  ...(isOwner() ? [['admin', t('Admin')]] : []),
  ['editor', t('Editor')], ['analyst', t('Analyst')], ['support', t('Support')],
];

const isLocked = (m) => !isOwner() && (m.role === 'admin' || Number(getSession()?.member_id) === Number(m.id));

const row = (m) => html`
  <tr>
    <td><span class="table-title">${m.full_name || m.email}</span><br><small class="muted" dir="ltr">${m.email}</small></td>
    <td>${badge(m.role)}</td>
    <td>${badge(m.status)}</td>
    <td>${date(m.last_seen_at)}</td>
    <td><div class="row-actions">
      ${isLocked(m)
        ? html`<span class="muted">${t('Owner only')}</span>`
        : html`${button(t('Change access'), { action: 'edit', id: m.id, kind: 'small' })}
            ${m.status === 'suspended' || !isOwner() ? '' : button(t('Suspend'), { action: 'suspend', id: m.id, kind: 'small danger' })}`}
    </div></td>
  </tr>`;

async function load(view) {
  ({ members = [] } = await api('/api/admin/team'));
  const count = (status) => members.filter((m) => m.status === status).length;
  render(view, html`
    ${pageHeading(t('Team'), {
      intro: t('Invite people to help and give each one only the access they need. Every request is checked against their role.'),
      actions: button(t('Invite someone'), { action: 'invite', kind: 'primary' }),
    })}
    ${kpis([
      kpi(t('Members'), num(members.length)),
      kpi(t('Active'), num(count('active'))),
      kpi(t('Invitation sent'), num(count('invited'))),
      kpi(t('Suspended'), num(count('suspended'))),
    ])}
    ${members.length
      ? table([t('Member'), t('Role'), t('Status'), t('Last active'), ''], members.map(row))
      : empty(t('No team members yet'), t('Invite someone you trust.'))}
    ${panel(t('What each role can do'), ROLE_HELP.map(([name, text]) => html`
      <div class="list-row"><div class="grow"><b>${t(name)}</b><small>${t(text)}</small></div></div>`), { className: 'role-list' })}`);
}

const inviteForm = () => openModal(t('Invite someone'), html`
  <form id="inviteForm">
    <div class="form-grid">
      ${input(t('Name'), 'full_name')}
      ${input(t('Email'), 'email', '', { type: 'email', required: true })}
      ${select(t('Role'), 'role', 'editor', roleOptions(), { wide: true })}
    </div>
    ${notice(t('They get an email with a link, choose a password, then sign in with their email.'))}
    ${formActions(cancelButton(), button(t('Send invitation'), { type: 'submit', kind: 'primary' }))}
  </form>`);

const editForm = (m) => openModal(t('Change access'), html`
  <form id="memberForm" data-id="${m.id}">
    <div class="field wide"><label>${t('Member')}</label>
      <input value="${m.full_name ? `${m.full_name} · ` : ''}${m.email}" disabled></div>
    <div class="form-grid">
      ${select(t('Role'), 'role', m.role, roleOptions())}
      ${select(t('Status'), 'status', m.status, [['invited', t('Invitation sent')], ['active', t('Active')], ['suspended', t('Suspended')]])}
    </div>
    <p class="hint">${t('Changing the role or suspending signs them out right away.')}</p>
    ${formActions(cancelButton(), button(t('Save'), { type: 'submit', kind: 'primary' }))}
  </form>`);

const find = (id) => members.find((m) => String(m.id) === String(id));

async function update(member, changes) {
  await api(`/api/admin/team/${member.id}`, { method: 'PUT', body: { full_name: member.full_name || '', role: member.role, status: member.status, ...changes } });
}

export default {
  id: 'team',
  title: 'Team',
  group: 'admin',
  access: 'managers',
  icon: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  load,
  actions: {
    invite: inviteForm,
    edit: (id) => editForm(find(id)),
    suspend: async (id) => {
      await update(find(id), { status: 'suspended' });
      toast(t('Access updated'));
      reload();
    },
  },
  forms: {
    inviteForm: async (form) => {
      const result = await api('/api/admin/team/invite', { method: 'POST', body: formValues(form) });
      closeModal();
      toast(t('Invitation sent to {email}', { email: result.email }));
      reload();
    },
    memberForm: async (form) => {
      await update(find(form.dataset.id), formValues(form));
      closeModal();
      toast(t('Access updated'));
      reload();
    },
  },
};
