// Everything a chat can send, of two or a group, each by its own way up (see sending.ts).
import { api } from './api';
import { sendChatVideo, type ChatVideo } from './chatVideo';
import { sendOut, type Place, type Steps } from './sending';
import type { Msg } from './social';
import { clearVoice } from './voiceClean';
import { put } from './waveUpload';

export type Say = { place: Place; token: string | null; me: number; /** The message it answers. */ to?: Msg | null; onFail: (words: string) => void };
export const pathOf = (p: Place) => (p.group ? `/api/app/s/groups/${p.id}` : `/api/app/s/messages/${p.id}`);
let n = 0;
/** How it looks until it's there. */
const local = (s: Say, x: Partial<Msg>): Msg => ({ id: -Date.now() - (n += 1) / 1000, mine: true, body: '', trackId: null, at: new Date().toISOString(), ...(s.place.group ? { note: '', by: { id: s.me, name: '', avatar: '' } } : {}), ...(s.to ? { replyTo: { id: s.to.id, mine: s.to.mine, gone: false, body: s.to.body, trackId: s.to.trackId, media: s.to.media?.kind || '' } } : {}), ...x } as Msg);
// Words with no connection are kept by the phone, even with the app closed, and the chat shows them from there; what carries a file waits here.
const give = (s: Say, msg: Msg, make?: Steps['make']) => sendOut(s.place, msg, { make, onFail: s.onFail, post: (extra) => api<any>(pathOf(s.place), { method: 'POST', body: { body: msg.body, track_id: msg.trackId, ...(s.to ? { reply_to: s.to.id } : {}), ...(extra || {}) }, token: s.token, keep: !make }) });
const slot = (ext: string, token: string | null) => api<{ url: string; path: string }>('/api/app/s/message-upload', { method: 'POST', body: { ext }, token });

export const sayWords = (s: Say, body: string, trackId: number | null = null) => give(s, local(s, { body, trackId }));
export const sayPhoto = (s: Say, f: { uri: string; w: number; h: number }, body = '') => give(s, local(s, { body, media: { kind: 'photo', url: f.uri, w: f.w, h: f.h, seconds: 0 } }), async (tell, go) => {
  const to = await slot('jpg', s.token); await put(to.url, { uri: f.uri, type: 'image/jpeg' }, tell, go);
  return { media: { kind: 'photo', path: to.path, w: f.w, h: f.h } };
});
export const sayVoice = (s: Say, f: { uri: string; seconds: number }) => {
  const msg = local(s, { media: { kind: 'voice', url: f.uri, w: 0, h: 0, seconds: f.seconds } });
  return give(s, msg, async (tell, go) => {
    // Made clear first (it isn't stuck while that's going on), and heard the same here.
    const going = setInterval(() => tell(0), 2000); let uri = f.uri; try { uri = await clearVoice(f.uri, f.seconds); } finally { clearInterval(going); } msg.media!.url = uri;
    const to = await slot('m4a', s.token); await put(to.url, { uri, type: 'audio/mp4' }, tell, go);
    return { media: { kind: 'voice', path: to.path, seconds: f.seconds } };
  });
};
export const sayVideo = (s: Say, v: ChatVideo, body = '') => give(s, local(s, { body, media: { kind: 'video', url: v.uri, poster: v.poster, w: v.w, h: v.h, seconds: v.seconds } }), async (tell, go) => ({ media: await sendChatVideo(v, s.token, tell, go) }));
export const saySticker = (s: Say, st: { url: string; path: string; width: number; height: number }) => { const msg = local(s, { media: { kind: 'sticker', url: st.url, w: st.width, h: st.height, seconds: 0 } }); return give(s, msg, async () => ({ media: { kind: 'sticker', path: st.path } })); };
export const sayPoll = (s: Say, p: { question: string; options: string[] }) => give(s, local(s, { media: { kind: 'poll', url: '', w: 0, h: 0, seconds: 0, ...p, results: p.options.map(() => 0), total: 0, voted: null } }), async () => ({ media: { kind: 'poll', ...p } }));
