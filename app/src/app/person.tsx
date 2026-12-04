// Another listener's profile, opened from search: their picture (a GIF moves), name, blue badge,
// and the playlists they chose to show on their profile.
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlaylistArt } from '../components/PlaylistArt';
import { TrackRow } from '../components/TrackRow';
import { useTrackMenu } from '../components/TrackMenu';
import { Avatar, Glass, Icon, Press, T, useRow, VerifiedBadge } from '../components/ui';
import { api } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';

type Person = { id: number; name: string; avatar: string; verified: boolean };
type List = { id: number; name: string; items: number[] };

export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors } = useSettings();
  const catalog = useCatalog();
  const player = usePlayer();
  const menu = useTrackMenu();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const [person, setPerson] = useState<Person | null>(null);
  const [lists, setLists] = useState<List[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api<{ person: Person; playlists: List[] }>(`/api/app/people/${Number(id)}`)
      .then((data) => { setPerson(data.person); setLists(data.playlists || []); })
      .catch(() => setFailed(true));
  }, [id]);

  const songsOf = (list: List) => list.items.map((x) => catalog.byId(x)).filter((x): x is Track => Boolean(x));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 140 }}>
        <LinearGradient colors={[colors.dark ? '#3a3b40' : '#d9d9de', colors.bg]} style={{ paddingTop: insets.top + 56, paddingBottom: 22, alignItems: 'center', gap: 14 }}>
          {person ? <Avatar name={person.name} uri={person.avatar} size={150} /> : <View style={{ width: 150, height: 150 }} />}
          {person ? (
            <View style={[row, { gap: 8, paddingHorizontal: 24 }]}>
              <T weight="bold" size={28} numberOfLines={2} style={{ textAlign: 'center', flexShrink: 1 }}>{person.name}</T>
              {person.verified ? <VerifiedBadge size={20} /> : null}
            </View>
          ) : null}
        </LinearGradient>

        {!person && !failed ? <ActivityIndicator style={{ marginTop: 30 }} color={colors.muted} /> : null}
        {failed ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('somethingWrong')}</T> : null}

        {person ? (
          <View style={{ paddingTop: 6 }}>
            <T weight="bold" size={20} style={{ paddingHorizontal: 16, marginBottom: 8 }}>{t('publicPlaylists')}</T>
            {!lists.length ? <T muted size={14} style={{ paddingHorizontal: 16 }}>{t('noPublicPlaylists')}</T> : null}
            {lists.map((list) => {
              const songs = songsOf(list);
              const shown = open === list.id;
              return (
                <View key={list.id}>
                  <Press onPress={() => setOpen(shown ? null : list.id)} scaleTo={0.98} style={[row, { gap: 12, paddingHorizontal: 16, paddingVertical: 8 }]}>
                    <PlaylistArt items={list.items} size={56} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <T weight="medium" size={16} numberOfLines={1}>{list.name}</T>
                      <T muted size={13}>{t('songsCount', { n: songs.length })}</T>
                    </View>
                    {songs.length ? (
                      <Press haptic onPress={() => player.playList(songs)} hitSlop={8} scaleTo={0.85}
                        style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                        <Icon name="play" size={20} color={colors.accentText} />
                      </Press>
                    ) : null}
                    <Icon name={shown ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
                  </Press>
                  {shown ? songs.map((track) => <TrackRow key={track.id} track={track} list={songs} onMenu={menu.open} />) : null}
                </View>
              );
            })}
          </View>
        ) : null}
      </ScrollView>

      <Press onPress={() => router.back()} style={{ position: 'absolute', top: insets.top + 8, left: 14 }} hitSlop={10} accessibilityLabel={t('back')}>
        <Glass radius={22} interactive style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="chevron-back" size={22} flip /></Glass>
      </Press>
    </View>
  );
}
