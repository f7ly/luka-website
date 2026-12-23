// What songs and waves are about, as vectors (pgvector, the way big music and video apps do it): each
// one's words are read by a model that knows Arabic and English, and things that mean the same end up
// close together. Used for "what goes with this song" and for search that finds by meaning.
const MODEL = '@cf/baai/bge-m3';
const pack = (v) => '[' + v.map((x) => Math.round(x * 1e5) / 1e5).join(',') + ']';

export async function vectorsOf(env, words) {
  const r = await env.AI.run(MODEL, { text: words });
  const out = r?.data || r?.response || [];
  return Array.isArray(out) ? out.filter((v) => Array.isArray(v) && v.length === 1024) : [];
}

/** New songs and waves get theirs, a few hundred at a time (every five minutes while there are any). */
export async function fillVectors(env, db, rounds = 4) {
  if (!env.AI) return 0;
  let done = 0;
  for (let i = 0; i < rounds; i++) {
    const rows = (await db.rpc('app_vectors_missing', { p_limit: 60 })) || [];
    if (!rows.length) break;
    const vs = await vectorsOf(env, rows.map((r) => String(r.words || '').replace(/\s+/g, ' ').trim() || '-'));
    if (vs.length !== rows.length) break;
    await db.rpc('app_vectors_put', { p_rows: rows.map((r, k) => ({ kind: r.kind, id: Number(r.id), v: pack(vs[k]) })) });
    done += rows.length;
  }
  return done;
}

const asked = new Map();
/** Waves for some words, by spelling and by meaning, best first. */
export async function findWaves(env, db, q, limit = 60) {
  let v = asked.get(q) || null;
  if (!v && env.AI) {
    // Search doesn't wait long for the meaning: the spelling alone answers if it's slow.
    v = await Promise.race([vectorsOf(env, [q]).then((r) => (r[0] ? pack(r[0]) : null)).catch(() => null), new Promise((r) => setTimeout(() => r(null), 900))]);
    if (v) { asked.set(q, v); if (asked.size > 200) asked.delete(asked.keys().next().value); }
  }
  return ((await db.rpc('app_find_waves', { p_q: q, p_v: v, p_limit: limit }).catch(() => [])) || []).map((r) => Number(r.id ?? r)).filter(Boolean);
}
/** Songs that go with one. */
export const alikeTracks = async (db, id, limit = 40) => ((await db.rpc('app_tracks_alike', { p_track: id, p_limit: limit }).catch(() => [])) || []).map((r) => Number(r.id ?? r)).filter(Boolean);
