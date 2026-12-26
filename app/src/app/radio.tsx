// A station: from an artist or a song, a long mix of theirs and of the artists their followers also follow.
import { listTop } from '../components/ListHeader';
import { BackArrow, BackTop, PartTitle, Round, SIDE, SmallTitle } from '../components/MusicParts';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, useWindowDimensions, View } from 'react-native';
import { Page, useGrowing } from '../components/Page';
import { useTrackMenu } from '../components/TrackMenu';
import { TrackRow } from '../components/TrackRow';
import { Cover, Icon, Press, useRow, WholeCover } from '../components/ui';
import { useAccount } from '../lib/account';
import { relatedArtists } from '../lib/radio';
import { forYou } from '../lib/forYou';
import { useStations } from '../lib/stations';
import { useCatalog, type Artist, type Track } from '../lib/catalog';
import { useSettings } from '../lib/settings';

const mixUp = <X,>(arr: X[]) => arr.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);

export default function Radio() {
  const { artist, track, mix } = useLocalSearchParams<{ artist?: string; track?: string; mix?: string }>();
  // Opened with nothing chosen (Library › Stations): every station, yours first.
  return artist || track || mix ? <Station /> : <Stations />;
}

/** All the stations: the artists you follow and listen to, then everyone else. */
function Stations() {
  const { t } = useSettings(); const row = useRow(); const { width } = useWindowDimensions(); const { mine, others } = useStations();
  const grow = useGrowing(others.length); const across = Math.max(3, Math.floor(width / 160)); const size = Math.floor((width - SIDE * 2 - 14 * (across - 1)) / across);
  const grid = (title: string, list: typeof mine) => (list.length ? (
    <View style={{ marginBottom: 26 }}>
      {title ? <PartTitle title={title} /> : null}
      <View style={[row, { flexWrap: 'wrap', gap: 14, rowGap: 22, paddingHorizontal: SIDE, paddingTop: title ? 14 : 0, alignItems: 'flex-start' }]}>
        {list.map((a) => <Round key={a.id} name={a.name} uri={a.avatar || a.cover} size={size} onPress={() => router.push({ pathname: '/radio', params: { artist: String(a.id) } })} />)}
      </View>
    </View>
  ) : null);
  return (
    <Page inTabs={false} onNearEnd={grow.more} wave={{ crest: 60, side: <BackArrow />, title: <SmallTitle>{t('stations')}</SmallTitle>, top: <BackTop title={t('stations')} /> }}>
      <View style={{ height: 21 }} />
      {grid(t('stationsForYou'), mine)}
      {grid(mine.length ? t('popularRadio') : '', others.slice(0, grow.shown))}
    </Page>
  );
}

function Station() {
  const { artist: artistParam, track: trackParam, mix: mixParam } = useLocalSearchParams<{ artist?: string; track?: string; mix?: string }>();
  const { t, rtl } = useSettings();
  const catalog = useCatalog();
  const account = useAccount();
  const menu = useTrackMenu();
  const seedTrack = trackParam ? catalog.byId(Number(trackParam)) : undefined;
  const artistId = Number(artistParam) || Number(mixParam) || seedTrack?.artistId || 0;
  const [mixIds, setMixIds] = useState<number[] | null>(null);
  const artist = catalog.artists.find((a) => a.id === artistId);
  const [near, setNear] = useState<number[] | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!artistId) { setNear([]); return; }
    if (mixParam) {
      // The account's own mix: its order comes from the server (most played first).
      forYou(account.token).then((r) => { const m = r.mixes.find((x) => x.artist_id === artistId); setMixIds(m?.tracks || []); setNear(m?.close || []); });
      return;
    }
    relatedArtists(artistId).then(setNear);
  }, [artistId]);

  // Built once when the related artists arrive: two of theirs, then one from someone close.
  const list = useMemo(() => {
    if (near === null) return [];
    if (mixParam) return (mixIds || []).map((x) => catalog.byId(x)).filter((x): x is Track => Boolean(x));
    const own = mixUp(catalog.songsOf(artistId).filter((x) => x.id !== seedTrack?.id));
    const others = mixUp(near.flatMap((a) => catalog.songsOf(a)));
    const out: Track[] = seedTrack ? [seedTrack] : [];
    for (let i = 0, j = 0; out.length < 80 && (i < own.length || j < others.length);) {
      if (i < own.length) out.push(own[i++]);
      if (i < own.length && out.length < 80) out.push(own[i++]);
      if (j < others.length && out.length < 80) out.push(others[j++]);
    }
    return out;
  }, [near, mixIds, catalog.tracks.length, artistId]); // eslint-disable-line react-hooks/exhaustive-deps

  const grow = useGrowing(list.length, 25);

  // The English half of names like "LuKa | لوكا", so the title stays short.
  const name = seedTrack?.title || (artist?.name || '').split('|')[0].trim() || artist?.name || '';
  const title = mixParam ? t('mixTitle', { name }) : t('radioTitle', { name });
  const nearArtists = (near || []).map((id) => catalog.artists.find((a) => a.id === id)).filter(Boolean) as typeof catalog.artists;
  const inIt = [artist, ...nearArtists].filter(Boolean).slice(0, 3).map((a) => a!.name);
  const save = async () => {
    if (!account.listener) { router.push('/account'); return; }
    setSaving(true);
    try {
      const made = await account.createPlaylist(title);
      for (const x of list.slice(0, 50)) await account.addToPlaylist(made.id, x.id);
      Alert.alert(title, t('savedRadio'));
    } catch { /* offline */ } finally { setSaving(false); }
  };

  return (
    <Page inTabs={false} onNearEnd={grow.more} wave={listTop({
      title, list, subtitle: inIt.length ? t('radioWith', { names: inIt.join(rtl ? '، ' : ', ') }) : t('madeForYou'),
      // Three circles: the song (or the artist) in front, two artists close to it behind.
      art: (
        <View style={{ width: 128, height: 128, alignItems: 'center', justifyContent: 'center' }}>
          {nearArtists[0] ? <View style={{ position: 'absolute', left: 0 }}><Round64 a={nearArtists[0]} /></View> : null}
          {nearArtists[1] ? <View style={{ position: 'absolute', right: 0 }}><Round64 a={nearArtists[1]} /></View> : null}
          <Front track={seedTrack?.cover ? seedTrack : undefined} uri={artist?.avatar || artist?.cover} />
        </View>
      ),
      actions: <Press haptic onPress={save} disabled={saving} hitSlop={10} scaleTo={0.85} accessibilityLabel={t('addToPlaylist')}><Icon name={saving ? 'hourglass-outline' : 'add-circle-outline'} size={27} /></Press>,
    })}>
      <View style={{ height: 15 }} />
      {list.slice(0, grow.shown).map((x) => <TrackRow key={x.id} track={x} list={list} onMenu={(item) => menu.open(item)} />)}
    </Page>
  );
}
const Round64 = ({ a }: { a: Artist }) => <Cover square uri={a.avatar || a.cover} ratio={1} size={64} radius={32} />;
function Front({ track, uri }: { track?: Track; uri?: string }) { const { colors } = useSettings(); return <View style={{ borderRadius: track ? 24 : 52, borderWidth: 4, borderColor: colors.bg, overflow: 'hidden', backgroundColor: colors.bg }}>{track ? <WholeCover track={track} room={{ width: 120, height: 96 }} radius={20} /> : <Cover square uri={uri} ratio={1} size={96} radius={48} />}</View>; }
