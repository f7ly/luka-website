// The control panel inside the app (LuKaWaves and its partners): who has it, and how its pages read. The server asks who it is on
// every request; what's here only decides what to show.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { useAccount } from './account';
import { useMain } from './affiliates';
import { api, API_BASE, peek } from './api';
import { useFresh } from './fresh';

export const PANEL = '/api/app/panel';
/** One of the dashboard's own routes. */
export const by = (to: string) => PANEL + '/x/' + to;
const APP = 19;

/** Whether the account signed in has the panel. */
export function usePartner() {
  const { token, listener } = useAccount(); const main = useMain(listener ? { id: listener.id } : null);
  const guess = Boolean(listener && (listener.id === APP || main?.id === APP));
  const [ok, setOk] = useState<boolean | null>(() => (token ? peek<{ ok: boolean }>(PANEL, token)?.ok ?? null : null));
  useEffect(() => { setOk(token ? peek<{ ok: boolean }>(PANEL, token)?.ok ?? null : null); if (token) api<{ ok: boolean }>(PANEL, { token }).then((r) => setOk(Boolean(r.ok))).catch(() => {}); }, [token, guess]);
  return Boolean(token) && (ok ?? guess);
}

/** A page of the panel: what it last said at once, then as it is now, and again by itself while it's open. */
export function usePanel<T>(path: string, every = 20) {
  const { token } = useAccount(); const [data, setData] = useState<T | null>(() => (path ? peek<T>(path, token) ?? null : null)); const [failed, setFailed] = useState(false); const now = useRef(path); now.current = path;
  const load = useCallback(() => (path ? api<T>(path, { token }).then((r) => { if (now.current === path) { setData(r); setFailed(false); } }).catch(() => { if (now.current === path) setFailed(true); }) : Promise.resolve()), [path, token]);
  useEffect(() => { setData(path ? peek<T>(path, token) ?? null : null); setFailed(false); load(); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
  useFresh(load, { every });
  return { data, failed, load, set: setData };
}

/** A long list that comes a page at a time and is looked for as you write; `key` is what the server calls it. */
export function usePages<T extends { id: number }>(road: string, key: string) {
  const { token } = useAccount(); const [q, setQ] = useState(''); const [find, setFind] = useState('');
  useEffect(() => { const id = setTimeout(() => setFind(q.trim()), 250); return () => clearTimeout(id); }, [q]);
  const base = road + (find ? '&q=' + encodeURIComponent(find) : ''); const now = useRef(base); now.current = base; type Page = { more: boolean } & Record<string, T[]>;
  const [rows, setRows] = useState<T[] | null>(() => peek<any>(base, token)?.[key] || null); const [more, setMore] = useState(false); const [failed, setFailed] = useState(false); const busy = useRef(false); const deep = useRef(false);
  const load = useCallback(() => api<Page>(base, { token }).then((r) => { if (now.current !== base) return; setFailed(false); setRows((was) => (deep.current && was ? [...r[key], ...was.filter((x) => !r[key].some((y) => y.id === x.id))] : r[key])); if (!deep.current) setMore(r.more); }).catch(() => { if (now.current === base) setFailed(true); }), [base, key, token]);
  useEffect(() => { deep.current = false; setRows(peek<any>(base, token)?.[key] || null); load(); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
  const again = useCallback(() => { deep.current = false; return load(); }, [load]); useFresh(again, { every: 40 });
  const next = () => { if (!more || busy.current || !rows) return; busy.current = true; api<Page>(base + '&from=' + rows.length, { token }).then((r) => { if (now.current !== base) return; deep.current = true; setRows((was) => [...(was || []), ...r[key].filter((x) => !(was || []).some((y) => y.id === x.id))]); setMore(r.more); }).catch(() => {}).finally(() => { busy.current = false; }); };
  const [picked, setPicked] = useState<number[]>([]); useEffect(() => setPicked([]), [base]); const flip = (id: number) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : l.length < 100 ? [...l, id] : l));
  return { q, setQ, rows, failed, again, next, picked, flip, clear: () => setPicked([]) };
}

/** Something done from the panel: `said` when it went through, the server's words when it didn't. */
export function useDo() {
  const { token } = useAccount(); const [busy, setBusy] = useState(false);
  const run = useCallback(async <T = any>(path: string, method: string, body?: unknown): Promise<T | null> => {
    setBusy(true);
    try { return await api<T>(path, { method, body, token, keep: false }); } catch (e: any) { Alert.alert(e?.message || '…'); return null; } finally { setBusy(false); }
  }, [token]);
  return { run, busy, setBusy, token };
}

/** A picture or a sound from the phone, put with the dashboard's files. */
export async function putFile(token: string | null, file: { uri: string; name: string; type: string }) {
  const form = new FormData();
  if (Platform.OS === 'web') form.append('file', new File([await (await fetch(file.uri)).blob()], file.name, { type: file.type })); else form.append('file', file as any);
  const r = await fetch(API_BASE + by('upload'), { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form }); const said = await r.json().catch(() => ({}));
  if (!r.ok || !said.url) throw new Error(said.error || ''); return said.url as string;
}
export const sure = (title: string, yes: string, no: string, go: () => void, red = true) => Alert.alert(title, undefined, [{ text: no, style: 'cancel' }, { text: yes, style: red ? 'destructive' : 'default', onPress: go }]);
