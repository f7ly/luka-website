/** System health: database, storage, sign-in and Worker checks. */
import { api } from '../core/api.js';
import { html, render } from '../core/dom.js';
import { dateTime, num } from '../core/format.js';
import { t } from '../core/i18n.js';
import { reload } from '../core/router.js';
import { badge, button, empty, kpi, kpis, pageHeading, panel, table } from '../core/ui.js';

const working = (value) => (value ? t('Working') : t('Needs attention'));

async function load(view) {
  const [report, health, caught, updates, speed, config, usage, guard] = await Promise.all([api('/api/admin/diagnostics'), api('/api/health'), api('/api/admin/app/errors').catch(() => ({ errors: [] })), api('/api/admin/app/updates').catch(() => null), api('/api/admin/app/speed').catch(() => null), api('/api/admin/app/config').catch(() => null), api('/api/admin/app/usage').catch(() => null), api('/api/admin/app/protection').catch(() => null)]);
  const switches = config?.flags || null;
  const stopped = { 'bad-file': t('Unsafe file'), 'wrong-password': t('Wrong password'), 'wrong-code': t('Wrong code'), locked: t('Too many tries') };
  const errors = caught.errors || [];
  const kind = (s) => (s === 'app-crash' ? t('App crash') : s === 'server' ? t('Server') : t('App'));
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
    ${usage && usage.daily ? panel(t('App usage'), html`
      ${kpis([
        kpi(t('Active today'), num(usage.today || 0), t('phones signed in')),
        kpi(t('Last 7 days'), num(usage.week || 0), t('phones signed in')),
        kpi(t('Last 30 days'), num(usage.month || 0), t('phones signed in')),
        kpi(t('New accounts'), num(usage.newAccounts || 0), t('last 7 days')),
      ])}
      ${kpis([
        kpi(t('Came back the next day'), usage.back1 == null ? '—' : usage.back1 + '%', t('of new phones')),
        kpi(t('Came back the week after'), usage.back7 == null ? '—' : usage.back7 + '%', t('of new phones')),
        kpi(t('Songs listened'), num(usage.listens || 0), t('last 7 days')),
        kpi(t('Waves posted'), num(usage.waves || 0), t('last 7 days')),
      ])}
      ${table([t('Day'), t('Active'), t('New accounts')], usage.daily.slice(0, 14).map((d) => html`
        <tr><td dir="ltr" class="start">${d.day}</td><td>${num(d.active)}</td><td>${num(d.joined)}</td></tr>`))}`,
      { note: t('People who opened the app signed in, counted once a day per phone.') }) : ''}
    ${speed ? panel(t('App speed (last 7 days)'), html`
      ${kpis([
        kpi(t('Opening time'), speed.launch.count ? (speed.launch.avg / 1000).toFixed(1) + 's' : '—', speed.launch.count ? num(speed.launch.count) + ' ' + t('opens') : t('No data yet')),
        kpi(t('Crash-free sessions'), speed.crashFree == null ? '—' : speed.crashFree + '%', num(speed.sessions) + ' ' + t('sessions')),
      ])}
      ${speed.api.length ? table([t('Request'), t('Average'), t('Times'), t('Slow (over 1s)'), t('Failed')], speed.api.map((r) => html`
        <tr><td dir="ltr" class="start">${r.name}</td><td>${num(r.avg)} ms</td><td>${num(r.count)}</td><td>${num(r.slow)}</td><td>${num(r.errors)}</td></tr>`)) : empty(t('No data yet'))}`,
      { note: t('Measured on people’s phones: how fast the app opens and answers.') }) : ''}
    ${updates?.current ? panel(t('App updates'), html`
      <p>${t('Latest update')}: <b>${dateTime(updates.current.at)}</b> · ${updates.rolledBack ? html`<span class="badge bad">${t('Rolled back')}</span>` : html`${t('Reaches')} <b>${updates.current.percent}%</b> ${t('of phones')}`}</p>
      <div class="row-actions">
        ${updates.rolledBack ? button(t('Undo the rollback'), { action: 'unroll' }) : html`
          ${[10, 50, 100].map((n) => button(n + '%', { action: 'percent', id: n, kind: updates.current.percent === n ? '' : 'ghost' }))}
          ${updates.previous ? button(t('Roll back'), { action: 'rollback', kind: 'danger' }) : ''}`}
      </div>
      <p class="text-muted">${t('New updates start at')}: ${[100, 10].map((n) => button(n + '%', { action: 'start', id: n, kind: updates.start === n ? '' : 'ghost' }))}</p>`,
      { note: t('Release a new update to some phones first, or send everyone back to the one before it.') }) : ''}
    ${guard ? panel(t('Protection'), html`
      ${kpis([
        kpi(t('Unsafe files stopped'), num(guard.files), t('last 7 days')),
        kpi(t('Wrong sign-ins'), num(guard.tries), t('last 7 days')),
        kpi(t('Accounts protected'), num(guard.locked), t('last 7 days')),
      ])}
      ${guard.latest.length ? table([t('What'), t('Account'), t('Where'), t('When')], guard.latest.map((r) => html`
        <tr><td class="start"><span class="badge ${r.kind === 'bad-file' || r.kind === 'locked' ? 'bad' : ''}">${stopped[r.kind] || r.kind}</span></td><td dir="ltr">${r.who || '—'}</td><td>${r.place || '—'}</td><td>${dateTime(r.at)}</td></tr>`)) : empty(t('Nothing was stopped'))}`,
      { note: t('Every uploaded picture, video, sound and link is looked at from the inside, and again within minutes.') }) : ''}
    ${switches ? panel(t('App switches'), html`<ul class="media-list">
      ${[['live', t('Instant messages and alerts'), t('Off: phones check every few seconds instead.')], ['wavesPosting', t('Posting waves'), t('Off: nobody can post a new wave; drafts are kept.')], ['messages', t('Sending messages'), t('Off: nobody can send a message.')], ['signups', t('New accounts'), t('Off: nobody can make a new account.')]].map(([key, name, note]) => html`
        <li class="media-row"><div class="media-info grow"><b>${name}</b><small>${note}</small></div>
          <span class="badge ${switches[key] ? 'good' : 'bad'}">${switches[key] ? t('On') : t('Paused')}</span>
          ${button(switches[key] ? t('Pause') : t('Turn on'), { action: 'flip', id: key, kind: switches[key] ? 'ghost' : '' })}</li>`)}</ul>`,
      { note: t('Pause part of the app for everyone at once, without an update. Phones pick it up within a few minutes.') }) : ''}
    ${panel(t('App and server errors'), errors.length ? table([t('Error'), t('Where'), t('Times'), t('Last seen'), ''], errors.map((e) => html`
      <tr><td class="start"><span class="badge ${e.source === 'server' || e.source === 'app-crash' ? 'bad' : ''}">${kind(e.source)}</span>
        <details><summary dir="ltr">${e.message}</summary><pre dir="ltr" style="white-space:pre-wrap;max-height:220px;overflow:auto">${e.stack || ''}</pre></details></td>
        <td dir="ltr">${e.place || '—'}${e.app_version ? ' · ' + e.app_version : ''}</td><td>${num(e.count)}</td><td>${dateTime(e.last_at)}</td>
        <td>${button(t('Fixed'), { action: 'fixed', id: e.id, kind: 'ghost' })}</td></tr>`)) : empty(t('No errors')),
      { note: t('Errors caught on phones and on the server, counted by kind. Fix it, then press Fixed.'), aside: badge(errors.length ? 'error' : 'ready') })}
    ${panel(t('Database tables'), rows.length ? table([t('Table'), t('Status'), t('Rows')], rows) : empty(t('No results returned')),
      { note: t('Each table is checked and counted'), aside: badge(report.ok ? 'ready' : 'error') })}
    ${panel(t('Connected services'), html`<ul class="media-list">
      ${[['audioPuller', t('Audio puller (GitHub key)'), t('Starts pulling audio every hour when songs are waiting.')], ['supportAi', t('Auto replies (support)'), t('Answers app tickets first, if a key is added.')]].map(([key, name, note]) => {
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
  actions: {
    percent: async (n) => { await api('/api/admin/app/updates', { method: 'PATCH', body: { percent: Number(n) } }); reload(); },
    start: async (n) => { await api('/api/admin/app/updates', { method: 'PATCH', body: { start: Number(n) } }); reload(); },
    rollback: async () => { if (!confirm(t('Send every phone back to the update before this one?'))) return; await api('/api/admin/app/updates', { method: 'PATCH', body: { rollback: true } }); reload(); },
    unroll: async () => { await api('/api/admin/app/updates', { method: 'PATCH', body: { rollback: false } }); reload(); },
    flip: async (key) => { const now = (await api('/api/admin/app/config')).flags?.[key] !== false; if (now && !confirm(t('Pause this for everyone?'))) return; await api('/api/admin/app/config', { method: 'PATCH', body: { flags: { [key]: !now } } }); reload(); },
    refresh: () => reload(), fixed: async (id) => { await api('/api/admin/app/errors/' + Number(id), { method: 'DELETE' }); reload(); } },
};
