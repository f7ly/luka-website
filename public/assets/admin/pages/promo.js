/** Promo: plans for promoting a release (dates, budget, goal, destination). */
import { api } from '../core/api.js';
import { formValues, html, render } from '../core/dom.js';
import { date, money, num } from '../core/format.js';
import { t } from '../core/i18n.js';
import { reload } from '../core/router.js';
import {
  badge, button, cancelButton, closeModal, confirmAction, empty, formActions, input, kpi, kpis, openModal,
  pageHeading, select, table, textarea, toast,
} from '../core/ui.js';

const TYPES = [['release', 'Release'], ['pre_save', 'Pre-save'], ['social', 'Social media'], ['video', 'Video'], ['playlist_pitch', 'Playlist pitching'], ['other', 'Other']];
const STATUSES = ['draft', 'planned', 'active', 'paused', 'completed'];
const typeName = (key) => t((TYPES.find(([value]) => value === key) || [key, key])[1]);

let campaigns = [];

const row = (c) => html`
  <tr>
    <td><span class="table-title">${c.title}</span><br><small class="muted">${c.goal || ''}</small></td>
    <td>${typeName(c.campaign_type)}</td>
    <td>${badge(c.status)}</td>
    <td>${date(c.start_date)} – ${date(c.end_date)}</td>
    <td>${money(c.budget)}</td>
    <td><div class="row-actions">
      ${button(t('Edit'), { action: 'edit', id: c.id, kind: 'small' })}
      ${button(t('Delete'), { action: 'remove', id: c.id, kind: 'small danger' })}
    </div></td>
  </tr>`;

async function load(view) {
  ({ campaigns = [] } = await api('/api/admin/campaigns'));
  const total = campaigns.reduce((sum, c) => sum + Number(c.budget || 0), 0);
  render(view, html`
    ${pageHeading(t('Promo'), { actions: button(t('New campaign'), { action: 'add', kind: 'primary' }) })}
    ${kpis([
      kpi(t('All campaigns'), num(campaigns.length)),
      kpi(t('Running now'), num(campaigns.filter((c) => c.status === 'active').length)),
      kpi(t('Coming up'), num(campaigns.filter((c) => ['draft', 'planned'].includes(c.status)).length)),
      kpi(t('Total budget'), money(total)),
    ])}
    ${campaigns.length
      ? table([t('Campaign'), t('Type'), t('Status'), t('Dates'), t('Budget'), ''], campaigns.map(row))
      : empty(t('No campaigns yet'))}`);
}

function openForm(c = {}) {
  openModal(c.id ? t('Edit campaign') : t('New campaign'), html`
    <form id="campaignForm" data-id="${c.id || ''}">
      <div class="form-grid">
        ${input(t('Name'), 'title', c.title, { required: true })}
        ${select(t('Type'), 'campaign_type', c.campaign_type || 'release', TYPES.map(([key, label]) => [key, t(label)]))}
        ${select(t('Status'), 'status', c.status || 'draft', STATUSES.map((key) => [key, t(key[0].toUpperCase() + key.slice(1))]))}
        ${input(t('Budget (SAR)'), 'budget', c.budget || 0, { type: 'number' })}
        ${input(t('Start date'), 'start_date', c.start_date, { type: 'date' })}
        ${input(t('End date'), 'end_date', c.end_date, { type: 'date' })}
        ${input(t('Where people should go'), 'landing_url', c.landing_url, { type: 'url', placeholder: 'https://' })}
        ${input(t('Goal'), 'goal', c.goal)}
        ${textarea(t('Notes'), 'notes', c.notes)}
      </div>
      ${formActions(cancelButton(), button(t('Save'), { type: 'submit', kind: 'primary' }))}
    </form>`);
}

const find = (id) => campaigns.find((c) => String(c.id) === String(id));

export default {
  id: 'promo',
  title: 'Promo',
  group: 'growth',
  access: 'workspace',
  icon: '<path d="M3 11v2l13 5V6z"/><path d="M16 9a3 3 0 0 1 0 6M7 14l1 6h3l-1-5"/>',
  load,
  actions: {
    add: () => openForm(),
    edit: (id) => openForm(find(id)),
    remove: async (id) => {
      if (!(await confirmAction(t('Delete this {item}? This cannot be undone.', { item: find(id)?.title || '' }), { danger: true }))) return;
      await api(`/api/admin/campaigns/${id}`, { method: 'DELETE' });
      toast(t('Deleted'));
      reload();
    },
  },
  forms: {
    campaignForm: async (form) => {
      const values = { ...formValues(form), budget: Number(form.elements.budget.value || 0) };
      const id = form.dataset.id;
      await api(`/api/admin/campaigns${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: values });
      closeModal();
      toast(t('Campaign saved'));
      reload();
    },
  },
};
