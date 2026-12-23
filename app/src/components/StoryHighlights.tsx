// Highlights on a profile, like Instagram: a row of circles under the bio, each a set of stories kept
// past their 24 hours. They come with their stories, so one opens at once and a swipe goes on to the
// next. A ring says there's something in it you haven't opened. On your own profile, "New" makes one,
// and holding a circle edits it, moves it to the front or deletes it.
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { reflow } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { deleteHighlight, fetchAhead, handHighlights, highlightsKept, highlightsOf, onHighlights, orderHighlights, type Highlight } from '../lib/stories';
import { MenuSheet, RowScroll } from './WaveSheets';
import { Icon, Press, T } from './ui';

const SIZE = 64;

export function StoryHighlights({ kind, id, mine }: { kind: 'person' | 'artist'; id: number; mine: boolean }) {
  const account = useAccount();
  const { t, colors, rtl } = useSettings();
  const { width } = useWindowDimensions();
  const [list, setList] = useState<Highlight[] | null>(() => highlightsKept(kind, id, account.token));
  const [opening, setOpening] = useState(0);
  const [held, setHeld] = useState<Highlight | null>(null);
  const seen = useRef(new Set<number>());
  const load = useCallback(() => { highlightsOf(kind, id, account.token).then(setList).catch(() => setList((l) => l || [])); }, [kind, id, account.token]);
  useFocusEffect(load);
  useEffect(() => onHighlights(load), [load]);
  // The first story of each, onto the phone ahead of the tap.
  const ready = (list || []).map((h) => h.id).join();
  useEffect(() => { fetchAhead((list || []).slice(0, 5).map((h) => h.group && { ...h.group, stories: h.group.stories.slice(0, 1).map((s) => ({ ...s, seen: false, mine: false })) }).filter((g): g is NonNullable<typeof g> => Boolean(g)), 1); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list || (!list.length && !mine)) return null;
  const open = async (h: Highlight) => {
    if (opening) return;
    setOpening(h.id);
    try {
      const key = await handHighlights(list, h.id, account.token);
      seen.current.add(h.id);
      router.push({ pathname: '/story', params: { key, from: 'profile' } });
    } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); load(); } finally { setTimeout(() => setOpening(0), 300); }
  };
  const first = (h: Highlight) => {
    const next = [h, ...list.filter((x) => x.id !== h.id)];
    setList(next);
    orderHighlights(next.map((x) => x.id), account.token).catch(load);
  };
  const remove = (h: Highlight) => Alert.alert(t('deleteHighlightQ'), t('deleteHighlightHint'), [
    { text: t('cancel'), style: 'cancel' },
    { text: t('delete'), style: 'destructive', onPress: () => { setList(list.filter((x) => x.id !== h.id)); deleteHighlight(h.id, account.token).catch(load); } },
  ]);
  const outer = SIZE + 8;
  return (
    <>
      <RowScroll contentContainerStyle={{ minWidth: width, gap: 14, paddingHorizontal: 16, paddingVertical: 10, flexDirection: rtl ? 'row-reverse' : 'row' }}>
        {list.map((h) => {
          const fresh = h.fresh && !seen.current.has(h.id);
          return (
            <Animated.View key={h.id} layout={reflow}>
              <Press onPress={() => open(h)} onLongPress={mine ? () => setHeld(h) : undefined} scaleTo={0.94} accessibilityLabel={h.title || t('highlightWord')} style={{ width: outer, alignItems: 'center', gap: 5 }}>
                <View style={{ width: outer, height: outer, borderRadius: outer / 2, borderWidth: fresh ? 2 : 1, borderColor: fresh ? colors.text : colors.line, alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ width: SIZE, height: SIZE, borderRadius: SIZE / 2, overflow: 'hidden', backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                    {h.cover ? <Image source={{ uri: h.cover }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" cachePolicy="memory-disk" /> : <Icon name="images-outline" size={24} color={colors.muted} />}
                    {opening === h.id && !h.group ? <ActivityIndicator color="#fff" /> : null}
                  </View>
                </View>
                <T size={12} numberOfLines={1}>{h.title || t('highlightWord')}</T>
              </Press>
            </Animated.View>
          );
        })}
        {mine ? (
          <Press onPress={() => router.push('/highlight-edit' as any)} scaleTo={0.94} accessibilityLabel={t('newHighlight')} style={{ width: outer, alignItems: 'center', gap: 5 }}>
            <View style={{ width: outer, height: outer, borderRadius: outer / 2, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={30} /></View>
            <T size={12}>{t('newWord')}</T>
          </Press>
        ) : null}
      </RowScroll>
      <MenuSheet open={Boolean(held)} onClose={() => setHeld(null)} title={held?.title || t('highlightWord')} items={held ? [
        { icon: 'create-outline', label: t('editHighlight'), onPress: () => router.push({ pathname: '/highlight-edit' as any, params: { id: String(held.id) } }) },
        ...(list[0]?.id !== held.id ? [{ icon: 'arrow-up-outline', label: t('moveFirst'), onPress: () => first(held) }] : []),
        { icon: 'trash-outline', label: t('deleteHighlight'), danger: true, onPress: () => remove(held) },
      ] : []} />
    </>
  );
}
