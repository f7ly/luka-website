// The phone's own database is what the app shows, everywhere: it's kept as things really are even for pages that aren't
// open. When something changes (yours or someone else's), and now and then, the pages that matter are read into it
// quietly, so any of them opens already right, with nothing to wait for or pull.
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { api, making } from './api';
import { onChange } from './fresh';
import type { Listener } from './account';

const mine = (me: Listener) => [
  `/api/app/w/profile/${me.artist ? 'artist/' + Number(me.artist.id) : 'person/' + Number(me.id)}`,
  `/api/app/people/${me.id}/following`, `/api/app/people/${me.id}/followers`, `/api/app/people/${me.id}`,
  '/api/app/w/activity', '/api/app/w/badge', '/api/app/s/inbox', '/api/app/s/groups', '/api/app/w/stories',
];
// Asked for less often: they change slowly.
const slow = (me: Listener) => ['/api/app/s/following', '/api/app/posts/feed', '/api/app/charts/top', `/api/app/s/person/${me.id}`, '/api/app/w/collections', '/api/app/w/suggested', '/api/app/w/settings', '/api/app/w/liked', '/api/app/w/saved'];

export function useKeptReady(me: Listener | null, token: string | null) {
  useEffect(() => {
    if (!me || !token) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const read = (paths: string[]) => { if (AppState.currentState === 'background' || making()) return; paths.forEach((p) => { api(p, { token }).catch(() => {}); }); };
    const soon = (wait: number) => { if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; read(mine(me)); }, wait); };
    const first = setTimeout(() => read([...mine(me), ...slow(me)]), 6000);
    const off = onChange(() => soon(900));
    const tick = setInterval(() => read(mine(me)), 90000);
    const long = setInterval(() => read(slow(me)), 6 * 60000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') soon(800); });
    return () => { clearTimeout(first); clearInterval(tick); clearInterval(long); if (timer) clearTimeout(timer); off(); sub.remove(); };
  }, [me?.id, me?.artist?.id, token]); // eslint-disable-line react-hooks/exhaustive-deps
}
