// Whether something waits to be looked at: tickets nobody has taken, the newest fault, and the newest of what people report or
// ask for (each by its number), and whether wrong sign-ins are many. Numbers only, never what was written,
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
  const newest = (table, where, key = 'id') => db.select(table, 'select=' + key + '&' + where + '&order=' + key + '.desc&limit=1').then((r) => Number(r?.[0]?.[key]) || 0).catch(() => 0);
  const hour = encodeURIComponent(new Date(Date.now() - 36e5).toISOString());
  const [reports, messages, stories, comments, review, verify, appeals, wrong] = await Promise.all([newest('app_wave_reports', 'handled=eq.false'), newest('app_message_reports', 'handled=eq.false'), newest('app_story_reports', 'id=gt.0'), newest('app_comment_reports', 'id=gt.0'),
    newest('app_waves', 'status=eq.review'), newest('app_verify_requests', 'status=eq.open'), newest('app_wave_appeals', 'state=eq.waiting', 'wave_id'), db.count('app_security_log', 'select=id&kind=in.(wrong-password,wrong-code)&created_at=gt.' + hour).catch(() => 0)]);
  // One a person has answered is theirs.
  const theirs = (t) => { try { return JSON.parse(t.user_replies || '[]').some((r) => r?.sender === 'admin' || r?.type === 'admin'); } catch { return false; } };
  return new Response(JSON.stringify({ tickets: (tickets || []).filter((t) => !theirs(t)).map((t) => Number(t.id)), fault: faults?.[0] ? faults[0].id + '@' + faults[0].last_at : '', marks: { reports, messages, stories, comments, review, verify, appeals, wrong: Number(wrong) >= 30 ? 1 : 0 } }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
