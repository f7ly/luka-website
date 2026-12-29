import { sure } from './blocks.js';
import { awayFor } from './out-of-sight.js';

// A mix for two, like Spotify's Blend: one person asks, the other agrees, and it's made from what both play and
// like. Before that nothing about either's listening is told; either can leave at any time.

/** How close two people's listening is (0 to 100) and one list for both: songs they share first, then turns. */
export function blend(a, b, size = 40) {
  const norm = (list) => { const top = Math.max(1, ...list.map((x) => x.v)); return new Map(list.map((x) => [x.id, { ...x, v: Math.sqrt(x.v / top) }])); };
  const A = norm(a); const B = norm(b);
  const share = (key) => { const sum = (m) => { const o = new Map(); let n = 0; for (const x of m.values()) { const k = key(x); if (!k) continue; o.set(k, (o.get(k) || 0) + x.v); n += x.v; } for (const [k, v] of o) o.set(k, v / (n || 1)); return o; }; const x = sum(A); const y = sum(B); let same = 0; for (const [k, v] of x) same += Math.min(v, y.get(k) || 0); return same; };
  const match = A.size && B.size ? Math.min(99, Math.round((share((x) => x.id) * 0.35 + share((x) => x.artist) * 0.65) * 115)) : 0;
  const both = [...A.keys()].filter((id) => B.has(id)).map((id) => ({ id, by: 'both', v: A.get(id).v + B.get(id).v })).sort((x, y) => y.v - x.v);
  // Each one's own favourites lean toward artists the other knows too.
  const own = (mine, theirs, by) => { const known = new Set([...theirs.values()].map((x) => x.artist)); return [...mine.values()].filter((x) => !theirs.has(x.id)).map((x) => ({ id: x.id, by, v: x.v + (known.has(x.artist) ? 0.35 : 0) })).sort((x, y) => y.v - x.v); };
  const one = own(A, B, 'me'); const two = own(B, A, 'them'); const out = [];
  while (out.length < size && (both.length || one.length || two.length)) for (const l of [both, one, two]) { const x = l.shift(); if (x && out.length < size) out.push({ id: x.id, by: x.by }); }
  return { match, tracks: out };
}

