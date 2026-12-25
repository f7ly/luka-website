// The sheets of the editor: the sound with how loud things are, the settings of the post, and the stickers. They come up
// over the picture, which goes on playing above them, and follow the finger down to close.
import { Image } from 'expo-image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Switch, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EMOJI_GROUPS } from '../lib/emojis';
import { useCatalog, type Track } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import Storage, { readNow } from '../lib/storage';
import { clock, short } from '../lib/waves';
import { KeyboardSpace } from './KeyboardSpace';
import { useSounds, type SoundTab } from './SoundPicker';
import { sansFor } from './WaveOverlays';
import { Cover, Icon, Press, T } from './ui';

const ICONS = { stars: require('../../assets/edit/stars.png'), draw: require('../../assets/edit/draw.png'), ring: require('../../assets/edit/ring.png'), round: require('../../assets/edit/round.png'), flip: require('../../assets/edit/flip.png'), flash: require('../../assets/edit/flash.png'), flashoff: require('../../assets/edit/flashoff.png'), timer: require('../../assets/edit/timer.png'), layout: require('../../assets/edit/layout.png'), speed: require('../../assets/edit/speed.png'), prompter: require('../../assets/edit/prompter.png'), settings: require('../../assets/edit/settings.png'), share: require('../../assets/edit/share.png'), cut: require('../../assets/edit/cut.png'), sticker: require('../../assets/edit/sticker.png'), filters: require('../../assets/edit/filters.png'), captions: require('../../assets/edit/captions.png') };
export type EditIconName = keyof typeof ICONS;
export function EditIcon({ name, size = 28, color = '#fff' }: { name: EditIconName; size?: number; color?: string }) {
  return <View style={SHADE}><Image source={ICONS[name]} tintColor={color} style={{ width: size, height: size }} /></View>;
}
/** White on a white picture is still seen. */
export const SHADE = Platform.OS === 'ios' ? { shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 2.5, shadowOffset: { width: 0, height: 0.5 } } : Platform.OS === 'web' ? ({ filter: 'drop-shadow(0 0.5px 2.5px rgba(0,0,0,0.45))' } as any) : {};
/** Words in the editor's own letters. */
export function W({ children, size = 15, color = '#fff', style, lines = 1 }: { children: string; size?: number; color?: string; style?: any; lines?: number }) {
  return <T size={size} numberOfLines={lines} style={[{ color, ...sansFor(children) }, style]}>{children}</T>;
}

const BACK = '#1f1f1f'; const CARD = '#2a2a2a'; const DIM = '#8e8e92';
const UP = { duration: 280, easing: Easing.out(Easing.cubic) };

