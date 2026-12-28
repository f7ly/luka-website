// The ♫ tab on an artist's Waves profile, like TikTok's: the artist's trdds with how many waves use each, the pinned ones
// first, and up to five fans' waves over them. The trdds themselves are in the app's catalog already.
const PINS = 3;
const FANS = 5;
const ids = (rows, key) => [...new Set((rows || []).map((r) => Number(r[key])).filter(Boolean))];

/** `tools` come from app-waves.js: what a viewer may see is decided in one place. */
export async function handleArtistMusic({ db, me, path, method, request, reply, fail, body, tools }) {
  const m = path.match(/^\/api\/app\/w\/music\/(\d+)(?:\/(pin|spotlight|fans|own|featured))?$/);
  if (!m) return null;
  const { WAVE_COLUMNS, shownToAll, visible, dress, blockedWith, settingsOf, myFollows } = tools;
  const id = Number(m[1]); const part = m[2] || '';
  const artist = (await db.select('app_artists', 'select=id,account_id&id=eq.' + id + '&published=eq.1&limit=1'))?.[0];
  const account = Number(artist?.account_id) || 0;
  if (!artist) return fail('Not found.', 404);
  // (A page nobody runs from an account is no one's.)
  const mine = Boolean(account) && me === account;
  // Waves by others with one of the artist's trdds, and open to everyone.
  const fansOf = async (only) => {
    const list = [];
    if (only) list.push(...((await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + shownToAll + '&id=in.(' + only.join(',') + ')')) || []));
    else {
      const uses = (await db.rpc('app_music_uses', { p_artist: id, p_account: 0 })) || [];
      const used = uses.filter((u) => Number(u.uses) > 0).map((u) => Number(u.track_id));
      if (used.length) list.push(...((await db.select('app_waves', 'select=' + WAVE_COLUMNS + '&' + shownToAll + '&or=(track_id.in.(' + used.join(',') + '),matched_track_id.in.(' + used.join(',') + '))&account_id=neq.' + account + '&order=views.desc,id.desc&limit=120')) || []));
    }
    // Asked of these waves' songs only: an artist can have more than one answer holds.
    const heard = [...new Set([...ids(list, 'track_id'), ...ids(list, 'matched_track_id')])];
    const from = new Set(heard.length ? ids(await db.select('app_tracks', 'select=id&artist_id=eq.' + id + '&published=eq.1&id=in.(' + heard.join(',') + ')'), 'id') : []);
    return list.filter((w) => Number(w.account_id) !== account && (from.has(Number(w.track_id)) || from.has(Number(w.matched_track_id))));
  };
  if (!part && method === 'GET') {
    if (!mine && account) {
      const [blocked, conf] = await Promise.all([blockedWith(), settingsOf([account])]);
      if (blocked.has(account)) return fail('Not found.', 404);
      if (conf(account).private && !(await myFollows().then((f) => f.artists.has(id) || f.people.has(account)))) return fail('Not found.', 404);
    }
    const [pins, uses, lengths, picked] = await Promise.all([
      db.select('app_music_pins', 'select=track_id&artist_id=eq.' + id + '&order=created_at.desc&limit=' + PINS),
      db.rpc('app_music_uses', { p_artist: id, p_account: mine ? account : 0 }),
      Promise.all([0, 1000, 2000].map((o) => db.select('app_tracks', 'select=id,duration_ms&artist_id=eq.' + id + '&published=eq.1&duration_ms=gt.0&order=id.asc&limit=1000&offset=' + o))).then((p) => p.flatMap((r) => r || [])),
      db.select('app_fan_spotlight', 'select=wave_id&artist_id=eq.' + id + '&order=place.asc&limit=' + FANS),
    ]);
    const used = (uses || []).map((u) => Number(u.track_id));
    const first = mine && used.length ? await db.select('app_sound_featured', 'select=track_id&track_id=in.(' + used.join(',') + ')') : [];
    const order = ids(picked, 'wave_id');
    // A wave taken down, or made private since, isn't shown.
    const fans = order.length ? (await dress(await visible(await fansOf(order)))).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) : [];
    return reply({ mine, pinned: ids(pins, 'track_id'), fans,
      // (Yours counts to you even while your account is private.)
      uses: Object.fromEntries((uses || []).map((u) => [u.track_id, Math.max(Number(u.uses) || 0, mine && u.made ? 1 : 0)]).filter((u) => u[1] > 0)),
      made: mine ? (uses || []).filter((u) => u.made).map((u) => Number(u.track_id)) : [],
      featured: ids(first, 'track_id'),
      seconds: Object.fromEntries((lengths || []).map((t) => [t.id, Math.round(Number(t.duration_ms) / 1000)])) });
  }
  if (!part) return null;
  if (!me) return fail('Sign in first.', 401);
  if (!mine) return fail('Not found.', 404);
  if (part === 'fans' && method === 'GET') return reply({ waves: await dress(await visible(await fansOf())) });
  // The artist's own waves with a trdd (a private account's too: its followers see them), and which of them comes first on its sound page.
  const ownWith = (track, more = '') => db.select('app_waves', 'select=' + WAVE_COLUMNS + '&status=eq.live&visibility=eq.everyone&account_id=eq.' + account + '&or=(track_id.eq.' + track + ',matched_track_id.eq.' + track + ')' + more + '&order=created_at.desc&limit=200');
  const isTheirs = async (track) => Boolean(track && (await db.select('app_tracks', 'select=id&id=eq.' + track + '&artist_id=eq.' + id + '&published=eq.1&limit=1'))?.length);
  if (part === 'own' && method === 'GET') {
    const track = Number(new URL(request.url).searchParams.get('track')) || 0;
    if (!(await isTheirs(track))) return fail('Not found.', 404);
    const [rows, now] = await Promise.all([ownWith(track), db.select('app_sound_featured', 'select=wave_id&track_id=eq.' + track + '&limit=1')]);
    return reply({ waves: await dress(rows || []), featured: Number(now?.[0]?.wave_id) || 0 });
  }
  if (part === 'featured' && method === 'PUT') {
    const data = await body(request); const track = Number(data.trackId) || 0; const wave = Number(data.waveId) || 0;
    if (!(await isTheirs(track))) return fail('Not found.', 404);
    if (!wave) { await db.remove('app_sound_featured', 'track_id=eq.' + track); return reply({ ok: true }); }
    if (!(await ownWith(track, '&id=eq.' + wave))?.length) return fail('Not found.', 404);
    await db.upsert('app_sound_featured', [{ track_id: track, wave_id: wave, created_at: new Date().toISOString() }], { onConflict: 'track_id', returning: false });
    return reply({ ok: true });
  }
  if (part === 'pin' && method === 'PUT') {
    const data = await body(request); const track = Number(data.trackId) || 0;
    if (!data.on) { await db.remove('app_music_pins', 'artist_id=eq.' + id + '&track_id=eq.' + track); return reply({ ok: true }); }
    if (!(await db.select('app_tracks', 'select=id&id=eq.' + track + '&artist_id=eq.' + id + '&published=eq.1&limit=1'))?.length) return fail('Not found.', 404);
    const now = ids(await db.select('app_music_pins', 'select=track_id&artist_id=eq.' + id), 'track_id');
    if (!now.includes(track) && now.length >= PINS) return fail('You can pin up to 3 trdds.', 409);
    await db.upsert('app_music_pins', [{ artist_id: id, track_id: track, created_at: new Date().toISOString() }], { onConflict: 'artist_id,track_id', returning: false });
    return reply({ ok: true });
  }
  if (part === 'spotlight' && method === 'PUT') {
    const data = await body(request);
    const asked = [...new Set((Array.isArray(data.waves) ? data.waves : []).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))];
    if (asked.length > FANS) return fail('Pick up to 5 waves.', 409);
    const ok = new Set(asked.length ? ids(await visible(await fansOf(asked)), 'id') : []); const keep = asked.filter((n) => ok.has(n));
    if (keep.length) await db.upsert('app_fan_spotlight', keep.map((wave_id, place) => ({ artist_id: id, wave_id, place })), { onConflict: 'artist_id,wave_id', returning: false });
    await db.remove('app_fan_spotlight', 'artist_id=eq.' + id + (keep.length ? '&wave_id=not.in.(' + keep.join(',') + ')' : ''));
    return reply({ ok: true, waves: keep });
  }
  return null;
}

