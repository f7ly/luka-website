// How long songs are, where it's known: asked for a list at a time, and kept while the app is open.
import { useEffect, useState } from 'react';
import { useAccount } from './account';
import { api } from './api';

const known: Record<string, number> = {}; const asked = new Set<number>();
export function useLengths(list: { id: number }[]) {
  const account = useAccount(); const [, again] = useState(0);
  const want = list.map((x) => x.id).filter((id) => id > 0 && !asked.has(id)).slice(0, 100).join();
  useEffect(() => {
    if (!want) return; let on = true; const ids = want.split(',').map(Number); ids.forEach((id) => asked.add(id));
    api<{ lengths: Record<string, number> }>('/api/app/w/lengths?ids=' + want, { token: account.token })
      .then((r) => { Object.assign(known, r.lengths); if (on) again((n) => n + 1); }).catch(() => ids.forEach((id) => asked.delete(id)));
    return () => { on = false; };
  }, [want]); // eslint-disable-line react-hooks/exhaustive-deps
  return known;
}
