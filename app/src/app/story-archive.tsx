// Your story archive, like Instagram's: every story of yours from the last 30 days (only you see
// it), newest first with its date. Tap one to watch it; Select to make a highlight from several
// (or, opened from a highlight, to add to it).
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { changeHighlight, handStories, loadArchive, makeHighlight, type ArchivedStory } from '../lib/stories';

export default function StoryArchive() {
  const { pick, highlight } = useLocalSearchParams<{ pick?: string; highlight?: string }>();
  const account = useAccount();
  const { t, colors, rtl, lang } = useSettings();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [list, setList] = useState<ArchivedStory[] | null>(null);
  const [selecting, setSelecting] = useState(Boolean(pick || highlight));
  const [chosen, setChosen] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { loadArchive(account.token).then(setList).catch(() => setList([])); }, [account.token]);
  const cell = (width - 4) / 3;
  const day = (at: string) => { const d = new Date(at); return { n: d.getDate(), m: d.toLocaleDateString(lang === 'ar' ? 'ar' : 'en', { month: 'short' }) }; };

  const open = (s: ArchivedStory) => {
    if (selecting) { setChosen((c) => (c.includes(s.id) ? c.filter((x) => x !== s.id) : [...c, s.id])); return; }
    const me = account.asArtist && account.listener?.artist ? account.listener.artist : account.listener;
    handStories([{ key: 'archive', owner: { id: Number(account.listener?.id), name: me?.name || '', avatar: (me as any)?.avatar || '' } as any, mine: true, stories: [s], allSeen: true, latest: s.at }]);
    router.push({ pathname: '/story', params: { key: 'archive', from: 'profile' } });
  };
  const done = async () => {
    if (!chosen.length || busy) return;
    if (highlight) {
      setBusy(true);
      await changeHighlight(Number(highlight), { add: chosen }, account.token).catch(() => {});
      router.back();
      return;
    }
    const finish = async (title?: string) => {
      setBusy(true);
      try { await makeHighlight((title || '').trim(), chosen, Boolean(account.asArtist), account.token); router.back(); }
      catch (problem: any) { setBusy(false); Alert.alert(problem?.message || t('somethingWrong')); }
    };
    if (Alert.prompt) Alert.prompt(t('newHighlight'), t('highlightNameHint'), (title) => finish(title), 'plain-text', t('highlightWord'));
    else finish(t('highlightWord'));
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top }}>
      <View style={{ height: 50, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10 }}>
        <Press onPress={() => router.back()} hitSlop={10} accessibilityLabel={t('back')}><Icon name={rtl ? 'chevron-forward' : 'chevron-back'} size={26} /></Press>
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{highlight ? t('addToHighlight') : selecting ? t('newHighlight') : t('storyArchive')}</T>
        {selecting ? (
          <Press onPress={done} disabled={!chosen.length || busy} hitSlop={10}>
            {busy ? <ActivityIndicator /> : <T weight="bold" size={16} style={{ color: chosen.length ? '#3797f0' : colors.faint }}>{t('done')}</T>}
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
        <FlatList data={list} numColumns={3} keyExtractor={(s) => String(s.id)} columnWrapperStyle={{ gap: 2, flexDirection: rtl ? 'row-reverse' : 'row' }} contentContainerStyle={{ gap: 2, paddingBottom: insets.bottom + 20 }}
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
                {selecting ? (
                  <View style={{ position: 'absolute', bottom: 6, right: 6, width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: '#fff', backgroundColor: at >= 0 ? '#3797f0' : 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center' }}>
                    {at >= 0 ? <T weight="bold" size={12} style={{ color: '#fff' }}>{at + 1}</T> : null}
                  </View>
                ) : null}
              </Press>
            );
          }} />
      )}
    </View>
  );
}
