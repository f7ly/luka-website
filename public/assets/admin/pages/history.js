/** Activity log: every change made in the studio, newest first. */
import { api } from '../core/api.js';
import { html, render } from '../core/dom.js';
import { dateTime } from '../core/format.js';
import { t } from '../core/i18n.js';
import { badge, button, confirmAction, empty, pageHeading, table, toast } from '../core/ui.js';
import { reload } from '../core/router.js';

async function load(view) {
  const { activity = [] } = await api('/api/admin/activity?limit=100');
  render(view, html`
    ${pageHeading(t('Activity log'), { intro: t('Every change made in the studio, newest first. The last 100 changes are shown.') })}
    ${activity.length
      ? table([t('When'), t('Action'), t('What changed'), ''], activity.map((x) => html`
          <tr><td>${dateTime(x.created_at)}</td><td>${badge(x.action === 'invited' ? 'invited_action' : x.action)}</td><td>${x.detail}</td><td>${x.undo ? button(t('Undo'), { action: 'undo', id: x.undo }) : ''}</td></tr>`))
      : empty(t('Nothing recorded yet'), t('Changes you make appear here.'))}`);
}

export default {
  id: 'history',
  title: 'Activity log',
  group: 'admin',
  access: 'managers',
  icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  load,
  actions: {
    undo: async (id) => {
      if (!(await confirmAction(t('Undo this? It goes back to how it was before.'), { label: t('Undo') }))) return;
      try { await api('/api/admin/app/powers/' + Number(id) + '/undo', { method: 'POST', body: {} }); toast(t('Undone')); } catch (error) { toast(error.message, { error: true }); }
      reload();
    },
  },
};