/** A sheet inside the page. `tall`: how much of the screen it takes; `grows`: a pull up opens it to the top. */
export function EditorSheet({ open, onClose, tall, grows, shade, head, children }: { open: boolean; onClose: () => void; tall: number; grows?: boolean; /** Darkens what's behind it. */ shade?: boolean; head?: ReactNode; children: ReactNode }) {
  const { height: H } = useWindowDimensions(); const insets = useSafeAreaInsets();
  const rest = Math.max(insets.top + 6, H - tall); const full = insets.top + 6;
  const top = useSharedValue(H); const from = useSharedValue(0); const dark = useSharedValue(0);
  const [there, setThere] = useState(open);
  useEffect(() => {
    if (open) { setThere(true); top.value = withTiming(rest, UP); dark.value = withTiming(1, UP); }
    else { dark.value = withTiming(0, { duration: 200 }); top.value = withTiming(H, { duration: 220, easing: Easing.in(Easing.quad) }, (ok) => { if (ok) runOnJS(setThere)(false); }); }
  }, [open, rest]); // eslint-disable-line react-hooks/exhaustive-deps
  const drag = Gesture.Pan().activeOffsetY([-5, 5])
    .onStart((e) => { from.value = top.value - e.translationY; })
    .onUpdate((e) => { const to = from.value + e.translationY; const least = grows ? full : rest; top.value = to < least ? least - Math.sqrt(least - to) * 2 : to; })
    .onEnd((e) => {
      if (e.velocityY > 900 || top.value > rest + tall * 0.28) { runOnJS(onClose)(); return; }
      top.value = withTiming(grows && (e.velocityY < -600 || top.value < rest - (rest - full) * 0.35) ? full : rest, UP);
    });
  const place = useAnimatedStyle(() => ({ top: top.value })); const shadow = useAnimatedStyle(() => ({ opacity: dark.value }));
  if (!there) return null;
  return (
    <View pointerEvents={open ? 'box-none' : 'none'} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Pressable onPress={onClose} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>{shade ? <Animated.View style={[{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' }, shadow]} /> : null}</Pressable>
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: tall, backgroundColor: BACK, borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' }, place]}>
        <GestureDetector gesture={drag}><View collapsable={false}>{head}</View></GestureDetector>
        {children}
      </Animated.View>
    </View>
  );
}
const Handle = () => <View style={{ alignSelf: 'center', width: 43, height: 4, borderRadius: 2, backgroundColor: '#4a4a4c', marginTop: 6 }} />;

/** The sound that plays, dancing by its name. */
function Playing({ color, on }: { color: string; on: boolean }) {
  return <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 1.8, height: 12 }}>{[0, 1, 2].map((i) => <Dance key={i} i={i} color={color} on={on} />)}</View>;
}
function Dance({ i, color, on }: { i: number; color: string; on: boolean }) {
  const h = useSharedValue(6);
  useEffect(() => { h.value = on ? withDelay(i * 130, withRepeat(withSequence(withTiming(12, { duration: 320 }), withTiming(4, { duration: 320 })), -1, true)) : withTiming(6, { duration: 160 }); }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => ({ height: h.value }));
  return <Animated.View style={[{ width: 2.4, borderRadius: 1.2, backgroundColor: color }, look]} />;
}

/** How loud, as a thick bar with a handle: the finger anywhere on it moves it. */
function LoudBar({ icon, label, value, onChange, off }: { icon: any; label: string; value: number; onChange: (v: number) => void; off?: boolean }) {
  const { colors, rtl } = useSettings(); const [wide, setWide] = useState(0); const KNOB = 16;
  const v = useSharedValue(value); const held = useSharedValue(0); const base = useSharedValue(0);
  useEffect(() => { if (!held.value) v.value = value; }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const tell = useRef(onChange); tell.current = onChange; const say = (n: number) => tell.current(n);
  const room = Math.max(1, wide - KNOB);
  const pan = Gesture.Pan().enabled(!off).minDistance(0)
    .onBegin((e) => { held.value = withTiming(1, { duration: 120 }); const at = Math.max(0, Math.min(1, (e.x - KNOB / 2) / room)); if (Math.abs(at - v.value) * room > KNOB) { v.value = withTiming(at, { duration: 120 }); base.value = at; } else base.value = v.value; runOnJS(say)(base.value); })
    .onUpdate((e) => { v.value = Math.max(0, Math.min(1, base.value + e.translationX / room)); runOnJS(say)(v.value); })
    .onFinalize(() => { held.value = withTiming(0, { duration: 160 }); });
  const fill = useAnimatedStyle(() => ({ width: v.value <= 0.001 ? 0 : v.value * room + KNOB / 2 }), [room]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: v.value * room }, { scaleY: 1 + held.value * 0.18 }] as any }), [room]);
  return (
    <View style={{ gap: 12, opacity: off ? 0.35 : 1 }}>
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 6 }}><Icon name={icon} size={18} color="#fff" /><W size={15.5}>{label}</W></View>
      <GestureDetector gesture={pan}>
        <View collapsable={false} accessibilityLabel={label} onLayout={(e) => setWide(e.nativeEvent.layout.width)} style={{ height: 45, borderRadius: 7, backgroundColor: '#333335', justifyContent: 'center' }}>
          <Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, borderTopLeftRadius: 7, borderBottomLeftRadius: 7, backgroundColor: colors.brand }, fill]} />
          <Animated.View style={[{ position: 'absolute', left: 0, width: KNOB, height: 45, borderRadius: 7, backgroundColor: '#fff' }, knob]} />
        </View>
      </GestureDetector>
    </View>
  );
}

