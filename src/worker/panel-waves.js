// The control panel's Waves: everyone's, by any word, and hiding, showing or deleting them (one, or several picked at once).
// Which may be touched, and by whom, is decided in the database: app_panel_wave_do.
import { waveMoved, waveReportsDone } from './wave-appeals.js';

const WORDS = { hide: 'hid', show: 'showed', delete: 'deleted' };

export async function handlePanelWaves({ method, request, url, db, json, faces, file, who, log, later }) {
  if (method === 'GET') {
    const q = String(url.searchParams.get('q') || '').replace(/[\\%_]/g, ' ').trim().slice(0, 60); const state = url.searchParams.get('state'); const from = Math.max(0, Number(url.searchParams.get('from')) || 0);
    const rows = (await db.rpc('app_panel_waves', { p_q: q, p_state: ['on', 'off', 'review'].includes(state) ? state : '', p_account: Number(url.searchParams.get('account')) || null, p_from: from, p_most: 51 })) || [];
    const page = rows.slice(0, 50); const them = page.length ? await faces([...new Set(page.map((w) => Number(w.account_id)))]) : new Map();
    return json({ more: rows.length > 50, waves: page.map((w) => { const f = them.get(Number(w.account_id)); const photo = w.kind === 'photo';
      return { id: Number(w.id), who: { id: Number(w.account_id), name: f?.name || '', avatar: f?.avatar || '', verified: f?.verified }, photo, art: w.poster_path || (photo && w.video_path) ? file(w.poster_path || w.video_path) : '', file: w.video_path ? file(w.video_path) : '', text: String(w.text || '').slice(0, 200), state: w.state, views: Number(w.views) || 0, likes: Number(w.likes) || 0, comments: Number(w.comments) || 0, reports: Number(w.reports) || 0, at: w.created_at }; }) });
  }
  if (method === 'POST') {
    const data = await request.json().catch(() => ({})); const act = String(data.act || ''); const ids = [...new Set((Array.isArray(data.ids) ? data.ids : []).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))].slice(0, 100);
    if (!WORDS[act] || !ids.length) return json({ error: 'Nothing to change.' }, 400);
    // It doesn't come back: only when it was confirmed.
    if (act === 'delete' && data.sure !== true) return json({ error: 'Not allowed.' }, 400);
    const done = (await db.rpc('app_panel_wave_do', { p_actor: who.id, p_chief: Boolean(who.chief), p_refs: ids, p_act: act })) || [];
    if (!done.length) return json({ error: 'Not allowed.' }, 403);
    later((async () => {
      for (const w of done) {
        // One that was taken down, or held for a look, is let through: its maker hears of it.
        if (act === 'show' && w.status !== 'hidden') await waveMoved(db, Number(w.id), w, 'live');
        if (act !== 'hide') await waveReportsDone(db, Number(w.id), act === 'delete');
        await log(WORDS[act], 'wave', w.id);
      }
    })());
    return json({ ok: true, done: done.map((w) => Number(w.id)) });
  }
  return json({ error: 'Not found.' }, 404);
}