/** A trdd's sound page: the wave its artist put first (0: none), and whether whoever is looking is that artist. */
export async function soundFirst(db, me, track) {
  const [row, first] = await Promise.all([
    me ? db.select('app_tracks', 'select=artist_id&id=eq.' + track + '&limit=1').then((r) => r?.[0]).catch(() => null) : null,
    db.select('app_sound_featured', 'select=wave_id&track_id=eq.' + track + '&limit=1').then((r) => Number(r?.[0]?.wave_id) || 0).catch(() => 0),
  ]);
  const mine = Boolean(row && (await db.select('app_artists', 'select=id&id=eq.' + Number(row.artist_id) + '&account_id=eq.' + me + '&limit=1').catch(() => []))?.length);
  return { first, mine };
}

/** An m4a's length in milliseconds, from the first of its bytes (0: it isn't said there). */
export function lengthOf(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i + 36 < bytes.length; i++) {
    if (v.getUint32(i) !== 0x6d766864) continue; // mvhd
    const long = bytes[i + 4] === 1; const at = i + (long ? 24 : 16);
    const scale = v.getUint32(at); const units = long ? Number(v.getBigUint64(at + 4)) : v.getUint32(at + 4);
    const ms = scale ? Math.round((units / scale) * 1000) : 0;
    return ms > 0 && ms < 864e5 ? ms : 0;
  }
  return 0;
}

/** Every five minutes: the length of a few more trdds, artists with accounts first. Only the start of each file is read. */
export async function readLengths(db, files, count = 15) {
  const have = ids(await db.select('app_artists', 'select=id&account_id=not.is.null&published=eq.1&limit=200'), 'id');
  const wanted = (more) => db.select('app_tracks', 'select=id,media_url&duration_ms=is.null&published=eq.1&media_url=like./media/audio/*' + more + '&order=id.desc&limit=' + count);
  let rows = have.length ? (await wanted('&artist_id=in.(' + have.join(',') + ')')) || [] : [];
  if (!rows.length) rows = (await wanted('')) || [];
  let read = 0;
  for (const row of rows) {
    const res = await files.download(String(row.media_url).slice('/media/'.length), 'bytes=0-4095').catch(() => null);
    // Not now (the network, or storage busy): asked again next time. Gone or unreadable: noted as unknown.
    if (!res || (!res.ok && res.status !== 404 && res.status !== 400)) continue;
    const reader = res.ok ? res.body.getReader() : null; let start = new Uint8Array(0);
    while (reader && start.length < 4096) { const { done, value } = await reader.read(); if (done) break; const next = new Uint8Array(start.length + value.length); next.set(start); next.set(value, start.length); start = next; }
    await reader?.cancel().catch(() => {});
    await db.update('app_tracks', 'id=eq.' + Number(row.id) + '&duration_ms=is.null', { duration_ms: lengthOf(start) }, { returning: false }); read++;
  }
  return read;
}