/** Crossed out: that sound is off. */
function Crossed({ icon, off }: { icon: any; off: boolean }) {
  return <View><Icon name={icon} size={23} color="#fff" />{off ? <><View style={{ position: 'absolute', left: 9, top: -1, width: 3.6, height: 26, backgroundColor: BACK, transform: [{ rotate: '-45deg' }] }} /><View style={{ position: 'absolute', left: 10.5, top: -1, width: 2, height: 26, borderRadius: 1, backgroundColor: '#fff', transform: [{ rotate: '-45deg' }] }} /></> : null}</View>;
}

export function SoundSheet({ open, onClose, track, onTrack, playing, video, videoVol, soundVol, onVideoVol, onSoundVol, onCut }: {
  open: boolean; onClose: () => void; track: Track | null; onTrack: (x: Track | null) => void; playing: boolean; /** A video, with a sound of its own. */ video: boolean;
  videoVol: number; soundVol: number; onVideoVol: (v: number) => void; onSoundVol: (v: number) => void; /** Choose which part of the sound plays. */ onCut: () => void;
}) {
  const { t, colors, rtl } = useSettings(); const { height: H } = useWindowDimensions(); const insets = useSafeAreaInsets(); const catalog = useCatalog();
  const { tab, setTab, q, setQ, rows, saved, toggleSave, counts, lengths, waiting } = useSounds(open);
  const [loud, setLoud] = useState(false); const [seeking, setSeeking] = useState(false); const [settled, setSettled] = useState(false);
  useEffect(() => { if (!open) { setSettled(false); const id = setTimeout(() => { setLoud(false); setSeeking(false); setQ(''); }, 260); return () => clearTimeout(id); } const id = setTimeout(() => setSettled(true), 320); return () => clearTimeout(id); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // What they were before being turned off, to come back to.
  const last = useRef<Track | null>(track); if (track) last.current = track; const heard = useRef(1); if (videoVol > 0.01) heard.current = videoVol;
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const tabs: [SoundTab, string][] = [['hot', t('soundsHot')], ['foryou', t('forYou')], ['saved', t('soundsFavorites')], ['recent', t('soundsRecent')]];
  const foot = (label: string, node: ReactNode, onPress: () => void, off = false) => <Press key={label} onPress={onPress} disabled={off} accessibilityLabel={label} style={{ flex: 1, alignItems: 'center', gap: 6, opacity: off ? 0.35 : 1 }}>{node}<W size={12}>{label}</W></Press>;
  return (
    <>
      <EditorSheet open={open && !loud} onClose={onClose} tall={H / 2} grows head={<>
        <Handle />
        {seeking ? (
          <View style={{ height: 54, marginTop: 4, flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16 }}>
            <View style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 8, height: 38, paddingHorizontal: 11, borderRadius: 8, backgroundColor: '#3a3a3c' }}>
              <Icon name="search" size={17} color={DIM} />
              <TextInput autoFocus value={q} onChangeText={setQ} placeholder={t('searchSounds')} placeholderTextColor={DIM} style={{ flex: 1, color: '#fff', ...sansFor(q || t('searchSounds')), fontSize: 15, writingDirection: 'auto', textAlign: rtl ? 'right' : 'left', outlineStyle: 'none' } as any} />
            </View>
            <Press onPress={() => { setSeeking(false); setQ(''); }} hitSlop={10}><W>{t('cancel')}</W></Press>
          </View>
        ) : (
          <View style={{ height: 58, flexDirection: dir, alignItems: 'center', paddingHorizontal: 16, gap: 24, borderBottomWidth: 0.5, borderBottomColor: '#2e2e30' }}>
            {tabs.map(([k, label]) => <Press key={k} onPress={() => setTab(k)} hitSlop={8} style={{ height: 58, justifyContent: 'center' }}><W size={15.5} color={tab === k ? '#fff' : DIM}>{label}</W>{tab === k ? <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, backgroundColor: '#fff' }} /> : null}</Press>)}
            <View style={{ flex: 1 }} />
            <Press onPress={() => setSeeking(true)} hitSlop={12} accessibilityLabel={t('searchSounds')}><Icon name="search" size={22} color="#fff" /></Press>
          </View>
        )}
      </>}>
        <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 6, paddingBottom: 12 }}>
          {waiting ? <ActivityIndicator color={DIM} style={{ marginTop: 24 }} /> : !rows.length ? <W color={DIM} lines={3} style={{ textAlign: 'center', marginTop: 34, paddingHorizontal: 30 }}>{t(tab === 'saved' && !q ? 'noSavedSounds' : 'nothingYet')}</W>
            : rows.slice(0, settled ? undefined : 7).map((x) => {
              const on = track?.id === x.id; const n = Number(counts[String(x.id)] || 0); const long = Number(lengths[String(x.id)]) || 0;
              return (
                <Press key={x.id} onPress={() => onTrack(on ? null : x)} style={{ height: 59, flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, backgroundColor: on ? '#2d2d2f' : 'transparent' }}>
                  <View style={{ padding: on ? 0 : 1.5, borderRadius: 9, borderWidth: on ? 1.5 : 0, borderColor: colors.brandOver }}><Cover uri={x.cover} size={44} radius={7.5} /></View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>{on ? <Playing color={colors.brandOver} on={playing} /> : null}<W size={15} color={on ? colors.brandOver : '#fff'} style={{ flexShrink: 1 }}>{x.title}</W></View>
                    <W size={12.5} color={DIM} style={{ textAlign: rtl ? 'right' : 'left' }}>{[catalog.artistOf(x).name, n ? t('soundPosts', { n: short(n) }) : '', long ? clock(long) : ''].filter(Boolean).join(' · ')}</W>
                  </View>
                  {on ? <>
                    <Press onPress={onCut} hitSlop={8} accessibilityLabel={t('soundPart')} style={{ width: 30, alignItems: 'center' }}><Icon name="cut-outline" size={23} color="#fff" /></Press>
                    <Press onPress={() => toggleSave(x)} hitSlop={8} accessibilityLabel={t('soundsFavorites')} style={{ width: 28, alignItems: 'center' }}><Icon name={saved.includes(x.id) ? 'bookmark' : 'bookmark-outline'} size={22} color="#fff" /></Press>
                  </> : null}
                </Press>
              );
            })}
        </ScrollView>
        <View style={{ flexDirection: 'row', paddingTop: 10, paddingBottom: Math.max(insets.bottom, 12) + 2, backgroundColor: BACK }}>
          {video ? foot(t('originalVolume'), <Crossed icon="mic-outline" off={videoVol <= 0.01} />, () => onVideoVol(videoVol <= 0.01 ? heard.current : 0)) : null}
          {foot(t('soundVolume'), <Crossed icon="musical-notes-outline" off={!track} />, () => onTrack(track ? null : last.current || rows[0] || null))}
          {foot(t('volumeLevel'), <Icon name="volume-medium-outline" size={24} color="#fff" />, () => setLoud(true))}
        </View>
      </EditorSheet>
      <EditorSheet open={open && loud} onClose={() => setLoud(false)} tall={270 + insets.bottom} head={<View style={{ height: 50, justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: 15 }}><Press onPress={() => setLoud(false)} hitSlop={12}><W size={15.5}>{t('done')}</W></Press></View>}>
        <View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 26 }}>
          <LoudBar icon="mic-outline" label={t('originalVolume')} value={video ? videoVol : 0} onChange={onVideoVol} off={!video} />
          <LoudBar icon="musical-notes-outline" label={t('soundVolume')} value={track ? soundVol : 0} onChange={onSoundVol} off={!track} />
        </View>
      </EditorSheet>
    </>
  );
}

