// Live "available / not available" for a @username while it is typed (sign-up and edit profile).
import { useEffect, useState } from 'react';
import { api } from './api';

export type UsernameState = '' | 'checking' | 'free' | 'taken' | 'invalid' | 'mine';
export const USERNAME_RULE = /^(?=.{1,10}$)[A-Za-z0-9](?:[a-z0-9._]*[a-z0-9])?$/;
// The first letter may be a capital (like Luka); the rest is small.
export const cleanUsername = (v: string, max = 10) => { const h = v.replace(/^@/, '').replace(/[^A-Za-z0-9._]/g, ''); return (h.charAt(0) + h.slice(1).toLowerCase()).slice(0, max); };

export function useUsernameCheck(handle: string, current = '', token?: string | null): UsernameState {
  const [state, setState] = useState<UsernameState>('');
  useEffect(() => {
    const h = cleanUsername(handle.trim(), 24);
    if (!h) { setState(''); return; }
    if (current && h.toLowerCase() === current.toLowerCase()) { setState('mine'); return; }
    if (!USERNAME_RULE.test(h)) { setState('invalid'); return; }
    setState('checking');
    let live = true;
    const timer = setTimeout(() => {
      api<any>(`/api/app/username/check?u=${encodeURIComponent(h)}`, { token: token || undefined })
        .then((r) => { if (live) setState(r.mine ? 'mine' : r.available ? 'free' : r.reason === 'invalid' ? 'invalid' : 'taken'); })
        .catch(() => { if (live) setState(''); });
    }, 300);
    return () => { live = false; clearTimeout(timer); };
  }, [handle, current, token]);
  return state;
}
