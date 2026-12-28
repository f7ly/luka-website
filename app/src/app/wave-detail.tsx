// A wave's own page, like TikTok's post view (opened from its description): the author with Message
// at the top, the photos (swipe) or the video, the whole description with its #tags, the sound, and
// at the bottom "Add comment…" with like, comments, save, share and save-to-phone. The wave plays as
// in the feed: its trdd, its text and stickers, its filter, trim and speed. A tap pauses it.
import { goBack } from '../lib/goBack';
import { TuneLayers } from '../components/TuneTool';
import { pictureArea } from '../lib/tune';
import { takenOut } from '../lib/waveClips';
import { Translated } from '../components/Translated';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, Share, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RichText } from '../components/RichText';
import { WaveComments } from '../components/WaveComments';
import { useHushed } from '../lib/voiceQuiet';
import { StampedPhotos } from '../components/StampedPhotos';
import { WaveMore } from '../components/WaveMore';
import { postedAt, WavePhoto, WaveVideo } from '../components/WaveFeed';
import { FilterTint } from '../components/WaveLook';
import { WaveOverlays } from '../components/WaveOverlays';
import { Avatar, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { toast, ToastHost } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { API_BASE } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { originalTrack } from '../lib/originals';
import { LIKED } from '../lib/theme';
import { downloadWave, oneWave, patchWave, reportShare, short, stashedWave, subscribeWaves, setMark, wavesVersion, withChanges, type Wave } from '../lib/waves';

export default function WaveDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors, rtl, lang } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [base, setBase] = useState<Wave | null>(() => stashedWave(Number(id)));
  useSyncExternalStore(subscribeWaves, wavesVersion, wavesVersion);
  const wave = base ? withChanges(base) : null;
  const [comments, setComments] = useState<Wave | null>(null);
  const [more, setMore] = useState<Wave | null>(null);
  // Tap to pause (tap again to carry on); it stops while another screen is on top.
  const waits = !useSettings().flags.wavesAutoplay; const [held, setHeld] = useState(waits);
  const hushed = useHushed();
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const [saving, setSaving] = useState(false);
  useEffect(() => { oneWave(Number(id), account.token).then((r) => setBase(r.wave)).catch((e: any) => { if (!stashedWave(Number(id))) { toast(e?.message || t('somethingWrong')); goBack(); } }); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!wave) return <View style={{ flex: 1, backgroundColor: colors.page, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.muted} /></View>;
  const photos = wave.kind === 'photo' ? (wave.photos?.length ? wave.photos : [wave.video]) : [];
  const ratio = wave.width && wave.height ? wave.height / wave.width : 4 / 3;
  const mediaH = Math.min(height * 0.62, width * ratio);
  const track = wave.trackId ? catalog.byId(wave.trackId) : wave.original?.played ? originalTrack(wave.original) : undefined;
  const need = (fn: () => void) => () => { if (!account.token) { router.push('/account'); return; } fn(); };
  const mark = (what: 'like' | 'save', on: boolean) => { setMark(wave, what, on, account.token).catch((e) => toast(e?.message || t('somethingWrong'))); };
  const like = need(() => mark('like', !wave.liked));
  const save = need(() => mark('save', !wave.saved));
  const share = () => setMore(wave);
  // Save to the phone's photos (when the author allows downloads).
  const keep = async (files?: string[]) => { try { if (await downloadWave(wave, files)) Alert.alert(t('savedToPhotos')); } catch { Alert.alert(t('somethingWrong')); } setSaving(false); };
  // (Someone else's photos have their name on them, as from the wave's own menu.)
  const download = () => { if (saving) return; setSaving(true); if (wave.kind !== 'photo' || wave.mine || Platform.OS === 'web') keep(); };
  const action = (icon: any, count: string, onPress: () => void, color?: string) => (
    <Press onPress={onPress} hitSlop={6} scaleTo={0.85} style={{ alignItems: 'center', minWidth: 38 }}>
      <Icon name={icon} size={24} color={color || colors.text} />
      <T weight="bold" size={11}>{count}</T>
    </Press>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 4, paddingHorizontal: 12, paddingBottom: 8, flexDirection: dir, alignItems: 'center', gap: 10 }}>
        <Press onPress={() => goBack()} hitSlop={10}><Icon name="chevron-back" size={28} flip /></Press>
        <Press onPress={() => router.push({ pathname: '/wave-profile', params: wave.author.artistId ? { kind: 'artist', id: String(wave.author.artistId) } : { kind: 'person', id: String(wave.author.id) } })} style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 8 }}>
          <Avatar name={wave.author.name} uri={wave.author.avatar || undefined} size={32} />
          <T weight="bold" size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{wave.author.name}</T>
          {wave.author.verified ? <VerifiedBadge of={wave.author} tone={wave.author.verified} size={14} owner={wave.author.owner} /> : null}
        </Press>
        {!wave.mine ? (
          <Press onPress={need(() => router.push({ pathname: '/chat', params: { id: String(wave.author.id) } }))} style={{ paddingHorizontal: 16, height: 34, borderRadius: 17, backgroundColor: colors.surface, justifyContent: 'center' }}>
            <T weight="bold" size={14}>{t('message')}</T>
          </Press>
        ) : null}
        <Press onPress={() => router.push('/wave-search')} hitSlop={8}><Icon name="search" size={24} /></Press>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 90 }}>
        <View style={{ width, height: mediaH, backgroundColor: '#000', overflow: 'hidden' }}>
          {wave.kind === 'photo' ? (
            <WavePhoto wave={wave} track={track} active={focused} paused={held || hushed} fit="contain" barBottom={2} width={width} height={mediaH} counterTop={10} onTap={() => setHeld((h) => !h)} />
          ) : (
            <WaveVideo wave={wave} track={track} active={focused} paused={held || hushed} fit="contain" barBottom={12} />
          )}
          {wave.kind !== 'photo' ? <TuneLayers tune={wave.edits?.tune} area={pictureArea(width, mediaH, wave, false)} /> : null}
          <FilterTint filter={wave.edits?.filter} />
          <WaveOverlays overlays={wave.overlays} width={width} height={mediaH} />
          {wave.kind !== 'photo' || photos.length < 2 ? <Pressable onPress={() => setHeld((h) => !h)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 14 }} /> : null}
          {held ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}><Icon name="play" size={64} color="rgba(255,255,255,0.8)" /></View> : null}
        </View>
        <View style={{ padding: 16, gap: 10 }}>
          {wave.title ? <T weight="bold" size={18}>{wave.title}</T> : null}
          {wave.caption ? <RichText text={wave.caption} size={15} /> : null}
          {wave.caption ? <Translated text={wave.caption} size={15} /> : null}
          <View style={{ flexDirection: dir, flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            {wave.kind === 'photo' ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 24, borderRadius: 4, backgroundColor: colors.surface }}>
                <Icon name="images" size={12} /><T weight="bold" size={12}>{t('photoMode')}</T>
              </View>
            ) : null}
            <T muted size={13}>{postedAt(wave.at, lang)}</T>
            {wave.location ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}><Icon name="location" size={13} color={colors.muted} /><T muted size={13}>{wave.location}</T></View> : null}
          </View>
          {wave.ai ? <T muted size={12}>{t('aiGeneratedLabel')}</T> : null}
          {track ? (
            <Press onPress={() => router.push({ pathname: '/sound', params: { id: String(track.id) } })} style={{ alignSelf: rtl ? 'flex-end' : 'flex-start', flexDirection: dir, alignItems: 'center', gap: 8, paddingHorizontal: 10, height: 34, borderRadius: 6, backgroundColor: colors.surface }}>
              <View style={{ width: 22, height: 22, borderRadius: 5, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}><Icon name="musical-note" size={13} color={colors.brandText} /></View>
              <T weight="medium" size={14} numberOfLines={1} style={{ maxWidth: width - 120 }}>{track.id < 0 ? t('originalSoundBy', { name: track.title }) : `${track.title} - ${catalog.artistOf(track).name}`}</T>
            </Press>
          ) : null}
        </View>
      </ScrollView>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 6, paddingTop: 8, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center', gap: 8, backgroundColor: colors.surface }}>
        <Press onPress={() => (wave.allowComments ? setComments(wave) : undefined)} style={{ flex: 1, height: 40, borderRadius: 20, backgroundColor: colors.bg, justifyContent: 'center', paddingHorizontal: 14 }}>
          <T muted size={14} numberOfLines={1}>{wave.allowComments ? t('addComment') : t('commentsOff')}</T>
        </Press>
        {action(wave.liked ? 'heart' : 'heart-outline', wave.likesHidden ? '' : short(wave.likes), like, wave.liked ? LIKED : undefined)}
        {wave.allowComments ? action('chatbubble-ellipses-outline', short(wave.comments), () => setComments(wave)) : null}
        {action(wave.saved ? 'bookmark' : 'bookmark-outline', short(wave.saves), save, wave.saved ? '#facd00' : undefined)}
        {action('arrow-redo-outline', short(wave.shares), share)}
        {wave.mine || (wave.allowDownload !== false && !takenOut(wave.edits)) ? action(saving ? 'hourglass-outline' : 'download-outline', '', download) : null}
      </View>
      <WaveComments wave={comments} onClose={() => setComments(null)} />
      {saving && wave.kind === 'photo' && !wave.mine && Platform.OS !== 'web' ? <StampedPhotos wave={wave} onDone={(f) => keep(f.length ? f : undefined)} /> : null}
      <WaveMore wave={more} onClose={() => setMore(null)} onRemoved={() => goBack()} />
    </View>
  );
}