type Vis = 'everyone' | 'followers' | 'friends' | 'me';
export function PostSettings({ open, onClose, visibility, onVisibility, toggles }: { open: boolean; onClose: () => void; visibility: Vis; onVisibility: (v: Vis) => void; toggles: { icon: any; label: string; hint?: string; on: boolean; set: (on: boolean) => void; more?: boolean }[] }) {
  const { t, colors, rtl } = useSettings(); const { height: H } = useWindowDimensions(); const insets = useSafeAreaInsets(); const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const who: [Vis, any, string, string][] = [['everyone', 'earth-outline', t('everyone'), ''], ['followers', 'people-outline', t('followersOnly'), t('visFollowersHint')], ['friends', 'star-outline', t('closeFriends'), t('visFriendsHint')], ['me', 'lock-closed-outline', t('onlyMe'), '']];
  const section = (title: string, rows: ReactNode) => <View style={{ gap: 10 }}><W color={DIM} style={[side, { marginHorizontal: 15 }]}>{title}</W><View style={{ borderRadius: 14, backgroundColor: CARD, paddingVertical: 5 }}>{rows}</View></View>;
  const line = (icon: any, label: string, hint: string | undefined, end: ReactNode, onPress?: () => void) => (
    <Pressable key={label} onPress={onPress} accessibilityLabel={label} style={{ minHeight: 54, paddingVertical: 9, flexDirection: dir, alignItems: 'center', gap: 11, paddingHorizontal: 15 }}>
      <Icon name={icon} size={19} color="#fff" /><View style={{ flex: 1, gap: 4 }}><W size={16} style={side}>{label}</W>{hint ? <W size={12.5} color={DIM} lines={3} style={[side, { lineHeight: 17 }]}>{hint}</W> : null}</View>{end}
    </Pressable>
  );
  const flip = (x: typeof toggles[number]) => line(x.icon, x.label, x.hint, <Switch value={x.on} onValueChange={x.set} trackColor={{ true: '#20b8c8', false: '#48484a' }} />, () => x.set(!x.on));
  return (
    <EditorSheet open={open} onClose={onClose} tall={H * 0.65} grows shade head={<View style={{ height: 52, justifyContent: 'center' }}>
      <W size={17.5} style={{ textAlign: 'center' }}>{t('settings')}</W>
      <Press onPress={onClose} hitSlop={10} accessibilityLabel={t('closeWord')} style={{ position: 'absolute', right: 12, width: 28, height: 28, borderRadius: 14, backgroundColor: '#353537', alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={17} color="#fff" /></Press>
    </View>}>
      <ScrollView style={{ flex: 1 }} indicatorStyle="white" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 30 }}>
        {section(t('whoCanWatch'), who.map(([k, icon, label, hint]) => line(icon, label, hint, <View style={{ width: 21, height: 21, borderRadius: 11, borderWidth: visibility === k ? 6.5 : 1.3, borderColor: visibility === k ? colors.brand : '#77777a', backgroundColor: visibility === k ? '#fff' : 'transparent' }} />, () => onVisibility(k))))}
        {section(t('videoPrivacy'), toggles.filter((x) => !x.more).map(flip))}
        {section(t('advancedSettings'), toggles.filter((x) => x.more).map(flip))}
      </ScrollView>
    </EditorSheet>
  );
}

