// Home, laid out like Spotify's: chips, quick tiles, favourite artists, today's picks, recents.
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Card } from '../../components/Card';
import { Page } from '../../components/Page';
import { Shelf } from '../../components/Shelf';
import { Cover, Glass, Press, T, useRow, VerifiedBadge } from '../../components/ui';
import { useAccount } from '../../lib/account';
import { useCatalog, type SectionId, type Track } from '../../lib/catalog';
import { usePlayer } from '../../lib/player';
import { useSettings } from '../../lib/settings';

type Chip = 'all' | 'audio' | 'frequency';

function todaysMix(list: Track[]) {
  const day = Math.floor(Date.now() / 86400000);
  return [...list].sort((a, b) => ((a.id * 9301 + day * 49297) % 233280) - ((b.id * 9301 + day * 49297) % 233280)).slice(0, 10);
}

export default function Home() {
  const { t, colors, flags } = useSettings();
  const catalog = useCatalog();
  const account = useAccount();
  const player = usePlayer();
  const row = useRow();
  const [chip, setChip] = useState<Chip>('all');
  const config = catalog.config;

  const pool = useMemo(() => (chip === 'all' ? catalog.tracks : catalog.tracks.filter((item) => item.kind === chip)), [chip, catalog.tracks]);
  const recent = player.history.map((id) => catalog.byId(id)).filter((item): item is Track => Boolean(item && item.kind !== 'video' && (chip === 'all' || item.kind === chip)));
  // Quick tiles: what was played last, topped up with the newest songs.
  const quick = [...recent, ...[...pool].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).filter((x) => !recent.includes(x))].slice(0, 6);
  const play = (list: Track[], id: number) => player.playList(list, id);

  const section = (id: SectionId) => {
    switch (id) {
      case 'artist': return (
        catalog.artists.length ? <Shelf key={id} title={t('favoriteArtists')}>
          {catalog.artists.map((a) => (
            <Press key={a.id} onPress={() => router.push({ pathname: '/artist', params: { id: String(a.id) } })} scaleTo={0.95} style={{ width: 130, alignItems: 'center', gap: 10 }}>
              <Image source={{ uri: a.avatar || a.cover }} style={{ width: 130, height: 130, borderRadius: 65, backgroundColor: colors.raised }} contentFit="cover" transition={200} />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, maxWidth: 130 }}>
                <T weight="bold" size={14} numberOfLines={1} style={{ textAlign: 'center', flexShrink: 1 }}>{a.name}</T>
                {a.verified || a.owner ? <VerifiedBadge size={13} owner={a.owner} /> : null}
              </View>
            </Press>
          ))}
        </Shelf> : null
      );
      case 'today': return pool.length ? (
        <Shelf key={id} title={t('today')}>{todaysMix(pool).map((item) => <Card key={item.id} track={item} onPress={() => play(todaysMix(pool), item.id)} />)}</Shelf>
      ) : null;
      case 'recent': {
        // Like Spotify: songs and the artists you opened, newest first. Artists are round.
        const items = (player.recents.length ? player.recents : player.history.map((hid) => ({ type: 'track' as const, id: hid })))
          .map((r) => (r.type === 'artist' ? { kind: 'artist' as const, artist: catalog.artists.find((x) => x.id === r.id) } : { kind: 'track' as const, track: catalog.byId(r.id) }))
          .filter((x: any) => (x.kind === 'artist' ? x.artist : x.track && x.track.kind !== 'video' && (chip === 'all' || x.track.kind === chip)))
          .slice(0, 16) as any[];
        // Artists stay put at the start, like Spotify; songs follow, newest first.
        items.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'artist' ? -1 : 1));
        if (!items.length) return null;
        return (
          <Shelf key={id} title={t('recents')} onShowAll={() => router.push({ pathname: '/collection', params: { kind: 'recent' } })}>
            {items.map((x) => x.kind === 'artist' ? (
              <Press key={'a' + x.artist.id} onPress={() => router.push({ pathname: '/artist', params: { id: String(x.artist.id) } })} scaleTo={0.95} style={{ width: 140, gap: 6 }}>
                <Image source={{ uri: x.artist.avatar || x.artist.cover }} style={{ width: 140, height: 140, borderRadius: 70, backgroundColor: colors.raised }} contentFit="cover" transition={250} />
                <View style={{ gap: 1 }}>
                  <T weight="bold" size={14} numberOfLines={1}>{x.artist.name}</T>
                  <T muted size={13} numberOfLines={1}>{t('artistLabel')}</T>
                </View>
              </Press>
            ) : (
              <Press key={'t' + x.track.id} onPress={() => play(recent, x.track.id)} scaleTo={0.95} style={{ width: 140, gap: 6 }}>
                <Cover uri={x.track.cover} ratio={x.track.coverRatio} size={140} radius={4} />
                <View style={{ gap: 1 }}>
                  <T weight="bold" size={14} numberOfLines={1}>{x.track.title}</T>
                  <T muted size={13} numberOfLines={1}>{(x.track.kind === 'frequency' ? t('frequencyLabel') : t('single')) + ' • ' + catalog.artistOf(x.track).name}</T>
                </View>
              </Press>
            ))}
          </Shelf>
        );
      }
      case 'frequency': {
        const list = catalog.tracks.filter((x) => x.kind === 'frequency');
        return chip !== 'audio' && list.length ? (
          <Shelf key={id} title={t('frequencies')} onShowAll={() => router.push({ pathname: '/collection', params: { kind: 'frequency' } })}>
            {list.map((item) => <Card key={item.id} track={item} onPress={() => play(list, item.id)} />)}
          </Shelf>
        ) : null;
      }
      case 'audio': {
        const list = catalog.tracks.filter((x) => x.kind === 'audio');
        return chip !== 'frequency' && list.length ? (
          <Shelf key={id} title={t('songs')} onShowAll={() => router.push({ pathname: '/collection', params: { kind: 'audio' } })}>
            {list.map((item) => <Card key={item.id} track={item} onPress={() => play(list, item.id)} />)}
          </Shelf>
        ) : null;
      }
      case 'exclusives': return chip === 'all' && flags.homeExclusives && catalog.videos.length ? (
        <Shelf key={id} title={t('exclusives')} onShowAll={() => router.push('/exclusives')}>
          {catalog.videos.map((item) => (
            <Press key={item.id} onPress={() => router.push({ pathname: '/exclusives', params: { id: String(item.id) } })} scaleTo={0.95} style={{ width: 150, gap: 8 }}>
              <Cover uri={item.cover} ratio={item.coverRatio} size={150} radius={4} />
              <T weight="bold" size={14} numberOfLines={1}>{item.title}</T>
            </Press>
          ))}
        </Shelf>
      ) : null;
      default: return null;
    }
  };

  const chips: [Chip, string][] = [['all', t('all')], ['audio', t('songs')], ['frequency', t('frequencies')]];

  return (
    <Page bar={(
      <View style={[row, { gap: 8, paddingHorizontal: 16, }]}>
        <Press onPress={() => router.push(account.listener ? '/profile' : '/account')} hitSlop={8} scaleTo={0.88}
          style={{ width: 32, height: 32, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          {account.listener
            ? <T weight="bold" size={14} style={{ color: colors.accentText, textAlign: 'center' }}>{account.listener.name.slice(0, 1).toUpperCase()}</T>
            : <Image source={{ uri: catalog.artist.avatar }} style={{ width: 32, height: 32 }} />}
        </Press>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[row, { gap: 8 }]}>
          {chips.map(([key, label]) => (
            <Press key={key} onPress={() => setChip(key)} scaleTo={0.92}
              style={{ paddingHorizontal: 14, height: 32, borderRadius: 16, justifyContent: 'center', backgroundColor: chip === key ? colors.accent : colors.raised }}>
              <T weight="medium" size={13} style={{ textAlign: 'center', color: chip === key ? colors.accentText : colors.text }}>{label}</T>
            </Press>
          ))}
        </ScrollView>
      </View>
    )}>
      {config.notice ? (
        <View style={{ marginHorizontal: 16, marginTop: 8 }}>
          <Glass radius={10} style={{ padding: 12 }}><T weight="medium" size={13}>{config.notice}</T></Glass>
        </View>
      ) : null}

      {catalog.error && !catalog.tracks.length ? <T muted style={{ padding: 24, textAlign: 'center' }}>{t('offline')}</T> : null}

      <Animated.View entering={FadeIn.duration(300)} style={[row, { flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, marginTop: 8, justifyContent: 'space-between' }]}>
        {quick.map((item) => {
          const current = player.current?.id === item.id;
          return (
            <Press key={item.id} onPress={() => play(quick, item.id)} scaleTo={0.96}
              style={[row, { width: '48.5%', height: 56, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.raised, gap: 10 }]}>
              <Cover uri={item.cover} ratio={item.coverRatio} size={56} radius={0} style={{ backgroundColor: colors.dark ? '#2f3136' : '#d9dade' }} />
              <T weight="bold" size={13} numberOfLines={2} style={{ flex: 1, paddingEnd: 8 }}>{item.title}</T>
              {current && player.playing ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.text, marginEnd: 10 }} /> : null}
            </Press>
          );
        })}
      </Animated.View>

      {config.sections.filter((s) => s.on).map((s, i) => (
        <Animated.View key={s.id} entering={FadeIn.delay(80 + i * 60).duration(350)}>{section(s.id)}</Animated.View>
      ))}
    </Page>
  );
}
