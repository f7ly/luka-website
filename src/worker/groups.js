// Group chats: up to 50 people. You're only in one because someone you allow messages from added
// you; you can leave any time, and what people you've blocked write isn't shown to you.
import { createSupabaseStorage } from './supabase-db.js';
import { followersAmong } from './ties.js';
import { endsAt, starsOf, stillHere, timerOf, votesOn } from './chat-more.js';
import { stickerIn } from './chat-shared.js';
import { actOn, carriedMedia, hiddenOf } from './message-actions.js';
import { EMOJI, filesOf, mediaIn, mediaOut, sentBefore } from './messages-more.js';

const MOST = 50;
const nums = (rows, k) => (rows || []).map((r) => Number(r[k])).filter(Boolean);
const now = () => new Date().toISOString();

/** Of these people, the ones who may be added by `me`: no blocks either way, and they take messages from you. */
async function mayAdd(db, me, ids) {
  if (!ids.length) return [];
  const list = ids.join(',');
  const [blocks, rules, followMe, threads] = await Promise.all([
    db.select('app_message_blocks', 'select=blocker_id,blocked_id&or=(and(blocker_id.eq.' + me + ',blocked_id.in.(' + list + ')),and(blocked_id.eq.' + me + ',blocker_id.in.(' + list + ')))'),
    db.select('app_wave_settings', 'select=account_id,messages,group_adds&account_id=in.(' + list + ')'),
    followersAmong(db, me, ids),
    db.select('app_messages', 'select=from_id&to_id=eq.' + me + '&from_id=in.(' + list + ')&limit=2000'),
  ]);
  const off = new Set((blocks || []).flatMap((b) => [Number(b.blocker_id), Number(b.blocked_id)]));
  // Who can add you to groups; taking no messages at all means no groups either.
  const rule = new Map((rules || []).map((r) => [Number(r.account_id), r.messages === 'none' ? 'none' : r.group_adds || 'everyone']));
  const known = new Set([...followMe, ...nums(threads, 'from_id')]);
  return ids.filter((x) => !off.has(x) && rule.get(x) !== 'none' && (rule.get(x) !== 'known' || known.has(x)));
}

/** How many things in your groups you haven't read (muted groups don't count). */
export async function groupUnread(db, me) {
  const mine = (await db.select('app_group_members', 'select=group_id,read_at,muted&account_id=eq.' + me + '&muted=eq.false&limit=200').catch(() => [])) || [];
  if (!mine.length) return 0;
  const since = mine.map((m) => m.read_at).sort()[0];
  const off = [me, ...new Set(nums(await db.select('app_message_blocks', 'select=blocked_id&blocker_id=eq.' + me + '&limit=1000').catch(() => []), 'blocked_id'))];
  const rows = (await db.select('app_group_messages', 'select=group_id,created_at&group_id=in.(' + nums(mine, 'group_id').join(',') + ')&from_id=not.in.(' + off.join(',') + ')&gone_at=is.null&note=is.null&created_at=gt.' + encodeURIComponent(since) + '&limit=500').catch(() => [])) || [];
  const read = new Map(mine.map((m) => [Number(m.group_id), Date.parse(m.read_at)]));
  return rows.filter((r) => Date.parse(r.created_at) > read.get(Number(r.group_id))).length;
}

