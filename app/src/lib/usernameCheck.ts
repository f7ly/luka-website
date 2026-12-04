// Live "available / not available" for a @username while it is typed (sign-up and edit profile).
import { useEffect, useState } from 'react';
import { api } from './api';

export type UsernameState = '' | 'checking' | 'free' | 'taken' | 'invalid' | 'mine';
export const USERNAME_RULE = /^(?=.{1,10}$)[a-z0-9](?:[a-z0-9._]*[a-z0-9])?$/;
export const cleanUsername = (v: string) => v.toLowerCase().replace(/[^a-z0-9._]/g, '').slice(0, 10);

export function useUsernameCheck(handle: string, current = '', token?: string | null): UsernameState {
  const [state, setState] = useState<UsernameState>('');
  useEffect(() => {
    const h = handle.trim().replace(/^@/, '').toLowerCase();
    if (!h) { setState(''); return; }
    if (current && h === current) { setState('mine'); return; }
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
