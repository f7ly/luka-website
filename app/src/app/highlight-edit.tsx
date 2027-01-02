// A highlight made or changed on one page: its cover, its name, and your stories to choose from. The
// number on each is its place in the highlight; a tap adds it or takes it out. "Change cover" makes the
// next tap choose the cover.
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Keyboard, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { smallPicture } from '../lib/coverSize';
import { goBack } from '../lib/goBack';
import { Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { api } from '../lib/api';
import { changeHighlight, deleteHighlight, loadArchive, makeHighlight, type ArchivedStory, type StoryGroup } from '../lib/stories';
import { ink } from '../lib/themes';

export default function HighlightEdit() {
  const { id, picks } = useLocalSearchParams<{ id?: string; picks?: string }>();
  const account = useAccount();
  const { t, colors, font, rtl, lang } = useSettings();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [list, setList] = useState<ArchivedStory[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [title, setTitle] = useState('');
  const [chosen, setChosen] = useState<number[]>(() => String(picks || '').split(',').map(Number).filter(Boolean));
  const [cover, setCover] = useState(0);
  const [covering, setCovering] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setFailed(false);
    try {
      const [mine, had] = await Promise.all([loadArchive(account.token), id ? api<{ group: StoryGroup }>(`/api/app/w/highlights/${id}`, { token: account.token }) : null]);
      const inside = had?.group.stories || [];
      if (had) { setTitle(had.group.title || ''); setChosen(inside.map((s) => s.id)); setCover((had.group as any).coverId || inside[0]?.id || 0); }
      // What's in it first, then the rest, newest first.
      const ids = new Set(inside.map((s) => s.id));
      setList([...inside, ...mine.filter((s) => !ids.has(s.id))]);
    } catch { setFailed(true); }
  };
  useEffect(() => { load(); }, [id, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = useMemo(() => new Map((list || []).map((s) => [s.id, s])), [list]);
  const front = byId.get(chosen.includes(cover) ? cover : chosen[0]);
  const still = (s?: ArchivedStory) => (s ? s.poster || (s.kind === 'photo' ? s.media : '') : '');
  const cell = (width - 4) / 3;
  const tap = (s: ArchivedStory) => {
    Keyboard.dismiss();
    if (covering) { setChosen((c) => (c.includes(s.id) ? c : [...c, s.id])); setCover(s.id); setCovering(false); return; }
    setChosen((c) => (c.includes(s.id) ? c.filter((x) => x !== s.id) : [...c, s.id]));
  };
  const save = async () => {
    if (!chosen.length || busy) return;
    setBusy(true);
    try {
      if (id) await changeHighlight(Number(id), { title: title.trim(), stories: chosen, cover: front?.id }, account.token);
      else await makeHighlight(title.trim() || t('highlightWord'), chosen, Boolean(account.asArtist), account.token, front?.id);
      goBack();
    } catch (problem: any) { setBusy(false); Alert.alert(problem?.message || t('somethingWrong')); }
  };
  const remove = () => Alert.alert(t('deleteHighlightQ'), t('deleteHighlightHint'), [
    { text: t('cancel'), style: 'cancel' },
    { text: t('delete'), style: 'default', onPress: () => { setBusy(true); deleteHighlight(Number(id), account.token).then(() => goBack()).catch((e: any) => { setBusy(false); Alert.alert(e?.message || t('somethingWrong')); }); } },
  ]);
  const head = (
    <View style={{ alignItems: 'center', paddingTop: 14, paddingBottom: 16, gap: 12 }}>
      <Press onPress={() => setCovering((x) => !x)} disabled={!chosen.length} scaleTo={0.96} accessibilityLabel={t('changeCover')} style={{ alignItems: 'center', gap: 8 }}>
        <View style={{ width: 104, height: 104, borderRadius: 52, borderWidth: covering ? 2 : 1, borderColor: covering ? colors.text : colors.line, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 94, height: 94, borderRadius: 47, overflow: 'hidden', backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
            {still(front) ? <Image source={smallPicture(still(front))} style={{ width: '100%', height: '100%' }} contentFit="cover" cachePolicy="memory-disk" /> : <Icon name="images-outline" size={30} color={colors.muted} />}
          </View>
        </View>
        {chosen.length ? <T weight="bold" size={14}>{t('changeCover')}</T> : null}
      </Press>
      <TextInput value={title} onChangeText={setTitle} maxLength={30} placeholder={t('highlightName')} placeholderTextColor={colors.faint} returnKeyType="done"
        style={{ alignSelf: 'stretch', marginHorizontal: 40, height: 50, borderRadius: 25, backgroundColor: colors.raised, textAlign: 'center', color: colors.text, ...font.medium, fontSize: 16, paddingVertical: 0 }} />
      <T muted size={13}>{covering ? t('pickCover') : t('pickStories')}</T>
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top }}>
      <View style={{ height: 50, flexDirection: dir, alignItems: 'center', paddingHorizontal: 16 }}>
        <Press onPress={() => goBack()} hitSlop={10} style={{ width: 70 }}><T size={16} style={{ textAlign: rtl ? 'right' : 'left' }}>{t('cancel')}</T></Press>
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{id ? t('editHighlight') : t('newHighlight')}</T>
        <Press onPress={save} disabled={!chosen.length || busy} hitSlop={10} style={{ width: 70, alignItems: rtl ? 'flex-start' : 'flex-end' }}>
          {busy ? <ActivityIndicator /> : <T weight="bold" size={16} style={{ color: chosen.length ? colors.text : colors.faint }}>{t('done')}</T>}
        </Press>
      </View>
      {failed ? (
        <View style={{ alignItems: 'center', padding: 40, gap: 14 }}>
          <Icon name="cloud-offline-outline" size={38} /><T size={15}>{t('highlightsFailed')}</T>
          <Press onPress={load} style={{ height: 42, paddingHorizontal: 22, borderRadius: 21, justifyContent: 'center', backgroundColor: colors.solid }}><T weight="bold" size={14} style={{ color: colors.solidText }}>{t('tryAgain')}</T></Press>
        </View>
      ) : !list ? <ActivityIndicator style={{ marginTop: 40 }} /> : (
        <FlatList showsVerticalScrollIndicator={false} data={list} numColumns={3} keyExtractor={(s) => String(s.id)} ListHeaderComponent={head} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          columnWrapperStyle={{ gap: 2, flexDirection: dir }} contentContainerStyle={{ gap: 2, paddingBottom: insets.bottom + 30 }} extraData={[chosen, covering, cover]}
          ListEmptyComponent={<View style={{ alignItems: 'center', padding: 30, gap: 8 }}><T weight="bold" size={16}>{t('archiveEmpty')}</T><T muted size={14} style={{ textAlign: 'center' }}>{t('archiveEmptyHint')}</T></View>}
          ListFooterComponent={id ? <Press onPress={remove} disabled={busy} style={{ alignItems: 'center', paddingVertical: 24 }}><T weight="bold" size={15} style={{ color: colors.red }}>{t('deleteHighlight')}</T></Press> : null}
          renderItem={({ item }) => {
            const at = chosen.indexOf(item.id);
            const d = new Date(item.at);
            return (
              <Press onPress={() => tap(item)} scaleTo={0.97} accessibilityState={{ selected: at >= 0 }} accessibilityLabel={d.toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-US')} style={{ width: cell, height: cell * 1.6, backgroundColor: colors.raised }}>
                {still(item) ? <Image source={{ uri: still(item) }} style={{ width: '100%', height: '100%', opacity: at >= 0 || covering ? 1 : 0.75 }} contentFit="cover" cachePolicy="memory-disk" /> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Icon name="play" size={24} /></View>}
                <View style={{ position: 'absolute', top: 6, left: 6, paddingHorizontal: 7, height: 22, borderRadius: 6, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)' }}><T weight="bold" size={11} style={{ color: '#fff' }}>{d.toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-US', { day: 'numeric', month: 'short' })}</T></View>
                <View style={{ position: 'absolute', bottom: 7, right: 7, width: 25, height: 25, borderRadius: 13, borderWidth: 1.5, borderColor: '#fff', backgroundColor: at >= 0 ? '#fff' : 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' }}>{at >= 0 ? <T weight="bold" size={12} style={{ color: '#000' }}>{at + 1}</T> : null}</View>
                {item.onlySent ? <View style={{ position: 'absolute', left: 6, bottom: 8, right: 38, borderRadius: 6, padding: 4, backgroundColor: 'rgba(0,0,0,0.65)' }}><T size={10} style={{ color: '#fff' }}>{t('onlyYouSee')}</T></View> : null}
                {front?.id === item.id ? <View style={{ position: 'absolute', top: 6, right: 6, height: 22, paddingHorizontal: 7, borderRadius: 6, justifyContent: 'center', backgroundColor: '#fff' }}><T weight="bold" size={11} style={{ color: '#000' }}>{t('coverWord')}</T></View> : null}
              </Press>
            );
          }} />
      )}
    </View>
  );
}
