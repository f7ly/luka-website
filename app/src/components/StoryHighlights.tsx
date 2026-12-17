// Highlights on a profile, like Instagram: a row of circles under the bio, each a set of stories kept
// past their 24 hours. On your own profile, "New" makes one from your archive, and holding a circle
// renames or deletes it.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { changeHighlight, deleteHighlight, highlightsOf, watchHighlight, type Highlight } from '../lib/stories';
import { Icon, Press, T } from './ui';

const SIZE = 64;

export function StoryHighlights({ kind, id, mine }: { kind: 'person' | 'artist'; id: number; mine: boolean }) {
  const account = useAccount();
  const { t, colors, rtl } = useSettings();
  const [list, setList] = useState<Highlight[] | null>(null);
  const load = () => highlightsOf(kind, id, account.token).then(setList);
  useEffect(() => { load(); }, [kind, id, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list || (!list.length && !mine)) return null;
  const open = async (h: Highlight) => {
    try { const key = await watchHighlight(h.id, account.token); router.push({ pathname: '/story', params: { key, from: 'profile' } }); }
    catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); load(); }
  };
  const edit = (h: Highlight) => {
    if (!mine) return;
    Alert.alert(h.title || t('highlightWord'), undefined, [
      { text: t('renameWord'), onPress: () => Alert.prompt?.(t('renameWord'), undefined, async (title) => { await changeHighlight(h.id, { title: title || '' }, account.token).catch(() => {}); load(); }, 'plain-text', h.title) },
      { text: t('editStoriesWord'), onPress: () => router.push({ pathname: '/story-archive', params: { highlight: String(h.id) } }) },
      { text: t('deleteHighlight'), style: 'destructive', onPress: async () => { await deleteHighlight(h.id, account.token).catch(() => {}); load(); } },
      { text: t('cancel'), style: 'cancel' },
    ]);
  };
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: 16, paddingVertical: 10, flexDirection: rtl ? 'row-reverse' : 'row' }}>
      {list.map((h) => (
        <Press key={h.id} onPress={() => open(h)} onLongPress={() => edit(h)} scaleTo={0.94} accessibilityLabel={h.title || t('highlightWord')} style={{ width: SIZE + 6, alignItems: 'center', gap: 5 }}>
          <View style={{ width: SIZE + 6, height: SIZE + 6, borderRadius: (SIZE + 6) / 2, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: SIZE, height: SIZE, borderRadius: SIZE / 2, overflow: 'hidden', backgroundColor: colors.raised }}>
              {h.cover ? <Image source={{ uri: h.cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" cachePolicy="memory-disk" /> : null}
            </View>
          </View>
          <T size={12} numberOfLines={1}>{h.title || ' '}</T>
        </Press>
      ))}
      {mine ? (
        <Press onPress={() => router.push({ pathname: '/story-archive', params: { pick: '1' } })} scaleTo={0.94} accessibilityLabel={t('newHighlight')} style={{ width: SIZE + 6, alignItems: 'center', gap: 5 }}>
          <View style={{ width: SIZE + 6, height: SIZE + 6, borderRadius: (SIZE + 6) / 2, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="add" size={30} />
          </View>
          <T size={12}>{t('newWord')}</T>
        </Press>
      ) : null}
    </ScrollView>
  );
}