const RECENT = 'luka.recentEmoji';
// The sticker shelves, by the picture on each at the foot.
const SHELVES: [string, string][] = [
  ['🔥', '👉 ✌️ 🔥 💯 😂 😍 😭 🥹 😎 🤯 🫡 👏 🙌 🤝 💪 👑 🚀 🎉 👀 💀 🥶 🤩 😤 🫶'], ['✨', '✨ ⭐ 🌟 💫 ⚡ 💥 🎆 🎇 🌈 ☀️ 🌙 ❄️ 🫧 🎊 🪩 💎'],
  ['❤️', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 🩷 🩵 💖 💗 💓 💘 💝 💕 💔 ❤️‍🔥 😘 🥰 💋 🌹 💐'], ['↗️', '👉 👈 👆 👇 ➡️ ⬅️ ⬆️ ⬇️ ↗️ ↘️ ↩️ 🔄 📍 ❗ ❓ ✅ ❌ ⭕ 🔔 📣'],
  ['🎵', '🎵 🎶 🎧 🎤 🎸 🎹 🥁 🎷 🎺 🎻 📻 💿 🎼 🔊 🎙️ 🪗'], ['🍕', '🍕 🍔 🍟 🌮 🍿 🍩 🍫 🍦 🧋 ☕ 🍉 🍓 🥑 🍰 🧃 🍣'], ['🌿', '🌿 🌸 🌺 🌻 🌴 🌵 🍀 🦋 🐱 🐶 🐎 🐫 🦁 🐼 🕊️ 🌊'], ['🚗', '🚗 🏎️ 🏍️ ✈️ 🚁 🛞 🏁 ⛽ 🏝️ 🏜️ 🏙️ 🌃 🇸🇦 🏆 ⚽ 🎮'],
];
export type StickerPill = { key: string; label: string; icon?: any; tint?: string; node?: ReactNode; onPress: () => void };
export function StickersSheet({ open, onClose, pills, onEmoji }: { open: boolean; onClose: () => void; pills: StickerPill[]; onEmoji: (e: string) => void }) {
  const { t, rtl } = useSettings(); const { height: H } = useWindowDimensions(); const insets = useSafeAreaInsets(); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [tab, setTab] = useState<'recent' | 'stickers' | 'emoji'>('stickers'); const [shelf, setShelf] = useState(0); const [q, setQ] = useState(''); const [shown, setShown] = useState(64);
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { if (open) { try { setRecent(JSON.parse(readNow(RECENT) || '[]')); } catch { /* none */ } } else { const id = setTimeout(() => { setQ(''); setTab('stickers'); }, 260); return () => clearTimeout(id); } }, [open]);
  useEffect(() => { setShown(64); const id = setTimeout(() => setShown(5000), 420); return () => clearTimeout(id); }, [tab, open]);
  const put = (e: string) => { const next = [e, ...recent.filter((x) => x !== e)].slice(0, 32); setRecent(next); Storage.setItem(RECENT, JSON.stringify(next)).catch(() => {}); onEmoji(e); };
  const term = q.trim().toLowerCase();
  const found = term ? EMOJI_GROUPS.flatMap((g) => g.emoji.filter((e, i) => e === term || g.names[i].includes(term) || g.namesAr[i].includes(term))).slice(0, 160) : [];
  const grid = (list: string[], across: number, size: number) => <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{list.map((e, i) => <Text key={e + i} onPress={() => put(e)} allowFontScaling={false} accessibilityRole="button" accessibilityLabel={e} style={{ width: `${100 / across}%`, fontSize: size, lineHeight: size * (across > 4 ? 1.45 : 1.75), textAlign: 'center' }}>{e}</Text>)}</View>;
  return (
    <EditorSheet open={open} onClose={onClose} tall={H * 0.9} head={<>
      <Handle />
      <View style={{ height: 35, marginTop: 10, marginHorizontal: 15, borderRadius: 7, backgroundColor: '#3c3c3e', flexDirection: dir, alignItems: 'center', gap: 8, paddingHorizontal: 10 }}>
        <Icon name="search" size={18} color="#fff" /><TextInput value={q} onChangeText={setQ} placeholder={t('searchStickers')} placeholderTextColor={DIM} autoCorrect={false} autoCapitalize="none" style={{ flex: 1, color: '#fff', fontSize: 15, ...sansFor(q || t('searchStickers')), textAlign: rtl ? 'right' : 'left', outlineStyle: 'none' } as any} />
      </View>
      {term ? <View style={{ height: 12 }} /> : <View style={{ height: 50, flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: '#3a3a3c' }}>
        {([['recent', <Icon key="r" name="star-outline" size={23} color="#fff" />], ['stickers', <EditIcon key="s" name="sticker" size={24} />], ['emoji', <Icon key="e" name="happy-outline" size={24} color="#fff" />]] as const).map(([k, node]) => (
          <Press key={k} onPress={() => setTab(k)} accessibilityLabel={t(k === 'recent' ? 'recentlyUsed' : k === 'stickers' ? 'stickers' : 'emojiWord')} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', opacity: tab === k ? 1 : 0.6 }}>{node}{tab === k ? <View style={{ position: 'absolute', bottom: 0, width: 90, height: 2, backgroundColor: '#fff' }} /> : null}</Press>
        ))}
      </View>}
    </>}>
      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}>
        {term ? (found.length ? grid(found, 6, 42) : <W color={DIM} style={{ textAlign: 'center', marginTop: 30 }}>{t('noEmojiFound')}</W>)
          : tab === 'recent' ? (recent.length ? <View style={{ paddingTop: 10 }}>{grid(recent, 4, 58)}</View> : <W color={DIM} style={{ textAlign: 'center', marginTop: 40 }}>{t('nothingYet')}</W>)
          : tab === 'emoji' ? <View style={{ paddingTop: 10 }}>{grid(EMOJI_GROUPS.flatMap((g) => g.emoji).slice(0, shown), 7, 36)}</View>
          : <>
            <W size={14} color={DIM} style={{ marginHorizontal: 15, marginTop: 18, marginBottom: 14, textAlign: rtl ? 'right' : 'left' }}>{t('recommendedWord')}</W>
            <View style={{ flexDirection: dir, flexWrap: 'wrap', justifyContent: 'center', columnGap: 16, rowGap: 14, paddingHorizontal: 12, paddingBottom: 14 }}>
              {pills.map((p) => <Press key={p.key} onPress={p.onPress} scaleTo={0.94} accessibilityLabel={p.label} style={{ height: 36, borderRadius: 18, paddingHorizontal: 12, backgroundColor: '#fff', flexDirection: dir, alignItems: 'center', gap: 5 }}>{p.node || <><Icon name={p.icon} size={17} color={p.tint} /><W size={15.5} color="#000">{p.label}</W></>}</Press>)}
            </View>
            {grid(SHELVES[shelf][1].split(' '), 4, 58)}
          </>}
      </ScrollView>
      {tab === 'stickers' && !term ? <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 8, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12), backgroundColor: '#29292b' }}>
        {SHELVES.map(([e], i) => <Pressable key={e} onPress={() => setShelf(i)} hitSlop={4} accessibilityLabel={e} style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: shelf === i ? '#4a4a4c' : 'transparent' }}><Text allowFontScaling={false} style={{ fontSize: 21, lineHeight: 27 }}>{e}</Text></Pressable>)}
      </View> : null}
    </EditorSheet>
  );
}

