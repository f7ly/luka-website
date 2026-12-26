// Everything behind an arrow of the music's first page that isn't songs: the artists (all, or the ones you follow), the stations, your mixes.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { BackArrow, BackTop, MixTile, Round, SIDE, SmallTitle } from '../components/MusicParts';
import { Page, useGrowing } from '../components/Page';
import { Press, T, useRow, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { peek } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { forYou, type Mix } from '../lib/forYou';
import { useSettings } from '../lib/settings';

export default function All() {
  const { kind } = useLocalSearchParams<{ kind: 'artists' | 'stations' | 'mixes' }>();
  const { t } = useSettings(); const row = useRow(); const catalog = useCatalog(); const account = useAccount(); const { width } = useWindowDimensions();
  const [mine, setMine] = useState(false);
  const [mixes, setMixes] = useState<Mix[]>(peek<any>('/api/app/for-you', account.token)?.mixes || []);
  useEffect(() => { if (kind === 'mixes') forYou(account.token).then((r) => { if (r.mixes?.length) setMixes(r.mixes); }); }, [kind, account.token]);
  const people = useMemo(() => {
    const has = new Set(catalog.tracks.map((x) => x.artistId)); const follows = (id: number) => account.follows.includes(id);
    const list = kind === 'stations' ? catalog.artists.filter((a) => has.has(a.id) && (a.avatar || a.cover)).sort((a, b) => (b.subscribers || 0) - (a.subscribers || 0)) : catalog.artists;
    return mine ? list.filter((a) => follows(a.id)) : [...list.filter((a) => follows(a.id)), ...list.filter((a) => !follows(a.id))];
  }, [kind, mine, catalog.artists, catalog.tracks, account.follows]);
  const grow = useGrowing(kind === 'mixes' ? mixes.length : people.length);
  const title = t(kind === 'mixes' ? 'yourMixes' : kind === 'stations' ? 'radio' : 'artistsChip');
  const each = (many: number, gap: number) => Math.floor((width - SIDE * 2 - gap * (many - 1)) / many);
  const across = Math.max(3, Math.floor(width / 160)); const two = Math.max(2, Math.floor(width / 260));
  const tab = (on: boolean, name: string, press: () => void) => (
    <Press onPress={press} hitSlop={8} accessibilityRole="tab" accessibilityState={{ selected: on }} style={{ alignItems: 'center' }}>
      <T weight="semi" size={17} faint={!on} style={{ letterSpacing: undefined }}>{name}</T>
      <T size={6} style={{ lineHeight: 9, opacity: on ? 1 : 0 }}>●</T>
    </Press>
  );
  return (
    <Page inTabs={false} onNearEnd={grow.more} wave={{ crest: 60, side: <BackArrow />, title: <SmallTitle>{title}</SmallTitle>, top: (
      <BackTop title={title}>{kind === 'artists' && account.listener ? <View style={[row, { gap: 22, marginTop: 14 }]}>{tab(!mine, t('all'), () => setMine(false))}{tab(mine, t('following'), () => setMine(true))}</View> : null}</BackTop>
    ) }}>
      <View style={[row, { flexWrap: 'wrap', paddingHorizontal: SIDE, paddingTop: 21, columnGap: kind === 'mixes' ? 13 : 14, rowGap: 22, alignItems: 'flex-start' }]}>
        {kind === 'mixes' ? mixes.slice(0, grow.shown).map((m) => <MixTile key={m.artist_id} mix={m} size={each(two, 13)} />)
          : people.slice(0, grow.shown).map((a) => (
            <Round key={a.id} name={a.name} uri={a.avatar || a.cover} size={each(across, 14)} mark={a.verified || a.owner ? <VerifiedBadge page={a} tone={a.verified} size={12} owner={a.owner} /> : null}
              onPress={() => router.push(kind === 'stations' ? { pathname: '/radio', params: { artist: String(a.id) } } : { pathname: '/artist', params: { id: String(a.id) } })} />
          ))}
        {mine && !people.length ? <T muted size={14} style={{ width: '100%', textAlign: 'center', paddingVertical: 40 }}>{t('noFollowsYet')}</T> : null}
      </View>
    </Page>
  );
}
