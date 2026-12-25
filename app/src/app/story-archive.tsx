// Your story archive, like Instagram's: every story of yours from the last 30 days (only you see
// it), newest first with its date. Tap one to watch it; Select to make a highlight from several
// (or, opened from a highlight, to add to it).
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Icon, Press, T } from '../components/ui';
import { compact } from '../lib/social';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { handStories, loadArchive, storyMonth, type StoryMonth, type ArchivedStory } from '../lib/stories';

export default function StoryArchive() {
  const { pick } = useLocalSearchParams<{ pick?: string }>();
  const account = useAccount();
  const { t, colors, rtl, lang } = useSettings();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [list, setList] = useState<ArchivedStory[] | null>(null);
  const [selecting, setSelecting] = useState(Boolean(pick));
  const [chosen, setChosen] = useState<number[]>([]);
  const [month, setMonth] = useState<StoryMonth | null>(null);
  useEffect(() => { if (!pick) storyMonth(account.token).then(setMonth).catch(() => {}); }, [account.token, pick]);
  useEffect(() => { loadArchive(account.token).then(setList).catch(() => setList([])); }, [account.token]);
  const cell = (width - 4) / 3;
  const day = (at: string) => { const d = new Date(at); return { n: d.getDate(), m: d.toLocaleDateString(lang === 'ar' ? 'ar' : 'en', { month: 'short' }) }; };

  const open = (s: ArchivedStory) => {
    if (selecting) { setChosen((c) => (c.includes(s.id) ? c.filter((x) => x !== s.id) : [...c, s.id])); return; }
    const me = account.asArtist && account.listener?.artist ? account.listener.artist : account.listener;
    // With the ones from the same day, so a tap goes on through that day.
    const near = (list || []).filter((x) => new Date(x.at).toDateString() === new Date(s.at).toDateString()).reverse();
    handStories([{ key: 'archive', owner: { id: Number(account.listener?.id), name: me?.name || '', avatar: (me as any)?.avatar || '' } as any, mine: true, stories: near, allSeen: true, latest: s.at }]);
    router.push({ pathname: '/story', params: { key: 'archive', from: 'profile', start: String(s.id) } });
  };
  const done = async () => {
    if (!chosen.length) return;
    // Its name, cover and order are chosen on the next page.
    router.replace({ pathname: '/highlight-edit' as any, params: { picks: chosen.join(',') } });
  };
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  // The last 30 days at the top: how they did, and who watches the most.
  const summary = !selecting && month?.views ? (
    <View style={{ margin: 14, padding: 16, borderRadius: 16, backgroundColor: colors.raised, gap: 14 }}>
      <T weight="bold" size={15} style={{ textAlign: rtl ? 'right' : 'left' }}>{t('storyMonthTitle')}</T>
      <View style={{ flexDirection: dir }}>
        {([[month.views, t('viewsWord')], [month.people, t('peopleWord')], [month.likes, t('likesWord')], [month.average, t('perStory')]] as const).map(([n, label]) => (
          <View key={label} style={{ flex: 1, alignItems: 'center', gap: 2 }}><T weight="bold" size={20}>{compact(Number(n))}</T><T muted size={12}>{label}</T></View>
        ))}
      </View>
      {month.fans.length ? (
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
          <T muted size={13} style={{ flex: 1, textAlign: rtl ? 'right' : 'left' }}>{t('watchMost')}</T>
          {month.fans.map((p) => <Press key={p.id} onPress={() => router.push({ pathname: '/wave-profile', params: { kind: 'person', id: String(p.id) } })} accessibilityLabel={p.name}><Avatar name={p.name} uri={p.avatar || undefined} size={34} /></Press>)}
        </View>
      ) : null}
    </View>
  ) : null;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top }}>
      <View style={{ height: 50, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10 }}>
        <Press onPress={() => router.back()} hitSlop={10} accessibilityLabel={t('back')}><Icon name={rtl ? 'chevron-forward' : 'chevron-back'} size={26} /></Press>
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{selecting ? t('newHighlight') : t('storyArchive')}</T>
        {selecting ? (
          <Press onPress={done} disabled={!chosen.length} hitSlop={10}>
            <T weight="bold" size={16} style={{ color: chosen.length ? colors.text : colors.faint }}>{t('nextWord')}</T>
          </Press>
        ) : (
          <Press onPress={() => setSelecting(true)} hitSlop={10}><T weight="bold" size={15}>{t('selectWord')}</T></Press>
        )}
      </View>
      {!list ? <ActivityIndicator style={{ marginTop: 40 }} /> : !list.length ? (
        <View style={{ alignItems: 'center', padding: 40, gap: 10 }}>
          <Icon name="time-outline" size={40} />
          <T weight="bold" size={16}>{t('archiveEmpty')}</T>
          <T muted size={14} style={{ textAlign: 'center' }}>{t('archiveEmptyHint')}</T>
        </View>
      ) : (
        <FlatList showsVerticalScrollIndicator={false} data={list} numColumns={3} ListHeaderComponent={summary} keyExtractor={(s) => String(s.id)} columnWrapperStyle={{ gap: 2, flexDirection: rtl ? 'row-reverse' : 'row' }} contentContainerStyle={{ gap: 2, paddingBottom: insets.bottom + 20 }}
          extraData={[chosen, selecting]}
          renderItem={({ item }) => {
            const d = day(item.at);
            const at = chosen.indexOf(item.id);
            return (
              <Press onPress={() => open(item)} scaleTo={0.97} style={{ width: cell, height: cell * 1.6, backgroundColor: colors.raised }}>
                <Image source={{ uri: item.poster || item.media }} style={{ width: '100%', height: '100%' }} contentFit="cover" cachePolicy="memory-disk" />
                <View style={{ position: 'absolute', top: 6, left: 6, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center' }}>
                  <T weight="bold" size={14} style={{ color: '#000', lineHeight: 16 }}>{d.n}</T>
                  <T size={9} style={{ color: '#000' }}>{d.m}</T>
                </View>
                {!selecting && item.views ? <View style={{ position: 'absolute', left: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 4, height: 20, paddingHorizontal: 7, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.55)' }}><Icon name="eye" size={11} color="#fff" /><T weight="bold" size={11} style={{ color: '#fff' }}>{item.views}</T></View> : null}
                {selecting ? (
                  <View style={{ position: 'absolute', bottom: 6, right: 6, width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: '#fff', backgroundColor: at >= 0 ? '#fff' : 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center' }}>
                    {at >= 0 ? <T weight="bold" size={12} style={{ color: '#000' }}>{at + 1}</T> : null}
                  </View>
                ) : null}
              </Press>
            );
          }} />
      )}
    </View>
  );
}
