// What the banner over the app shows when someone writes to you: their picture, the streak you have,
// and a small picture of what they sent (a photo, a song's number for its cover, a wave, a story).
import { mediaOut } from './messages-more.js';

export async function handleGlance({ path, method, url, db, me, reply, people, streaksOf }) {
  if (path !== '/api/app/s/glance' || method !== 'GET') return null;
  const file = (p) => (p ? url.origin + '/media/' + String(p).split('/').map(encodeURIComponent).join('/') : '');
  const chat = Number(url.searchParams.get('chat')) || 0, group = Number(url.searchParams.get('group')) || 0;
  const none = reply({ person: null, streak: null, thumb: '', trackId: null });
  if (!chat && !group) return none;
  // A group's last message only for someone in it.
  if (group && !((await db.select('app_group_members', 'select=group_id&group_id=eq.' + group + '&account_id=eq.' + me + '&limit=1').catch(() => [])) || []).length) return none;
  const [rows, runs] = await Promise.all([
    chat
      ? db.select('app_messages', 'select=id,from_id,body,track_id,media,story_id,story_note&from_id=eq.' + chat + '&to_id=eq.' + me + '&gone_at=is.null&order=id.desc&limit=1').catch(() => [])
      : db.select('app_group_messages', 'select=id,from_id,body,track_id,media&group_id=eq.' + group + '&from_id=neq.' + me + '&gone_at=is.null&note=is.null&order=id.desc&limit=1').catch(() => []),
    chat ? streaksOf(db, me, [chat]) : new Map(),
  ]);
  const m = (rows || [])[0];
  const from = chat || Number(m?.from_id) || 0;
  const wave = Number(String(m?.body || '').match(/\/wave\?id=(\d+)\s*$/)?.[1]) || 0;
  const picture = async () => {
    if (m?.media?.kind === 'photo') return mediaOut(m.media, url.origin)?.url || '';
    // Only what everyone may see, and only while it's there.
    if (wave) return file(((await db.select('app_waves', 'select=poster_path&id=eq.' + wave + '&status=eq.live&visibility=eq.everyone&limit=1').catch(() => [])) || [])[0]?.poster_path);
    if (m?.story_id) {
      const s = ((await db.select('app_stories', 'select=kind,media_path,poster_path,status,expires_at&id=eq.' + Number(m.story_id) + '&limit=1').catch(() => [])) || [])[0];
      if (s && s.status === 'live' && Date.parse(s.expires_at) > Date.now()) return file(s.poster_path || (s.kind === 'photo' ? s.media_path : ''));
    }
    return '';
  };
  const [who, thumb] = await Promise.all([from ? people([from]) : new Map(), picture()]);
  return reply({ person: who.get(from) || null, streak: runs.get(chat) || null, thumb, trackId: Number(m?.track_id) || null });
}
