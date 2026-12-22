// Home's rows from your own listening (see taste.ts): on repeat, this part of the day, new from your artists,
// songs to come back to, and ones you've never heard. Worked out on the phone a moment after the page shows,
// and kept, so they're there at once the next time.
import { useEffect, useState } from 'react';
import { useAccount } from '../lib/account';
import { useCatalog, type Track } from '../lib/catalog';
import { heardSongs, useListens } from '../lib/listens';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { partOf, rowsFor, type Rows } from '../lib/taste';
import { Card } from './Card';
import { Shelf } from './Shelf';

let kept: { acc: number; rows: Rows } | null = null;

export function HomeRows() {
  const { t } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const { playList } = usePlayer();
  const acc = account.listener?.id || 0;
  const heard = useListens();
  const [rows, setRows] = useState<Rows | null>(kept?.acc === acc ? kept.rows : null);
  useEffect(() => {
    if (!catalog.tracks.length) return;
    let live = true;
    // After a new song, the rows wait a little: they don't jump about under your finger.
    const id = setTimeout(() => {
      if (!live) return;
      const next = rowsFor(heardSongs(acc), catalog.tracks, new Set(account.likes), new Set(account.follows));
      kept = { acc, rows: next };
      setRows((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    }, rows ? 20000 : 250);
    return () => { live = false; clearTimeout(id); };
  }, [acc, heard, catalog.tracks, account.likes.length, account.follows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rows) return null;
  const row = (key: string, title: string, ids: number[], least = 4) => {
    const list = ids.map((x) => catalog.byId(x)).filter((x): x is Track => Boolean(x && x.audioUrl));
    return list.length >= least ? <Shelf key={key} title={title}>{list.map((x) => <Card key={x.id} track={x} onPress={() => playList(list, x.id)} />)}</Shelf> : null;
  };
  const parts = [t('partNight'), t('partMorning'), t('partDay'), t('partEvening')];
  return (
    <>
      {row('repeat', t('onRepeat'), rows.repeat)}
      {row('now', parts[partOf(Date.now())], rows.now)}
      {row('fresh', t('newForYou'), rows.fresh, 3)}
      {row('back', t('comeBackTo'), rows.back)}
      {row('discover', t('discoverRow'), rows.discover, 6)}
    </>
  );
}
