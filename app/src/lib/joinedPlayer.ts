// Several videos and photos played as one: a player for each file, and one that stands for all of them, whose time runs
// along the line they stand on (clipFiles.ts). With one file it's that file's own player and nothing else.
import { useEffect, useMemo, useRef, useState } from 'react';
import { fileAt } from './clipFiles';
import { JoinedPlayer } from './joined';
import { framesOf } from './videoStill';
import type { Media } from './waveDraft';

export type Joined = { /** The one to play, seek and ask. */ player: any; /** Which file is on. */ on: number; /** Each file's own player (a photo has none). */ each: any[] };

export function useJoined(main: any, files: Media[]): Joined {
  const [on, setOn] = useState(0); const made = useRef(new Map<string, any>()).current;
  const all = useMemo(() => new JoinedPlayer(setOn), [main]);
  const one = files.length < 2;
  const each = files.map((m, i) => {
    if (!i) return main; if (m.type !== 'video') return null;
    if (!made.has(m.uri)) { const p = require('expo-video').createVideoPlayer(m.uri); p.loop = false; p.audioMixingMode = 'mixWithOthers'; made.set(m.uri, p); }
    return made.get(m.uri);
  });
  all.files = files; all.each = each;
  // Going round on its own is only for one alone: of several, the next comes on.
  useEffect(() => { try { main.loop = one; } catch { /* gone */ } }, [main, one]);
  // Taken back out (a step back): the first is on again.
  useEffect(() => { if (all.on >= files.length) { all.on = 0; setOn(0); } }, [files.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { for (const p of made.values()) { try { p.pause(); p.release(); } catch { /* gone */ } } made.clear(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { player: one ? main : all, on: one ? 0 : Math.min(on, files.length - 1), each };
}

/** Small pictures for moments of the line, whichever files they're in, told as they come. */
export function lineFrames(files: Media[], each: any[], times: number[], got: (at: number, picture: any) => void, maxWidth = 130): () => void {
  const by = new Map<number, { k: number; at: number }[]>();
  times.forEach((s, k) => { const { i, at } = fileAt(files, s); by.set(i, [...(by.get(i) || []), { k, at }]); });
  const offs = [...by].map(([i, list]) => {
    const m = files[i]; if (!m) return () => {};
    if (m.type === 'photo') { let on = true; setTimeout(() => { if (on) list.forEach((x) => got(x.k, { uri: m.uri })); }, 0); return () => { on = false; }; }
    let on = true; let off = () => {}; let tries = 0;
    // (One just put in isn't in its player yet: asked again until it is.)
    const ask = () => { off = framesOf(each[i], m.uri, list.map((x) => Math.min(x.at, Math.max(0, m.duration - 0.05))), (n, p) => { if (p) { tries = 99; got(list[n].k, p); } }, maxWidth); if (i && tries++ < 12) setTimeout(() => { if (on && tries < 90) { off(); ask(); } }, 400 + tries * 100); };
    ask(); return () => { on = false; off(); };
  });
  return () => offs.forEach((f) => f());
}
