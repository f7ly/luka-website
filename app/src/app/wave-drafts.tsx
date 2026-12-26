// Drafts: every wave you kept for later, checked as you look: ready, or what's wrong with it. Tap one to
// carry on; choose several to delete them together.
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '../lib/goBack';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { useSettings } from '../lib/settings';
import { ago } from '../lib/social';
import { checkFiles, type Finding } from '../lib/waveCheck';
import { waveSeconds } from '../lib/waveClips';
import { handOverDraft, listDrafts, removeDraft, startWave, type Draft } from '../lib/waveDraft';
import { clock } from '../lib/waves';

export default function WaveDrafts() {
  const { t, colors, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [list, setList] = useState<Draft[] | null>(null);
  const [state, setState] = useState<Record<string, Finding[]>>({});
  const [choosing, setChoosing] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const load = useCallback(async () => {
    const drafts = await listDrafts();
    setList(drafts);
    const seen: Record<string, Finding[]> = {};
    for (const d of drafts) seen[d.id] = await checkFiles(d.media, waveSeconds(d.media[0]?.duration || 0, d.edits)).catch(() => []);
    setState(seen);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const drop = (ids: string[]) => Alert.alert(t('deleteDraft'), ids.length > 1 ? t('deleteDraftsMany', { n: ids.length }) : '', [
    { text: t('cancel'), style: 'cancel' },
    { text: t('delete'), style: 'default', onPress: async () => { for (const id of ids) await removeDraft(id).catch(() => {}); setChosen([]); setChoosing(false); load(); } },
  ]);
  const open = (d: Draft) => {
    if (choosing) { setChosen((x) => (x.includes(d.id) ? x.filter((y) => y !== d.id) : [...x, d.id])); return; }
    if (state[d.id]?.some((f) => f.key === 'missing' || f.key === 'empty')) { Alert.alert(t('draftBroken'), t('draftBrokenHint'), [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'default', onPress: async () => { await removeDraft(d.id); load(); } }]); return; }
    handOverDraft(d); router.push('/wave-post');
  };
  const size = (width - 24 - 16) / 3;
  const broken = (list || []).filter((d) => state[d.id]?.some((f) => f.key === 'missing' || f.key === 'empty'));
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 10, flexDirection: dir, alignItems: 'center' }}>
        <View style={{ width: 70, alignItems: rtl ? 'flex-end' : 'flex-start' }}><GlassIcon icon="chevron-back" flip onPress={() => goBack()} label={t('back')} /></View>
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('drafts')}{list?.length ? ' · ' + list.length : ''}</T>
        <Press onPress={() => { setChoosing(!choosing); setChosen([]); }} hitSlop={8} style={{ width: 70, alignItems: rtl ? 'flex-start' : 'flex-end', opacity: list?.length ? 1 : 0 }}><T weight="bold" size={14}>{choosing ? t('cancel') : t('selectWord')}</T></Press>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: insets.bottom + 100, gap: 14 }}>
        <T muted size={13} style={{ textAlign: rtl ? 'right' : 'left' }}>{t('draftsHint')}</T>
        {broken.length ? (
          <Press onPress={() => drop(broken.map((d) => d.id))} style={{ flexDirection: dir, alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, backgroundColor: colors.brandSoft }}>
            <Icon name="alert-circle" size={20} color={colors.red} /><T weight="bold" size={13} style={{ flex: 1 }}>{t('draftsBrokenClear', { n: broken.length })}</T><Icon name="trash-outline" size={18} color={colors.red} />
          </Press>
        ) : null}
        {list && !list.length ? (
          <View style={{ alignItems: 'center', gap: 14, paddingTop: 80 }}>
            <Icon name="document-text-outline" size={44} color={colors.muted} /><T weight="bold" size={16}>{t('noDrafts')}</T>
            <Press onPress={() => startWave(router.push)} style={{ height: 44, paddingHorizontal: 24, borderRadius: 22, backgroundColor: colors.brand, justifyContent: 'center' }}><T weight="bold" style={{ color: colors.brandText }}>{t('post')}</T></Press>
          </View>
        ) : null}
        <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 8 }}>
          {(list || []).map((d) => {
            const f = state[d.id]; const bad = f?.find((x) => x.stops) || f?.[0]; const v = d.media[0]?.type === 'video'; const on = chosen.includes(d.id);
            return (
              <View key={d.id} style={{ width: size, gap: 5 }}>
                <Press onPress={() => open(d)} onLongPress={() => drop([d.id])} scaleTo={0.97} style={{ width: size, height: size * 1.34, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.raised }}>
                  <Image source={{ uri: d.cover || d.media[0]?.uri }} style={{ width: '100%', height: '100%', opacity: bad?.stops ? 0.35 : 1 }} contentFit="cover" />
                  <View style={{ position: 'absolute', left: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, height: 20, borderRadius: 5, backgroundColor: 'rgba(0,0,0,0.6)' }}>
                    <Icon name={v ? 'videocam' : 'images'} size={11} color="#fff" /><T weight="bold" size={11} style={{ color: '#fff' }}>{v ? clock(Math.round(d.media[0].duration || 0)) : d.media.length}</T>
                  </View>
                  {choosing ? <View style={{ position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: '#fff', backgroundColor: on ? colors.brand : 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' }}>{on ? <Icon name="checkmark" size={14} color={colors.brandText} /> : null}</View> : null}
                </Press>
                <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}>
                  {f ? <Icon name={bad ? (bad.stops ? 'alert-circle' : 'warning') : 'checkmark-circle'} size={14} color={bad ? (bad.stops ? colors.red : '#f5a623') : '#22b573'} /> : null}
                  <T weight="bold" size={12} numberOfLines={1} style={{ flexShrink: 1 }}>{f ? t(bad ? (('found_' + bad.key) as any) : 'draftReady') : t('checkingWord')}</T>
                </View>
                <T muted size={11} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}>{d.title || d.caption || ago(d.savedAt)}</T>
              </View>
            );
          })}
        </View>
      </ScrollView>
      {choosing && chosen.length ? (
        <Press onPress={() => drop(chosen)} style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 14, height: 50, borderRadius: 25, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={16} style={{ color: colors.brandText }}>{t('delete')} ({chosen.length})</T>
        </Press>
      ) : null}
    </View>
  );
}