export async function handleBlend({ path, method, db, me, viewer, reply, fail, people }) {
  if (path === '/api/app/x/blends' && method === 'GET') {
    const off = await awayFor(db, me); const rows = ((await db.select('app_blends', 'select=asker_id,other_id,accepted_at,created_at&or=(asker_id.eq.' + me + ',other_id.eq.' + me + ')&order=created_at.desc&limit=100').catch(() => [])) || []).filter((r) => !off.has(Number(r.asker_id)) && !off.has(Number(r.other_id)));
    const who = await people(rows.map((r) => (Number(r.asker_id) === me ? Number(r.other_id) : Number(r.asker_id))));
    return reply({ blends: rows.map((r) => { const mine = Number(r.asker_id) === me; return { person: who.get(mine ? Number(r.other_id) : Number(r.asker_id)), state: r.accepted_at ? 'on' : mine ? 'asked' : 'asks' }; }).filter((x) => x.person) });
  }
  const x = path.match(/^\/api\/app\/x\/blend\/(\d+)$/);
  if (!x) return null;
  const other = Number(x[1]);
  if (!other || other === me) return fail('Pick someone else.');
  const [rows, who, blocks] = await Promise.all([
    db.select('app_blends', 'select=asker_id,other_id,accepted_at&or=(and(asker_id.eq.' + me + ',other_id.eq.' + other + '),and(asker_id.eq.' + other + ',other_id.eq.' + me + '))').then((r) => r || []).catch(() => []),
    people([other]),
    sure(() => db.select('app_message_blocks', 'select=blocker_id&or=(and(blocker_id.eq.' + me + ',blocked_id.eq.' + other + '),and(blocker_id.eq.' + other + ',blocked_id.eq.' + me + '))')).then((r) => r || []),
  ]);
  const person = who.get(other);
  if (!person || blocks.length) return fail('This account isn’t available.', 404);
  const both = '(and(asker_id.eq.' + me + ',other_id.eq.' + other + '),and(asker_id.eq.' + other + ',other_id.eq.' + me + '))';
  if (method === 'DELETE') { await db.remove('app_blends', 'or=' + both, { returning: false }); return reply({ ok: true }); }
  const theirs = rows.find((r) => Number(r.asker_id) === other); const mine = rows.find((r) => Number(r.asker_id) === me);
  const on = Boolean(theirs?.accepted_at || mine?.accepted_at);
  if (method === 'POST') {
    if (on || mine) return reply({ ok: true, state: on ? 'on' : 'asked' });
    const tell = (body) => db.insert('app_alerts', { title: viewer.name || 'LuKaWaves', body, listener_id: other, link: '/blend?id=' + me }, { returning: false }).catch(() => {});
    if (theirs) { await db.update('app_blends', 'asker_id=eq.' + other + '&other_id=eq.' + me, { accepted_at: new Date().toISOString() }, { returning: false }); await tell('🎧 Your mix together is ready'); return reply({ ok: true, state: 'on' }); }
    const today = (await db.select('app_blends', 'select=other_id&asker_id=eq.' + me + '&created_at=gt.' + new Date(Date.now() - 864e5).toISOString()).catch(() => [])) || [];
    if (today.length >= 20) return fail('That’s a lot for today. Try again tomorrow.', 429);
    await db.upsert('app_blends', [{ asker_id: me, other_id: other, created_at: new Date().toISOString() }], { onConflict: 'asker_id,other_id', returning: false });
    await tell('🎧 Wants to make a mix with you'); return reply({ ok: true, state: 'asked' });
  }
  if (method !== 'GET') return null;
  if (!on) return reply({ person, state: mine ? 'asked' : theirs ? 'asks' : 'none' });
  // What each plays most, and likes; hidden, private and unpublished songs stay out.
  const taste = async (id) => {
    const [plays, likes] = await Promise.all([
      db.select('app_listener_plays', 'select=track_id,artist_id,plays,last_at&listener_id=eq.' + id + '&order=plays.desc&limit=200').then((r) => r || []).catch(() => []),
      db.select('app_likes', 'select=item_id&listener_id=eq.' + id + '&limit=300').then((r) => r || []).catch(() => []),
    ]);
    const m = new Map();
    for (const p of plays) m.set(Number(p.track_id), { id: Number(p.track_id), artist: Number(p.artist_id) || 0, v: Number(p.plays) * Math.pow(0.5, (Date.now() - Date.parse(p.last_at || 0)) / 864e5 / 60) + 0.3 });
    for (const l of likes) { const t = Number(l.item_id); const had = m.get(t); if (had) had.v += 3; else m.set(t, { id: t, artist: 0, v: 2 }); }
    return m;
  };
  const [a, b] = await Promise.all([taste(me), taste(other)]);
  const ids = [...new Set([...a.keys(), ...b.keys()])].filter(Boolean);
  const ok = new Map((ids.length ? ((await db.select('app_tracks', 'select=id,artist_id&published=eq.1&private=eq.0&id=in.(' + ids.join(',') + ')').catch(() => [])) || []) : []).map((t) => [Number(t.id), Number(t.artist_id) || 0]));
  const clean = (m) => [...m.values()].filter((t) => ok.has(t.id)).map((t) => ({ ...t, artist: ok.get(t.id) }));
  const mix = blend(clean(a), clean(b));
  const count = new Map(); for (const list of [clean(a), clean(b)]) for (const k of new Set(list.map((t) => t.artist))) if (k) count.set(k, (count.get(k) || 0) + 1);
  return reply({ person, state: 'on', match: mix.match, tracks: mix.tracks, artists: [...count].filter(([, n]) => n === 2).map(([k]) => k).slice(0, 12) });
}
