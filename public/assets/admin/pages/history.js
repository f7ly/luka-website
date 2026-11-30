/** Activity log: every change made in the studio, newest first. */
import { api } from '../core/api.js';
import { html, render } from '../core/dom.js';
import { dateTime } from '../core/format.js';
import { t } from '../core/i18n.js';
import { badge, empty, pageHeading, table } from '../core/ui.js';

async function load(view) {
  const { activity = [] } = await api('/api/admin/activity?limit=100');
  render(view, html`
    ${pageHeading(t('Activity log'), { intro: t('Every change made in the studio, newest first. The last 100 changes are shown.') })}
    ${activity.length
      ? table([t('When'), t('Action'), t('What changed')], activity.map((x) => html`
          <tr><td>${dateTime(x.created_at)}</td><td>${badge(x.action === 'invited' ? 'invited_action' : x.action)}</td><td>${x.detail}</td></tr>`))
      : empty(t('Nothing recorded yet'), t('Changes you make appear here.'))}`);
}

export default {
  id: 'history',
  title: 'Activity log',
  group: 'admin',
  access: 'managers',
  icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  load,
};
