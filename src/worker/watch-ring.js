// Whether something waits to be looked at: tickets nobody has taken, and the newest fault. Numbers only, never what was written,
// and only for whoever holds the key (its hash is kept in the database, the key itself isn't).
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function watchRing(request, db) {
  const none = () => new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  const key = String(request.headers.get('x-watch-key') || ''); if (!/^[\w-]{40,80}$/.test(key)) return none();
  const [kept, hash] = await Promise.all([db.select('app_private', 'select=value&key=eq.watch_ring&limit=1').then((r) => r?.[0]?.value || ''), crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)).then(hex)]);
  if (!kept || kept !== hash) return none();
  const [tickets, faults] = await Promise.all([
    db.select('tickets', 'select=id,user_replies&waiting=is.true&ai_handoff=not.is.true&order=updated_at.asc&limit=20'),
    db.select('app_errors', 'select=id,last_at&order=last_at.desc&limit=1').catch(() => []),
  ]);
  // One a person has answered is theirs.
  const theirs = (t) => { try { return JSON.parse(t.user_replies || '[]').some((r) => r?.sender === 'admin' || r?.type === 'admin'); } catch { return false; } };
  return new Response(JSON.stringify({ tickets: (tickets || []).filter((t) => !theirs(t)).map((t) => Number(t.id)), fault: faults?.[0] ? faults[0].id + '@' + faults[0].last_at : '' }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
