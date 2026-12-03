/** System health: database, storage, sign-in and Worker checks. */
import { api } from '../core/api.js';
import { html, render } from '../core/dom.js';
import { num } from '../core/format.js';
import { t } from '../core/i18n.js';
import { reload } from '../core/router.js';
import { badge, button, empty, kpi, kpis, pageHeading, panel, table } from '../core/ui.js';

const working = (value) => (value ? t('Working') : t('Needs attention'));

async function load(view) {
  const [report, health] = await Promise.all([api('/api/admin/diagnostics'), api('/api/health')]);
  const checks = report.checks || {};
  const rows = Object.keys(checks).map((name) => html`
    <tr><td dir="ltr" class="start">${name}</td><td>${badge(checks[name] ? 'ready' : 'error')}</td>
      <td>${report.counts?.[name] != null ? num(report.counts[name]) : '—'}</td></tr>`);
  const details = { ok: health.ok, databaseReady: health.databaseReady, storageReady: health.storageReady, authConfigured: health.authConfigured, bindings: health.bindings || {} };

  render(view, html`
    ${pageHeading(t('System health'), {
      intro: t('Checks the database, file storage and sign-in setup. Run it again after changing settings in Cloudflare or Supabase.'),
      actions: button(t('Run checks again'), { action: 'refresh' }),
    })}
    ${kpis([
      kpi(t('Website server'), working(health.ok), 'Cloudflare'),
      kpi(t('Database'), working(health.databaseReady), 'Supabase'),
      kpi(t('File storage'), working(health.storageReady), 'Supabase Storage'),
      kpi(t('Sign-in setup'), working(health.authConfigured), t('Password and session secret')),
    ])}
    ${panel(t('Database tables'), rows.length ? table([t('Table'), t('Status'), t('Rows')], rows) : empty(t('No results returned')),
      { note: t('Each table is checked and counted'), aside: badge(report.ok ? 'ready' : 'error') })}
    ${panel(t('Connected services'), html`<ul class="media-list">
      ${[['audioPuller', t('Audio puller (GitHub key)'), t('Starts pulling audio every hour when songs are waiting.')], ['supportAi', t('LuKa AI (support replies)'), t('Answers app tickets first, if a key is added.')]].map(([key, name, note]) => {
        const s = report.services?.[key] || {};
        return html`<li class="media-row"><div class="media-info grow"><b>${name}</b><small>${note}${s.detail ? ' · ' + s.detail : ''}</small></div><span class="badge ${!s.set ? '' : s.ok ? 'good' : 'bad'}">${!s.set ? t('Not added') : s.ok ? t('Working') : t('Needs attention')}</span></li>`;
      })}</ul>`)}
    ${panel(t('Technical details'), html`<pre>${JSON.stringify(details, null, 2)}</pre>`, { note: t('Share this if someone is helping you fix a problem') })}`);
}

export default {
  id: 'server',
  title: 'System health',
  group: 'admin',
  access: 'managers',
  icon: '<path d="M3 12h4l2-6 4 12 2-6h6"/>',
  load,
  actions: { refresh: () => reload() },
};
