// Pick the trdd a wave plays, like TikTok's sounds: Hot (most used in Waves lately), For You (your
// likes first), Saved, Recent (what you used), and search. A tap picks the sound and plays it.
// Only LuKa trdds can be picked, so every sound is one the artist agreed to.
import { useQuietAway } from '../lib/awake';
import { says } from '../lib/searchIndex';
import { useAudioPlayer } from 'expo-audio';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { saveSound, short, soundsList, type Sounds } from '../lib/waves';
import { Cover, Icon, Press, T } from './ui';

type Tab = 'hot' | 'foryou' | 'saved' | 'recent';
export type SoundTab = Tab;

/** The lists of sounds, read once the sheet is open. */
export function useSounds(open: boolean) {
  const account = useAccount(); const catalog = useCatalog();
  const [tab, setTab] = useState<Tab>('foryou');
  const [q, setQ] = useState('');
  const [data, setData] = useState<Sounds | null>(peek<Sounds>('/api/app/w/sounds', account.token) || null);
  const [saved, setSaved] = useState<number[]>(data?.saved || []);
  useEffect(() => {
    if (!open) return;
    soundsList(account.token).then((r) => { setData(r); setSaved(r.saved); }).catch(() => setData((d) => d || { hot: [], saved: [], recent: [], counts: {} }));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const usable = useMemo(() => catalog.tracks.filter((x) => x.audioUrl && x.kind !== 'video'), [catalog.tracks]);
  const byIds = (ids: number[]) => ids.map((id) => catalog.byId(id)).filter((x): x is Track => Boolean(x && x.audioUrl));
  const rows: Track[] = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (needle) return usable.filter((x) => says(x.title + ' ' + catalog.artistOf(x).name, needle)).slice(0, 80);
    if (tab === 'hot') return data?.hot.length ? byIds(data.hot) : usable.slice(0, 40);
    if (tab === 'saved') return byIds(saved);
    if (tab === 'recent') return byIds(data?.recent || []);
    const liked = byIds(account.likes || []);
    const seen = new Set(liked.map((x) => x.id));
    return [...liked, ...usable.filter((x) => !seen.has(x.id))].slice(0, 80);
  }, [q, tab, data, saved, usable, account.likes]); // eslint-disable-line react-hooks/exhaustive-deps
  // How long they are, a list at a time.
  const [lengths, setLengths] = useState<Record<string, number>>({}); const list = open ? rows.slice(0, 80).map((x) => x.id).join() : '';
  useEffect(() => {
    if (!list) return; let on = true;
    const id = setTimeout(() => { api<{ lengths: Record<string, number> }>('/api/app/w/lengths?ids=' + list, { token: account.token }).then((r) => { if (on) setLengths((v) => ({ ...v, ...r.lengths })); }).catch(() => {}); }, 300);
    return () => { on = false; clearTimeout(id); };
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleSave = (x: Track) => {
    if (!account.token) return;
    const on = !saved.includes(x.id);
    setSaved((s) => (on ? [x.id, ...s] : s.filter((y) => y !== x.id)));
    saveSound(x.id, on, account.token);
  };
  return { tab, setTab, q, setQ, rows, saved, toggleSave, counts: data?.counts || {}, lengths, waiting: !data && tab === 'hot' };
}

/** Like TikTok: a tap picks the sound at once and it plays (no trimming step); the sheet stays open to
 *  try others. `selected` is the sound in use; `quiet` when the screen behind already plays it. */
export function SoundPicker({ open, onClose, onPick, selected, quiet, playing = true, onToggle, inlineTop, topValue }: { /** The sheet's top, shared with the screen behind (so it moves with it). */ topValue?: SharedValue<number>; /** Shown in the screen from this height down (no dark cover), like Instagram's story music. */ inlineTop?: number; open: boolean; onClose: () => void; onPick: (track: Track) => void; selected?: number | null; quiet?: boolean; /** When the screen behind plays the sound: is it playing, and pause/play it. */ playing?: boolean; onToggle?: () => void }) {
  const { t, colors, font, rtl } = useSettings();
  const catalog = useCatalog();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const { tab, setTab, q, setQ, rows, saved, toggleSave, counts, waiting } = useSounds(open);
  const [hearing, setHearing] = useState<number | null>(null);
  const preview = useAudioPlayer(null);
  useQuietAway(preview);
  useEffect(() => {
    if (!open) { try { preview.pause(); } catch { /* gone */ } setHearing(null); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const hear = (x: Track) => {
    // Tapping the sound already chosen pauses it (tap again to play), like TikTok.
    if (quiet && x.id === selected && onToggle) { onToggle(); return; }
    onPick(x);
    if (quiet) return;
    try {
      if (hearing === x.id) { preview.pause(); setHearing(null); return; }
      preview.replace({ uri: x.audioUrl });
      preview.play();
      setHearing(x.id);
    } catch { /* gone */ }
  };
  const tabs: [Tab, string][] = [['hot', t('soundsHot')], ['foryou', t('forYou')], ['saved', t('soundsSaved')], ['recent', t('soundsRecent')]];
  // Inline (story music): its top follows the finger; let go and it settles full, back, or closes.
  const fullTop = insets.top + 6;
  const { height: H } = useWindowDimensions();
  const ownTop = useSharedValue(H);
  const top = topValue || ownTop;
  const from = useSharedValue(0);
  const [shown, setShown] = useState(open);
  // The list fills in once the sheet has slid up, so the slide stays smooth.
  const [settled, setSettled] = useState(inlineTop === undefined);
  useEffect(() => { if (inlineTop === undefined) return; if (!open) { setSettled(false); return; } const id = setTimeout(() => setSettled(true), 320); return () => clearTimeout(id); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const glide = { duration: 300, easing: Easing.out(Easing.cubic) };
  useEffect(() => {
    if (inlineTop === undefined) return;
    if (open) { setShown(true); top.value = withTiming(inlineTop, glide); }
    else top.value = withTiming(H, { duration: 240, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(setShown)(false); });
  }, [open, inlineTop]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => onClose();
  const drag = Gesture.Pan()
    .onStart(() => { from.value = top.value; })
    .onUpdate((e) => { const next = from.value + e.translationY; top.value = next < fullTop ? fullTop - Math.sqrt(fullTop - next) * 2 : next; })
    .onEnd((e) => {
      const half = inlineTop ?? 0;
      const ease = { duration: 260, easing: Easing.out(Easing.cubic) };
      if (e.velocityY > 900 || top.value > half + 110) { runOnJS(close)(); return; }
      const goFull = e.velocityY < -600 || top.value < half - (half - fullTop) * 0.35;
      top.value = withTiming(goFull ? fullTop : half, ease);
    });
  const place = useAnimatedStyle(() => ({ top: top.value }));
  const content = (
    <>
        {inlineTop !== undefined ? (
          // The handle and search row move the sheet, like Instagram: up to the full screen, down to close.
          <GestureDetector gesture={drag}>
            <View collapsable={false} style={{ alignItems: 'center', paddingTop: 10, paddingBottom: 12, alignSelf: 'stretch' }}><View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: colors.faint }} /></View>
          </GestureDetector>
        ) : <View style={{ alignItems: 'center', paddingTop: 8 }}><View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: colors.faint }} /></View>}
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 10, padding: 14 }}>
          <View style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 12, borderRadius: 20, backgroundColor: colors.raised }}>
            <Icon name="search" size={17} color={colors.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder={t('searchSounds')} placeholderTextColor={colors.faint}
              style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 15, writingDirection: 'auto', outlineStyle: 'none' } as any} />
          </View>
          <Press onPress={onClose} hitSlop={8}><T weight="bold" size={15}>{t('cancel')}</T></Press>
        </View>
        {!q.trim() ? (
          <View style={{ flexDirection: dir, gap: 22, paddingHorizontal: 16, borderBottomWidth: 0.5, borderBottomColor: colors.line }}>
            {tabs.map(([k, label]) => (
              <Press key={k} onPress={() => setTab(k)} style={{ paddingVertical: 10, borderBottomWidth: 2.5, borderBottomColor: tab === k ? colors.text : 'transparent' }}>
                <T weight="bold" size={15} muted={tab !== k}>{label}{k === 'saved' && saved.length ? ' ' + saved.length : ''}</T>
              </Press>
            ))}
          </View>
        ) : null}
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
          {waiting ? <ActivityIndicator color={colors.muted} style={{ marginTop: 24 }} /> : !rows.length ? (
            <T muted style={{ textAlign: 'center', marginTop: 30, paddingHorizontal: 30 }}>{tab === 'saved' ? t('noSavedSounds') : t('nothingYet')}</T>
          ) : rows.slice(0, settled ? undefined : 7).map((x) => {
            const on = hearing === x.id || selected === x.id;
            const sounding = quiet ? selected === x.id && playing : hearing === x.id;
            const count = Number(counts[String(x.id)] || 0);
            return (
              <Press key={x.id} onPress={() => hear(x)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: on ? colors.raised : 'transparent' }}>
                <View>
                  <Cover uri={x.cover} size={54} radius={8} />
                  <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={sounding ? 'pause' : 'play'} size={20} color="#fff" />
                  </View>
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <T weight="bold" size={15} numberOfLines={1} style={on ? { color: colors.brandInk } : undefined}>{x.title}</T>
                  <T muted size={12} numberOfLines={1}>{catalog.artistOf(x).name}{count ? ' · ' + short(count) + ' ' + t('wavesWord') : ''}</T>
                </View>
                <Press onPress={() => toggleSave(x)} hitSlop={8}><Icon name={saved.includes(x.id) ? 'bookmark' : 'bookmark-outline'} size={22} color={saved.includes(x.id) ? '#facd00' : colors.text} /></Press>
                {on ? <Icon name="checkmark-circle" size={24} color={colors.brandInk} /> : null}
              </Press>
            );
          })}
        </ScrollView>
    </>
  );
  if (inlineTop !== undefined) {
    return shown ? (
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' }, place]}>{content}</Animated.View>
    ) : null;
  }
  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={{ flex: 1 }} onPress={onClose} />
      <View style={{ height: '64%', backgroundColor: colors.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' }}>{content}</View>
    </Modal>
  );
}
