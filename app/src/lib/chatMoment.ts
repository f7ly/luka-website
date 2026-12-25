// What's made in the chat's camera goes up here after its screen has closed: the chat shows it at once,
// faded, until it's there. A dropped connection waits for the network and carries on.
import type { StoryLayout } from '../components/StoryLayers';
import { api } from './api';
import { pathOf } from './chatSend';
import { sendOut } from './sending';
import type { Msg } from './social';
import { frontOf } from './videoFront';
import { put, type Trip } from './waveUpload';

export type ChatTo = { id: number; group: boolean; name: string; face: string };
/** Looked at once, played one more time, or kept in the chat. */
export type Stay = 'replay' | 'once' | 'keep';
export type Moment = { kind: 'photo' | 'video'; uri: string; poster?: string; /** What's written and drawn over a video. */ over?: string; w: number; h: number; seconds: number; filter?: string; layout?: StoryLayout | null; track?: number | null; muted?: boolean };

async function up(uri: string, ext: 'jpg' | 'png' | 'mp4' | 'mov', token: string | null, tell: (part: number) => void, go: Trip) {
  const type = { jpg: 'image/jpeg', png: 'image/png', mp4: 'video/mp4', mov: 'video/quicktime' }[ext];
  const film = ext === 'mp4' || ext === 'mov' ? await frontOf(uri) : null;
  try { const slot = await api<{ url: string; path: string }>('/api/app/s/message-upload', { method: 'POST', body: { ext }, token }); await put(slot.url, { uri: film?.uri || uri, type }, tell, go); return slot.path; } finally { film?.done(); }
}
/** The message a moment becomes. */
export const mediaOf = (m: Moment, files: { path: string; poster?: string; over?: string }, stay: Stay) => ({
  kind: m.kind, ...files, w: m.w, h: m.h, seconds: m.seconds, ...(m.filter ? { filter: m.filter } : {}), ...(m.layout ? { layout: m.layout } : {}), ...(m.track ? { track: m.track } : {}), ...(m.muted ? { muted: true } : {}),
  ...(stay === 'keep' ? {} : { once: true, ...(stay === 'replay' ? { again: true } : {}) }),
});
export function sendMoments(to: ChatTo, list: Moment[], stay: Stay, token: string | null, onFail: (words: string) => void) {
  const now = Date.now(); const none = () => {};
  list.forEach((m, i) => {
    const msg = { id: -now - i - Math.random(), mine: true, body: '', trackId: null, at: new Date().toISOString(), note: '', by: { id: 0, name: '', avatar: '' }, media: { ...mediaOf(m, { path: '' }, stay), url: m.uri, poster: m.poster, over: m.over } } as unknown as Msg;
    sendOut(to, msg, {
      onFail,
      make: async (tell, go) => {
        const [path, poster, over] = await Promise.all([up(m.uri, m.kind === 'photo' ? 'jpg' : /\.mov($|\?|#)/i.test(m.uri) ? 'mov' : 'mp4', token, tell, go), m.poster ? up(m.poster, 'jpg', token, none, go) : undefined, m.over ? up(m.over, 'png', token, none, go) : undefined]);
        return { media: mediaOf(m, { path, ...(poster ? { poster } : {}), ...(over ? { over } : {}) }, stay) };
      },
      post: (extra) => api(pathOf(to), { method: 'POST', body: { body: '', ...extra }, token, keep: false }),
    });
  });
}