export async function handleGroups({ path, method, request, env, ctx, db, me, viewer, reply, fail, body, text, tellLive, alert, allowed, people, switchOn }) {
  if (!path.startsWith('/api/app/s/groups')) return null;
  const origin = new URL(request.url).origin;
  const clean = (list) => [...new Set((Array.isArray(list) ? list : []).map(Number).filter((x) => Number.isInteger(x) && x > 0 && x !== me))].slice(0, MOST - 1);
  const say = (group, note, extra = '') => db.insert('app_group_messages', { group_id: group, from_id: me, body: extra, note }, { returning: false });
  const tell = (ids, note) => ids.forEach((x) => tellLive(env, ctx, x, note));

  // Your groups, for the Messages list: the last thing said, the faces, what's unread.
  if (path === '/api/app/s/groups' && method === 'GET') {
    const mine = (await db.select('app_group_members', 'select=group_id,read_at,muted&account_id=eq.' + me + '&limit=200').catch(() => [])) || [];
    if (!mine.length) return reply({ groups: [] });
    const ids = nums(mine, 'group_id');
    const [groups, members, blocks] = await Promise.all([
      db.select('app_groups', 'select=id,name,owner_id,last_at&id=in.(' + ids.join(',') + ')&order=last_at.desc'),
      db.select('app_group_members', 'select=group_id,account_id&group_id=in.(' + ids.join(',') + ')&order=joined_at.asc&limit=5000'),
      db.select('app_message_blocks', 'select=blocked_id&blocker_id=eq.' + me + '&limit=1000').then((r) => new Set(nums(r, 'blocked_id'))),
    ]);
    const lines = new Map(await Promise.all((groups || []).slice(0, 60).map(async (g) => [Number(g.id), ((await db.select('app_group_messages', 'select=id,from_id,body,track_id,media,note,created_at,expires_at&group_id=eq.' + Number(g.id) + '&gone_at=is.null&order=id.desc&limit=30').catch(() => [])) || []).filter((m) => !blocks.has(Number(m.from_id)) && stillHere(m))])));
    // Deleted for yourself only: the line before it shows.
    const mineOff = await hiddenOf(db, 'group', me, [...lines.values()].flat().map((m) => Number(m.id))).catch(() => new Set());
    for (const [k, l] of lines) lines.set(k, l.filter((m) => !mineOff.has(Number(m.id))));
    const read = new Map(mine.map((m) => [Number(m.group_id), m]));
    const who = await people([...new Set([...nums(members, 'account_id')])].slice(0, 600));
    return reply({ groups: (groups || []).map((g) => {
      const id = Number(g.id); const list = lines.get(id) || []; const m = list[0]; const mark = read.get(id);
      const inside = nums((members || []).filter((x) => Number(x.group_id) === id), 'account_id');
      return {
        id, name: g.name || '', count: inside.length, faces: inside.filter((x) => x !== me).slice(0, 3).map((x) => who.get(x)).filter(Boolean).map((p) => ({ name: p.name, avatar: p.avatar })),
        names: inside.filter((x) => x !== me).slice(0, 4).map((x) => who.get(x)?.name).filter(Boolean), muted: Boolean(mark?.muted), at: m?.created_at || g.last_at,
        last: m ? { mine: Number(m.from_id) === me, by: who.get(Number(m.from_id))?.name || '', body: m.body, note: m.note || '', media: m.media?.kind || '', song: Boolean(m.track_id) } : null,
        unread: list.filter((x) => !x.note && Number(x.from_id) !== me && Date.parse(x.created_at) > Date.parse(mark?.read_at || 0)).length,
      };
    }) });
  }
  if (path === '/api/app/s/groups' && method === 'POST') {
    const data = await body(request);
    if (!(await switchOn(db, 'messages'))) return fail('Messages are paused for a little while. Try again soon.', 503);
    const want = clean(data.people);
    if (want.length < 2) return fail('Pick two people or more.');
    if (!(await allowed('group', 10, 1440))) return fail('That’s a lot of groups today. Try again tomorrow.', 429);
    const ok = await mayAdd(db, me, want);
    if (ok.length < 2) return fail('These people don’t take messages from you.', 403);
    const made = await db.insert('app_groups', { name: text(data.name, 40), owner_id: me, last_at: now() });
    const id = Number((Array.isArray(made) ? made[0] : made).id);
    await db.insert('app_group_members', [me, ...ok].map((x) => ({ group_id: id, account_id: x, joined_at: now(), read_at: now(), muted: false })), { returning: false });
    await say(id, 'made');
    tell([me, ...ok], { t: 'group', id });
    for (const x of ok) await alert(x, viewer.name, ('Added you to a group' + (data.name ? ': ' + text(data.name, 40) : '')).slice(0, 140), '/group?id=' + id);
    return reply({ id, left: want.length - ok.length });
  }

  // An invite link: what the group is, then going in with it.
  const inX = path.match(/^\/api\/app\/s\/groups\/invite\/([A-Za-z0-9]{10,20})$/);
  if (inX) {
    const g = ((await db.select('app_groups', 'select=id,name,owner_id&invite_code=eq.' + inX[1] + '&limit=1').catch(() => [])) || [])[0];
    if (!g) return fail('This invite has expired.', 404);
    const id = Number(g.id); const inside = nums(await db.select('app_group_members', 'select=account_id&group_id=eq.' + id + '&limit=' + MOST).catch(() => []), 'account_id');
    if (method === 'GET') { const who = await people(inside.slice(0, 4)); return reply({ group: { id, name: g.name || '', count: inside.length, inside: inside.includes(me), faces: [...who.values()] } }); }
    if (method !== 'POST') return fail('Not found.', 404);
    if (inside.includes(me)) return reply({ id });
    if (inside.length >= MOST) return fail('This group is full.', 403);
    // A block with whoever runs it keeps you out, either way round.
    const own = Number(g.owner_id) || 0;
    if (own && ((await db.select('app_message_blocks', 'select=blocker_id&or=(and(blocker_id.eq.' + me + ',blocked_id.eq.' + own + '),and(blocker_id.eq.' + own + ',blocked_id.eq.' + me + '))&limit=1')) || []).length) return fail('This invite has expired.', 404);
    if (!(await allowed('group-join', 20, 1440))) return fail('Slow down a little.', 429);
    await db.upsert('app_group_members', [{ group_id: id, account_id: me, joined_at: now(), read_at: now(), muted: false }], { onConflict: 'group_id,account_id', returning: false });
    await say(id, 'joined'); tell([...inside, me], { t: 'group', id });
    return reply({ id });
  }
  const x = path.match(/^\/api\/app\/s\/groups\/(\d+)(?:\/(people|leave|mute|typing|message|report|react|hide|invite|read)(?:\/(\d+))?)?$/);
  if (!x) return null;
  const id = Number(x[1]); const what = x[2] || ''; const target = Number(x[3]) || 0;
  const [group, members] = await Promise.all([
    db.select('app_groups', 'select=id,name,owner_id&id=eq.' + id + '&limit=1').then((r) => (r || [])[0]),
    db.select('app_group_members', 'select=account_id,muted,read_at,joined_at,admin&group_id=eq.' + id + '&order=joined_at.asc&limit=' + MOST).then((r) => r || []),
  ]);
  const inside = nums(members, 'account_id'); const self = members.find((m) => Number(m.account_id) === me);
  if (!group || !self) return fail('You’re not in this group.', 404);
  // Its owner's account is gone: whoever helps run it, or has been there longest, takes over.
  if (!Number(group.owner_id)) {
    group.owner_id = Number((members.find((m) => m.admin) || members[0]).account_id);
    await db.update('app_groups', 'id=eq.' + id + '&owner_id=is.null', { owner_id: group.owner_id }, { returning: false });
  }
  const boss = Number(group.owner_id) === me; const runs = boss || Boolean(self.admin);

  // Its link: anyone in it can share it; whoever runs it can turn it off (or a new one, the old one stops).
  if (what === 'invite') {
    const code = () => { const a = crypto.getRandomValues(new Uint8Array(14)); return [...a].map((n) => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'[n % 56]).join(''); };
    if (method === 'DELETE') { if (!runs) return fail('Only whoever runs the group can do this.', 403); await db.update('app_groups', 'id=eq.' + id, { invite_code: null }, { returning: false }); return reply({ code: '' }); }
    if (method !== 'POST') return fail('Not found.', 404);
    const had = ((await db.select('app_groups', 'select=invite_code&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0]?.invite_code;
    if (had) return reply({ code: had });
    const made = code(); await db.update('app_groups', 'id=eq.' + id + '&invite_code=is.null', { invite_code: made }, { returning: false });
    return reply({ code: ((await db.select('app_groups', 'select=invite_code&id=eq.' + id + '&limit=1')) || [])[0]?.invite_code || made });
  }
  if (!what && method === 'GET') {
    const [all, who, blocks] = await Promise.all([
      db.select('app_group_messages', 'select=id,from_id,body,track_id,media,reply_to,note,created_at,edited_at,expires_at&group_id=eq.' + id + '&gone_at=is.null&created_at=gte.' + encodeURIComponent(self.joined_at) + '&order=id.desc&limit=200').then((r) => r || []),
      people(inside), db.select('app_message_blocks', 'select=blocked_id&blocker_id=eq.' + me + '&limit=1000').then((r) => new Set(nums(r, 'blocked_id'))),
    ]);
    const mineOff = await hiddenOf(db, 'group', me, nums(all, 'id')).catch(() => new Set());
    const rows = all.filter((m) => stillHere(m) && !blocks.has(Number(m.from_id)) && !mineOff.has(Number(m.id)));
    // People who left are still named on what they said.
    const gone = [...new Set(nums(rows, 'from_id').filter((f) => !who.has(f)))];
    if (gone.length) for (const [k, v] of await people(gone)) who.set(k, v);
    const byId = new Map(rows.map((m) => [Number(m.id), m]));
    const marks = rows.length ? ((await db.select('app_group_reactions', 'select=message_id,account_id,emoji&message_id=in.(' + nums(rows, 'id').join(',') + ')&limit=3000').catch(() => [])) || []).filter((r) => !blocks.has(Number(r.account_id))) : [];
    if (rows[0] && Date.parse(rows[0].created_at) > Date.parse(self.read_at)) {
      await db.update('app_group_members', 'group_id=eq.' + id + '&account_id=eq.' + me, { read_at: now() }, { returning: false }).catch(() => {});
      tellLive(env, ctx, me, { t: 'read', group: id });
    }
    const [votes, stars, timer, quiet] = await Promise.all([votesOn(db, 'group', rows, me), starsOf(db, 'group', me, nums(rows, 'id')), timerOf(db, 'group', me, id), db.select('app_wave_settings', 'select=account_id&read_status=eq.false&account_id=in.(' + inside.join(',') + ')').then((r) => new Set(nums(r, 'account_id'))).catch(() => new Set())]);
    return reply({
      timer,
      // Until when each one has read (only between people who show it).
      read: quiet.has(me) ? [] : members.filter((m) => Number(m.account_id) !== me && !quiet.has(Number(m.account_id))).map((m) => ({ id: Number(m.account_id), at: m.read_at })),
      group: { admins: members.filter((m) => m.admin).map((m) => Number(m.account_id)), runs, id, name: group.name || '', mine: boss, muted: Boolean(self.muted), owner: Number(group.owner_id) || null, people: inside.map((p) => who.get(p)).filter(Boolean) },
      messages: rows.reverse().map((m) => {
        const o = m.reply_to ? byId.get(Number(m.reply_to)) : null; const p = who.get(Number(m.from_id));
        return { id: Number(m.id), mine: Number(m.from_id) === me, by: { id: Number(m.from_id), name: p?.name || '', avatar: p?.avatar || '' }, body: m.body, trackId: Number(m.track_id) || null, ...(m.edited_at ? { edited: true } : {}), at: m.created_at, note: m.note || '', ...(stars.has(Number(m.id)) ? { starred: true } : {}), media: votes(m, mediaOut(m.media, origin)), reactions: marks.filter((r) => Number(r.message_id) === Number(m.id)).map((r) => ({ emoji: r.emoji, mine: Number(r.account_id) === me })),
          replyTo: m.reply_to ? { id: Number(m.reply_to), mine: o ? Number(o.from_id) === me : false, gone: !o, body: o ? String(o.body || '').slice(0, 140) : '', trackId: Number(o?.track_id) || null, media: o?.media?.kind || '', by: o ? who.get(Number(o.from_id))?.name || '' : '' } : null };
      }),
    });
  }
  if (!what && method === 'POST') {
    const data = await body(request);
    const message = text(data.body, 1000); const track = Number(data.track_id) || null; if (data.media?.once) delete data.media.once; const media = Number(data.forward) ? await carriedMedia({ id: data.forward, group: Boolean(data.forward_group), me, db, env }) : mediaIn(data.media, me) || (await stickerIn(db, data.media, me));
    if (!message && !track && !media) return fail('Write a message.');
    const before = Number(data.forward) ? 0 : await sentBefore(db, 'app_group_messages', me, media); if (before) return reply({ ok: true, id: before });
    const [on, recent, ends] = await Promise.all([switchOn(db, 'messages'), db.select('app_group_messages', 'select=id&from_id=eq.' + me + '&created_at=gt.' + encodeURIComponent(new Date(Date.now() - 60000).toISOString()) + '&limit=30'), endsAt(db, 'group', me, id)]);
    if (!on) return fail('Messages are paused for a little while. Try again soon.', 503);
    if ((recent || []).length >= 25) return fail('Slow down a little.', 429);
    let replyTo = Number(data.reply_to) || null;
    if (replyTo && !((await db.select('app_group_messages', 'select=id&id=eq.' + replyTo + '&group_id=eq.' + id + '&gone_at=is.null&limit=1')) || []).length) replyTo = null;
    const saved = await db.insert('app_group_messages', { ...ends, group_id: id, from_id: me, body: message, track_id: track, media: media || null, reply_to: replyTo });
    tell(inside, { t: 'group', id, from: me });
    await Promise.all([db.update('app_groups', 'id=eq.' + id, { last_at: now() }, { returning: false }), db.update('app_group_members', 'group_id=eq.' + id + '&account_id=eq.' + me, { read_at: now() }, { returning: false })]);
    // Not to people who muted it, nor to anyone with a block between you.
    const blocked = new Set(((await db.select('app_message_blocks', 'select=blocker_id,blocked_id&or=(blocker_id.eq.' + me + ',blocked_id.eq.' + me + ')&limit=1000')) || []).flatMap((b) => [Number(b.blocker_id), Number(b.blocked_id)]));
    const line = /\/wave\?id=\d+\s*$/.test(message) ? '🎬' : message || (media ? (media.kind === 'photo' ? '📷' : media.kind === 'video' ? '🎥' : media.kind === 'poll' ? '📊' : media.kind === 'sticker' ? '🌟' : '🎤') : '🎵');
    ctx.waitUntil(Promise.all(members.filter((m) => Number(m.account_id) !== me && !m.muted && !blocked.has(Number(m.account_id))).map((m) => alert(Number(m.account_id), (viewer.name + (group.name ? ' · ' + group.name : '')).slice(0, 80), line, '/group?id=' + id))).catch(() => {}));
    return reply({ ok: true, id: Number((Array.isArray(saved) ? saved[0] : saved)?.id) || null });
  }
  if (!what && method === 'PATCH') {
    const name = text((await body(request)).name, 40);
    await db.update('app_groups', 'id=eq.' + id, { name }, { returning: false }); await say(id, 'name', name); tell(inside, { t: 'group', id });
    return reply({ ok: true });
  }
  if (what === 'people' && method === 'POST') {
    const want = clean((await body(request)).people).filter((p) => !inside.includes(p)).slice(0, MOST - inside.length);
    if (!want.length) return fail(inside.length >= MOST ? 'The group is full.' : 'They’re already here.');
    if (!(await allowed('group-add', 100, 1440))) return fail('Slow down a little.', 429);
    const ok = await mayAdd(db, me, want);
    if (!ok.length) return fail('These people don’t take messages from you.', 403);
    await db.insert('app_group_members', ok.map((p) => ({ group_id: id, account_id: p, joined_at: now(), read_at: now(), muted: false })), { returning: false });
    const who = await people(ok);
    await say(id, 'added', ok.map((p) => who.get(p)?.name).filter(Boolean).join('، ').slice(0, 200)); tell([...inside, ...ok], { t: 'group', id });
    for (const p of ok) await alert(p, viewer.name, ('Added you to a group' + (group.name ? ': ' + group.name : '')).slice(0, 140), '/group?id=' + id);
    return reply({ ok: true, left: want.length - ok.length });
  }
  if (what === 'people' && method === 'DELETE' && target) {
    // Whoever helps run it can take people out, but not each other or its owner.
    const them = members.find((m) => Number(m.account_id) === target);
    if (!runs || target === me || !them || (!boss && (them.admin || Number(group.owner_id) === target))) return fail('Only the group’s owner can do this.', 403);
    await db.remove('app_group_members', 'group_id=eq.' + id + '&account_id=eq.' + target, { returning: false });
    // The link they came with (or could come back with) stops too.
    await db.update('app_groups', 'id=eq.' + id, { invite_code: null }, { returning: false });
    await say(id, 'removed', (await people([target])).get(target)?.name || ''); tell([...inside], { t: 'group', id });
    return reply({ ok: true });
  }
  // Somebody to help run it, or not any more.
  if (what === 'people' && method === 'PATCH' && target) {
    if (!boss || target === me || !inside.includes(target)) return fail('Only the group’s owner can do this.', 403);
    await db.update('app_group_members', 'group_id=eq.' + id + '&account_id=eq.' + target, { admin: Boolean((await body(request)).admin) }, { returning: false }); tell(inside, { t: 'group', id });
    return reply({ ok: true });
  }
  if (what === 'leave' && method === 'POST') {
    const rest = [...members].sort((p, q) => Number(Boolean(q.admin)) - Number(Boolean(p.admin))).map((m) => Number(m.account_id)).filter((p) => p !== me);
    await say(id, 'left');
    await db.remove('app_group_members', 'group_id=eq.' + id + '&account_id=eq.' + me, { returning: false });
    // The one who's been there longest takes over.
    if (boss && rest.length) await db.update('app_groups', 'id=eq.' + id, { owner_id: rest[0] }, { returning: false });
    tell(rest, { t: 'group', id });
    return reply({ ok: true });
  }
  // From the list, without opening it: read.
  if (what === 'read' && method === 'POST') { await db.update('app_group_members', 'group_id=eq.' + id + '&account_id=eq.' + me, { read_at: now() }, { returning: false }); tell([me], { t: 'read', group: id }); return reply({ ok: true }); }
  if (what === 'mute' && (method === 'POST' || method === 'DELETE')) {
    await db.update('app_group_members', 'group_id=eq.' + id + '&account_id=eq.' + me, { muted: method === 'POST' }, { returning: false });
    return reply({ ok: true });
  }
  if (what === 'typing' && method === 'POST') { tell(inside.filter((p) => p !== me), { t: 'group-typing', id, from: me, name: viewer.name }); return reply({ ok: true }); }
  // An emoji on a message: one each, changed or taken back.
  if (what === 'react' && target && (method === 'POST' || method === 'DELETE')) {
    const m = ((await db.select('app_group_messages', 'select=id,from_id&id=eq.' + target + '&group_id=eq.' + id + '&gone_at=is.null&note=is.null&limit=1')) || [])[0];
    if (!m) return fail('This message is gone.', 404);
    if (method === 'DELETE') await db.remove('app_group_reactions', 'message_id=eq.' + target + '&account_id=eq.' + me, { returning: false });
    else {
      const emoji = String((await body(request)).emoji || '').trim();
      if (!EMOJI.test(emoji) || emoji.length > 16) return fail('Pick an emoji.');
      await db.upsert('app_group_reactions', [{ message_id: target, account_id: me, emoji }], { onConflict: 'message_id,account_id', returning: false });
    }
    tell(inside, { t: 'group', id });
    return reply({ ok: true });
  }
  // Changed, or deleted for yourself only.
  if (target && ((what === 'message' && method === 'PATCH') || (what === 'hide' && method === 'POST'))) {
    const m = ((await db.select('app_group_messages', 'select=id,from_id,body,track_id,media,note,created_at,first_body&id=eq.' + target + '&group_id=eq.' + id + '&gone_at=is.null&note=is.null&limit=1')) || [])[0];
    if (!m) return fail('This message is gone.', 404);
    return actOn({ kind: 'group', act: what === 'message' ? 'edit' : what, m, me, data: method === 'PATCH' ? await body(request) : {}, db, reply, fail, text, ring: () => tell(inside, { t: 'group', id }) });
  }
  // Taking back your own message: gone for everyone, words and file.
  if (what === 'message' && method === 'DELETE' && target) {
    const m = ((await db.select('app_group_messages', 'select=id,from_id,media&id=eq.' + target + '&group_id=eq.' + id + '&limit=1')) || [])[0];
    if (!m || Number(m.from_id) !== me) return fail('Only your own messages.', 403);
    await db.update('app_group_messages', 'id=eq.' + target, { body: '', track_id: null, media: null, first_body: null, gone_at: now() }, { returning: false });
    const mine = filesOf(m.media).filter((f) => String(f).startsWith('dm/' + me + '/'));
    if (mine.length) ctx.waitUntil(createSupabaseStorage(env).removeMany(mine).catch(() => {}));
    tell(inside, { t: 'group', id });
    return reply({ ok: true });
  }
  if (what === 'report' && method === 'POST' && target) {
    const m = ((await db.select('app_group_messages', 'select=id,from_id,body&id=eq.' + target + '&group_id=eq.' + id + '&limit=1')) || [])[0];
    if (!m || Number(m.from_id) === me) return fail('Pick a message.');
    await db.insert('app_message_reports', { reporter_id: me, reported_id: Number(m.from_id), reasons: ['group'], note: ('Group ' + id + ' · message ' + target + ': ' + String(m.body || '')).slice(0, 1000) }, { returning: false });
    return reply({ ok: true });
  }
  return null;
}
