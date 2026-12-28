// Every artist's station: the ones you follow and listen to first, then everyone else.
import { useMemo } from 'react';
import { useAccount } from './account';
import { useCatalog } from './catalog';
import { heardSongs } from './listens';
import { artistTaste } from './taste';

export function useStations() {
  const catalog = useCatalog(); const account = useAccount();
  return useMemo(() => {
    const has = new Set(catalog.tracks.map((x) => x.artistId));
    const all = catalog.artists.filter((a) => has.has(a.id) && (a.avatar || a.cover));
    const taste = artistTaste(heardSongs(account.listener?.id || 0), new Set(account.likes), new Set(account.follows), catalog.byId); const much = (id: number) => taste.get(id) || 0;
    const sorted = [...all].sort((a, b) => much(b.id) - much(a.id) || b.subscribers - a.subscribers);
    return { all: sorted, mine: sorted.filter((a) => much(a.id) > 0.5), others: sorted.filter((a) => much(a.id) <= 0.5) };
  }, [catalog.tracks, catalog.artists]); // eslint-disable-line react-hooks/exhaustive-deps
}
