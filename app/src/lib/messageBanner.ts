// A message that arrives while the app is open: said by our own banner at the top of whatever is on
// screen (see components/MessageBanner), in place of the phone's.
import { peek, api } from './api';
import type { Person, StreakNow, Thread } from './social';

export type Glance = { person: Person | null; streak: StreakNow | null; thumb: string; trackId: number | null };
export type Said = { key: number; title: string; body: string; link: string } & Glance;

const NOTHING: Glance = { person: null, streak: null, thumb: '', trackId: null };
let show: ((said: Said) => void) | null = null;
export const bannerHost = (next: typeof show) => { show = next; return () => { if (show === next) show = null; }; };

/** True when the banner took it; false leaves it to the phone's own notification. */
export async function sayMessage(alert: { id: number; title: string; body: string; link?: string | null }, token: string | null) {
  const link = alert.link || '';
  const [, kind, id] = link.match(/^\/(chat|group)\?id=(\d+)/) || [];
  if (!show || !kind) return false;
  const known = kind === 'chat' ? peek<{ threads: Thread[] }>('/api/app/s/inbox', token)?.threads?.find((x) => x.person.id === Number(id)) : undefined;
  const card = (glance: Glance | null) => show?.({ ...NOTHING, ...(known ? { person: known.person, streak: known.streak || null } : {}), ...(glance || {}), key: alert.id, title: alert.title, body: alert.body, link });
  const more = api<Glance>(`/api/app/s/glance?${kind}=${id}`, { token }).catch(() => null);
  // Someone the phone knows: said at once, and what was sent joins it a moment later.
  if (known) { card(null); more.then((g) => { if (g) card(g); }); return true; }
  const glance = await Promise.race([more, new Promise<null>((done) => setTimeout(() => done(null), 700))]);
  if (!show) return false;
  card(glance);
  return true;
}