/** Where a place is chosen for its sticker. */
export function PlaceSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (place: string) => void }) {
  const { t, rtl } = useSettings(); const { height: H } = useWindowDimensions(); const { token } = useAccount(); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [q, setQ] = useState(''); const [near, setNear] = useState<{ here: string[]; places: { name: string }[] }>(peek<any>('/api/app/w/places?q=', token) || { here: [], places: [] });
  useEffect(() => { if (!open) { setQ(''); return; } const id = setTimeout(() => { api<typeof near>('/api/app/w/places?q=' + encodeURIComponent(q.trim()), { token }).then(setNear).catch(() => {}); }, q ? 260 : 0); return () => clearTimeout(id); }, [q, open, token]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = [...new Set([...(q.trim() ? [q.trim()] : near.here || []), ...(near.places || []).map((p) => p.name)])].slice(0, 30);
  return (
    <EditorSheet open={open} onClose={onClose} tall={H * 0.9} head={<><Handle /><View style={{ height: 40, marginVertical: 12, marginHorizontal: 15, borderRadius: 8, backgroundColor: '#3c3c3e', flexDirection: dir, alignItems: 'center', gap: 8, paddingHorizontal: 11 }}><Icon name="search" size={18} color="#fff" /><TextInput autoFocus value={q} onChangeText={setQ} maxLength={60} returnKeyType="done" onSubmitEditing={() => { if (q.trim()) onPick(q.trim()); }} placeholder={t('searchLocation')} placeholderTextColor={DIM} style={{ flex: 1, color: '#fff', fontSize: 15, ...sansFor(q || t('searchLocation')), textAlign: rtl ? 'right' : 'left', outlineStyle: 'none' } as any} /></View></>}>
      <KeyboardSpace style={{ flex: 1 }}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 30 }}>
        {names.map((n) => <Press key={n} onPress={() => onPick(n)} style={{ height: 52, flexDirection: dir, alignItems: 'center', gap: 11, paddingHorizontal: 18 }}><Icon name="location-outline" size={20} color="#fff" /><W size={15.5} style={{ flex: 1, textAlign: rtl ? 'right' : 'left' }}>{n}</W></Press>)}
      </ScrollView></KeyboardSpace>
    </EditorSheet>
  );
}
