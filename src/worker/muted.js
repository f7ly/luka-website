// Settings › Muted: whose stories are kept to the end, and the chats and groups that stay quiet. Each is let go of where it was muted.
import { WAVE_FACE, waveFace } from './faces.js';
import { sure } from './blocks.js';

export async function handleMuted({ path, method, db, me, reply, fail, faces, mediaUrl, blockedWith }) {
  if (path !== '/api/app/w/muted' || method !== 'GET') return null;
  if (!me) return fail('Sign in first.', 401);
  const [stories, everyChat, inGroups, off] = await Promise.all([
    sure(() => db.select('app_story_mutes', 'select=owner_key&account_id=eq.' + me + '&order=created_at.desc&limit=200')),
    sure(() => db.select('app_message_marks', 'select=other_id&listener_id=eq.' + me + '&muted=eq.true&limit=200')),
    sure(() => db.select('app_group_members', 'select=group_id&account_id=eq.' + me + '&muted=eq.true&limit=200')), blockedWith(),
  ]);
  const chats = (everyChat || []).filter((r) => !off.has(Number(r.other_id)));
  const keys = (stories || []).map((r) => String(r.owner_key)).filter((k) => !(k[0] === 'p' && off.has(Number(k.slice(1))))); const of = (letter) => keys.filter((k) => k[0] === letter).map((k) => Number(k.slice(1)));
  const others = (chats || []).map((r) => Number(r.other_id)); const groups = (inGroups || []).map((r) => Number(r.group_id));
  const [face, pages, named] = await Promise.all([
    faces([...new Set([...of('p'), ...others])]),
    of('a').length ? db.select('app_artists', 'select=id,name,username,avatar_url,verified,owner' + WAVE_FACE + '&removed=not.is.true&id=in.(' + of('a').join(',') + ')') : [],
    groups.length ? db.select('app_groups', 'select=id,name&id=in.(' + groups.join(',') + ')') : [],
  ]);
  const page = new Map((pages || []).map((a) => { const f = waveFace(a); return [Number(a.id), { id: Number(a.id), artistId: Number(a.id), name: f.name, username: f.username || '', avatar: mediaUrl(f.avatar_url || '') }]; }));
  return reply({
    stories: keys.map((k) => { const p = k[0] === 'a' ? page.get(Number(k.slice(1))) : face(Number(k.slice(1))); return p && { ...p, key: k }; }).filter(Boolean),
    chats: others.map(face).filter(Boolean),
    groups: (named || []).map((g) => ({ id: Number(g.id), name: g.name || '' })),
  });
}
