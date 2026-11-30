/** Milestones: achievements recorded by hand, with where they were seen. */
import { api } from '../core/api.js';
import { formValues, html, render } from '../core/dom.js';
import { date } from '../core/format.js';
import { t } from '../core/i18n.js';
import { reload } from '../core/router.js';
import {
  badge, button, cancelButton, closeModal, confirmAction, empty, formActions, input, openModal,
  pageHeading, select, table, textarea, toast,
} from '../core/ui.js';

let milestones = [];

const row = (m) => html`
  <tr>
    <td><span class="table-title">${m.title}</span><br><small class="muted">${m.description || ''}</small></td>
    <td>${date(m.milestone_date)}</td>
    <td>${m.source || '—'}</td>
    <td>${badge(Number(m.published) ? 'published' : 'private')}</td>
    <td><div class="row-actions">
      ${button(t('Edit'), { action: 'edit', id: m.id, kind: 'small' })}
      ${button(t('Delete'), { action: 'remove', id: m.id, kind: 'small danger' })}
    </div></td>
  </tr>`;

async function load(view) {
  ({ milestones = [] } = await api('/api/admin/milestones'));
  render(view, html`
    ${pageHeading(t('Milestones'), { actions: button(t('Add milestone'), { action: 'add', kind: 'primary' }) })}
    ${milestones.length
      ? table([t('Achievement'), t('Date'), t('Source'), t('Visibility'), ''], milestones.map(row))
      : empty(t('No milestones yet'))}`);
}

function openForm(m = {}) {
  openModal(m.id ? t('Edit milestone') : t('Add milestone'), html`
    <form id="milestoneForm" data-id="${m.id || ''}">
      <div class="form-grid">
        ${input(t('Achievement'), 'title', m.title, { required: true })}
        ${input(t('Date'), 'milestone_date', m.milestone_date, { type: 'date' })}
        ${input(t('Source'), 'source', m.source, { placeholder: t('e.g. Spotify for Artists') })}
        ${input(t('Image link'), 'artwork_url', m.artwork_url, { type: 'url', placeholder: 'https://' })}
        ${textarea(t('Details'), 'description', m.description)}
        ${select(t('Visibility'), 'published', String(m.published ?? 0), [['0', t('Private')], ['1', t('Published')]])}
      </div>
      ${formActions(cancelButton(), button(t('Save'), { type: 'submit', kind: 'primary' }))}
    </form>`);
}

const find = (id) => milestones.find((m) => String(m.id) === String(id));

export default {
  id: 'milestones',
  title: 'Milestones',
  group: 'growth',
  access: 'workspace',
  icon: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>',
  load,
  actions: {
    add: () => openForm(),
    edit: (id) => openForm(find(id)),
    remove: async (id) => {
      if (!(await confirmAction(t('Delete this {item}? This cannot be undone.', { item: find(id)?.title || '' }), { danger: true }))) return;
      await api(`/api/admin/milestones/${id}`, { method: 'DELETE' });
      toast(t('Deleted'));
      reload();
    },
  },
  forms: {
    milestoneForm: async (form) => {
      const values = { ...formValues(form), published: Number(form.elements.published.value) };
      const id = form.dataset.id;
      await api(`/api/admin/milestones${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: values });
      closeModal();
      toast(t('Milestone saved'));
      reload();
    },
  },
};
