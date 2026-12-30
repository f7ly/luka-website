// Jam: listening together. The host's phone tells the server what plays and where; every guest's
// phone asks every two seconds and follows (same song, same second, play or pause).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert } from 'react-native';
import { useAccount } from './account';
import { api, API_BASE } from './api';
import { useCatalog, type Track } from './catalog';
import { afterTold } from './jamNow';
import { livePosition, pendingSeek, usePlayer } from './player';
import { useSettings } from './settings';

export type JamPerson = { id: number; name: string; username: string; avatar: string };
export type Jam = {
  code: string; host: JamPerson; mine: boolean; track_id: number | null; position: number; playing: boolean;
  queue: number[]; updated_at: number; now: number; ended: boolean; members: JamPerson[];
};
type JamApi = {
  jam: Jam | null;
  link: string;
  start: () => Promise<Jam>;
  join: (code: string) => Promise<Jam>;
  leave: () => Promise<void>;
};
const JamContext = createContext<JamApi>({ jam: null, link: '', start: async () => { throw new Error('no jam'); }, join: async () => { throw new Error('no jam'); }, leave: async () => {} });
export const useJam = () => useContext(JamContext);

export function JamProvider({ children }: { children: ReactNode }) {
  const { token } = useAccount();
  const { t } = useSettings();
  const catalog = useCatalog();
  const player = usePlayer();
  const [jam, setJam] = useState<Jam | null>(null);
  const jamRef = useRef<Jam | null>(null);
  jamRef.current = jam;
  // Fresh values for the timers below.
  const now = useRef({ player, catalog });
  now.current = { player, catalog };
  const quietUntil = useRef(0);

  const call = useCallback(<R,>(path: string, options: { method?: string; body?: unknown } = {}) => api<R>(path, { ...options, token }), [token]);
  const state = () => {
    const { player: p } = now.current;
    const pos = livePosition();
    return { track_id: p.current?.id ?? null, position: pos, playing: p.playing, queue: p.queue.slice(p.index, p.index + 100).map((x) => x.id) };
  };

  // Back in a Jam after the app was closed.
  useEffect(() => {
    if (!token) { setJam(null); return; }
    call<{ jam: Jam | null }>('/api/app/jam/mine').then((r) => setJam(r.jam && !r.jam.ended ? r.jam : null)).catch(() => {});
  }, [token, call]);

  // Host: say what plays whenever it changes, and the position every few seconds.
  const push = useCallback(() => {
    const j = jamRef.current;
    if (!j?.mine) return;
    call<{ jam: Jam }>(`/api/app/jam/${j.code}`, { method: 'PUT', body: state() }).then((r) => setJam((on) => afterTold(on, r.jam))).catch(() => {});
  }, [call]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (jam?.mine) push(); }, [player.current?.id, player.playing, jam?.mine, jam?.code, push]);
  useEffect(() => {
    if (!jam?.mine) return;
    const id = setInterval(push, 4000);
    return () => clearInterval(id);
  }, [jam?.mine, jam?.code, push]);

  // Guest: follow the host.
  useEffect(() => {
    if (!jam || jam.mine) return;
    let stop = false;
    const tick = async () => {
      const asked = Date.now();
      let r: { jam: Jam } | null = null;
      try { r = await call<{ jam: Jam }>(`/api/app/jam/${jam.code}`); } catch (e: any) { if (e?.status === 404) r = { jam: { ...jam, ended: true } }; }
      if (stop || !r) return;
      const j = r.jam;
      if (j.ended) { setJam(null); Alert.alert(t('jam'), t('jamEnded')); return; }
      setJam(j);
      if (Date.now() < quietUntil.current || !j.track_id) return;
      const { player: p, catalog: c } = now.current;
      const pos = livePosition();
      const trip = (Date.now() - asked) / 1000;
      const want = j.position + (j.playing ? (j.now - j.updated_at) / 1000 + trip / 2 : 0);
      if (p.current?.id !== j.track_id) {
        const list = [j.track_id, ...j.queue.filter((x) => x !== j.track_id)].map((x) => c.byId(x)).filter((x): x is Track => Boolean(x));
        if (!list.length) return;
        p.playList(list, j.track_id);
        pendingSeek(j.track_id, want + 1);
        quietUntil.current = Date.now() + 3000;
        return;
      }
      if (j.playing !== p.playing) { p.toggle(); quietUntil.current = Date.now() + 1500; return; }
      if (j.playing && Math.abs(pos - want) > 2.5) { p.seek(want); quietUntil.current = Date.now() + 2500; }
    };
    tick();
    const id = setInterval(tick, 2000);
    return () => { stop = true; clearInterval(id); };
  }, [jam?.code, jam?.mine, call]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo<JamApi>(() => ({
    jam,
    link: jam ? `${API_BASE}/j/${jam.code}` : '',
    start: async () => { const r = await call<{ jam: Jam }>('/api/app/jam', { method: 'POST', body: state() }); setJam(r.jam); return r.jam; },
    join: async (code) => {
      const r = await call<{ jam: Jam }>(`/api/app/jam/${code.toUpperCase()}`);
      if (r.jam.ended) throw new Error(t('jamEnded'));
      setJam(r.jam);
      return r.jam;
    },
    leave: async () => { const j = jamRef.current; setJam(null); if (j) await call(`/api/app/jam/${j.code}`, { method: 'DELETE' }).catch(() => {}); },
  }), [jam, call, t]); // eslint-disable-line react-hooks/exhaustive-deps

  return <JamContext.Provider value={value}>{children}</JamContext.Provider>;
}
