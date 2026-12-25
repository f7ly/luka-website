// The sheets of the editor: how loud things are, the settings of the post, and the stickers. They come up
// over the picture, which goes on playing above them, and follow the finger down to close.
import { Image } from 'expo-image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Switch } from './Switch';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EMOJI_GROUPS } from '../lib/emojis';
import type { WordKey } from '../lib/i18n';
import { useSettings } from '../lib/settings';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import Storage, { readNow } from '../lib/storage';
import { KeyboardSpace } from './KeyboardSpace';
import { sansFor } from './WaveOverlays';
import { SearchBox } from './kit';
import type { IconName } from './icons';
import { Icon, Press, T } from './ui';

const ICONS = { stars: require('../../assets/edit/stars.png'), draw: require('../../assets/edit/draw.png'), ring: require('../../assets/edit/ring.png'), round: require('../../assets/edit/round.png'), flip: require('../../assets/edit/flip.png'), flash: require('../../assets/edit/flash.png'), flashoff: require('../../assets/edit/flashoff.png'), timer: require('../../assets/edit/timer.png'), layout: require('../../assets/edit/layout.png'), speed: require('../../assets/edit/speed.png'), prompter: require('../../assets/edit/prompter.png'), settings: require('../../assets/edit/settings.png'), share: require('../../assets/edit/share.png'), cut: require('../../assets/edit/cut.png'), sticker: require('../../assets/edit/sticker.png'), filters: require('../../assets/edit/filters.png') };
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

const UP = { duration: 280, easing: Easing.out(Easing.cubic) };

/** A sheet inside the page. `tall`: how much of the screen it takes; `grows`: a pull up opens it to the top. */
export function EditorSheet({ open, onClose, tall, grows, shade, head, children }: { open: boolean; onClose: () => void; tall: number; grows?: boolean; /** Darkens what's behind it. */ shade?: boolean; head?: ReactNode; children: ReactNode }) {
  const { height: H } = useWindowDimensions(); const insets = useSafeAreaInsets(); const { colors } = useSettings();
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
      <Animated.View style={[{ position: 'absolute', left: 8, right: 8, bottom: 8, minHeight: tall - 8, backgroundColor: colors.sheet, borderRadius: 38, overflow: 'hidden' }, place]}>
        <GestureDetector gesture={drag}><View collapsable={false}>{head}</View></GestureDetector>
        {children}
      </Animated.View>
    </View>
  );
}
const Handle = () => { const { colors } = useSettings(); return <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: colors.faint, opacity: 0.75, marginTop: 10 }} />; };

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
        <View collapsable={false} accessibilityLabel={label} onLayout={(e) => setWide(e.nativeEvent.layout.width)} style={{ height: 46, borderRadius: 23, overflow: 'hidden', backgroundColor: colors.card, justifyContent: 'center' }}>
          <Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.over }, fill]} />
          <Animated.View style={[{ position: 'absolute', left: 0, width: KNOB, height: 46, borderRadius: 8, backgroundColor: colors.over }, knob]} />
        </View>
      </GestureDetector>
    </View>
  );
}

/** How loud the video's own sound and the song are. */
export function LevelsSheet({ open, onClose, video, videoVol, soundVol, track, onVideoVol, onSoundVol }: { open: boolean; onClose: () => void; video: boolean; videoVol: number; soundVol: number; track: boolean; onVideoVol: (v: number) => void; onSoundVol: (v: number) => void }) {
  const { t } = useSettings(); const insets = useSafeAreaInsets();
  return (
    <EditorSheet open={open} onClose={onClose} tall={286 + Math.max(0, insets.bottom - 8)} head={<Handle />}>
      <View style={{ paddingHorizontal: 18, paddingTop: 18, gap: 24 }}>
        <LoudBar icon="w-mic" label={t('originalVolume')} value={video ? videoVol : 0} onChange={onVideoVol} off={!video} />
        <LoudBar icon="w-song" label={t('soundVolume')} value={track ? soundVol : 0} onChange={onSoundVol} off={!track} />
      </View>
    </EditorSheet>
  );
}

type Vis = 'everyone' | 'followers' | 'friends' | 'me';
export function PostSettings({ open, onClose, visibility, onVisibility, toggles }: { open: boolean; onClose: () => void; visibility: Vis; onVisibility: (v: Vis) => void; toggles: { icon: any; label: string; hint?: string; on: boolean; set: (on: boolean) => void; more?: boolean }[] }) {
  const { t, colors, rtl } = useSettings(); const { height: H } = useWindowDimensions(); const insets = useSafeAreaInsets(); const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const who: [Vis, any, string, string][] = [['everyone', 'earth-outline', t('everyone'), ''], ['followers', 'people-outline', t('followersOnly'), t('visFollowersHint')], ['friends', 'star-outline', t('closeFriends'), t('visFriendsHint')], ['me', 'lock-closed-outline', t('onlyMe'), '']];
  const section = (title: string, rows: ReactNode) => <View style={{ gap: 10 }}><W color={colors.muted} style={[side, { marginHorizontal: 15 }]}>{title}</W><View style={{ borderRadius: 26, backgroundColor: colors.card, paddingVertical: 5 }}>{rows}</View></View>;
  const line = (icon: any, label: string, hint: string | undefined, end: ReactNode, onPress?: () => void) => (
    <Pressable key={label} onPress={onPress} accessibilityLabel={label} style={{ minHeight: 54, paddingVertical: 9, flexDirection: dir, alignItems: 'center', gap: 11, paddingHorizontal: 15 }}>
      <Icon name={icon} size={19} color="#fff" /><View style={{ flex: 1, gap: 4 }}><W size={16} style={side}>{label}</W>{hint ? <W size={12.5} color={colors.muted} lines={3} style={[side, { lineHeight: 17 }]}>{hint}</W> : null}</View>{end}
    </Pressable>
  );
  const flip = (x: typeof toggles[number]) => line(x.icon, x.label, x.hint, <Switch value={x.on} onValueChange={x.set} />, () => x.set(!x.on));
  return (
    <EditorSheet open={open} onClose={onClose} tall={H * 0.65} grows shade head={<View style={{ height: 52, justifyContent: 'center' }}>
      <W size={17.5} style={{ textAlign: 'center' }}>{t('settings')}</W>
      <Press onPress={onClose} hitSlop={10} accessibilityLabel={t('closeWord')} style={{ position: 'absolute', right: 12, width: 28, height: 28, borderRadius: 14, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={17} color="#fff" /></Press>
    </View>}>
      <ScrollView style={{ flex: 1 }} indicatorStyle="white" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 30 }}>
        {section(t('whoCanWatch'), who.map(([k, icon, label, hint]) => line(icon, label, hint, <View style={{ width: 21, height: 21, borderRadius: 11, borderWidth: visibility === k ? 6.5 : 1.6, borderColor: visibility === k ? colors.over : colors.faint, backgroundColor: 'transparent' }} />, () => onVisibility(k))))}
        {section(t('videoPrivacy'), toggles.filter((x) => !x.more).map(flip))}
        {section(t('advancedSettings'), toggles.filter((x) => x.more).map(flip))}
      </ScrollView>
    </EditorSheet>
  );
}

const RECENT = 'luka.recentEmoji';
const SHELVES: [string, string][] = [
  ['🔥', '👉 ✌️ 🔥 💯 😂 😍 😭 🥹 😎 🤯 🫡 👏 🙌 🤝 💪 👑 🚀 🎉 👀 💀 🥶 🤩 😤 🫶'], ['✨', '✨ ⭐ 🌟 💫 ⚡ 💥 🎆 🎇 🌈 ☀️ 🌙 ❄️ 🫧 🎊 🪩 💎'],
  ['❤️', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 🩷 🩵 💖 💗 💓 💘 💝 💕 💔 ❤️‍🔥 😘 🥰 💋 🌹 💐'], ['↗️', '👉 👈 👆 👇 ➡️ ⬅️ ⬆️ ⬇️ ↗️ ↘️ ↩️ 🔄 📍 ❗ ❓ ✅ ❌ ⭕ 🔔 📣'],
  ['🎵', '🎵 🎶 🎧 🎤 🎸 🎹 🥁 🎷 🎺 🎻 📻 💿 🎼 🔊 🎙️ 🪗'], ['🍕', '🍕 🍔 🍟 🌮 🍿 🍩 🍫 🍦 🧋 ☕ 🍉 🍓 🥑 🍰 🧃 🍣'], ['🌿', '🌿 🌸 🌺 🌻 🌴 🌵 🍀 🦋 🐱 🐶 🐎 🐫 🦁 🐼 🕊️ 🌊'], ['🚗', '🚗 🏎️ 🏍️ ✈️ 🚁 🛞 🏁 ⛽ 🏝️ 🏜️ 🏙️ 🌃 🇸🇦 🏆 ⚽ 🎮'],
];
const STICKERS = [...new Set(SHELVES.flatMap(([, all]) => all.split(' ')))];
export type StickerPill = { key: string; label: string; icon?: IconName; /** White, with black words. */ lit?: boolean; /** Larger letters. */ big?: boolean; /** Two to a row. */ wide?: number; node?: ReactNode; onPress: () => void };
export function StickersSheet({ open, onClose, pills, onEmoji }: { open: boolean; onClose: () => void; pills: StickerPill[]; onEmoji: (e: string) => void }) {
  const { t, rtl, colors } = useSettings(); const { height: H } = useWindowDimensions(); const insets = useSafeAreaInsets(); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [tab, setTab] = useState<'recent' | 'stickers' | 'emoji'>('stickers'); const [q, setQ] = useState(''); const [shown, setShown] = useState(64);
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { if (open) { try { setRecent(JSON.parse(readNow(RECENT) || '[]')); } catch { /* none */ } } else { const id = setTimeout(() => { setQ(''); setTab('stickers'); }, 260); return () => clearTimeout(id); } }, [open]);
  useEffect(() => { setShown(64); const id = setTimeout(() => setShown(5000), 420); return () => clearTimeout(id); }, [tab, open]);
  const put = (e: string) => { const next = [e, ...recent.filter((x) => x !== e)].slice(0, 32); setRecent(next); Storage.setItem(RECENT, JSON.stringify(next)).catch(() => {}); onEmoji(e); };
  const term = q.trim().toLowerCase();
  const found = term ? EMOJI_GROUPS.flatMap((g) => g.emoji.filter((e, i) => e === term || g.names[i].includes(term) || g.namesAr[i].includes(term))).slice(0, 160) : [];
  const grid = (list: string[], across: number, size: number) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, rowGap: 9 }}>{list.map((e, i) => <Text key={e + i} onPress={() => put(e)} allowFontScaling={false} accessibilityRole="button" accessibilityLabel={e} style={{ width: `${100 / across}%`, fontSize: size, lineHeight: Math.round(size * 1.24), textAlign: 'center' }}>{e}</Text>)}</View>;
  const tabs: [typeof tab, IconName, WordKey][] = [['recent', 'w-star', 'recentlyUsed'], ['stickers', 'w-sticker', 'stickers'], ['emoji', 'w-smile', 'emojiWord']];
  return (
    <EditorSheet open={open} onClose={onClose} tall={Math.max(440, H * 0.653)} grows head={<>
      <Handle />
      <SearchBox value={q} onChange={setQ} placeholder={t('searchStickers')} style={{ marginTop: 14, marginHorizontal: 14, marginBottom: 8, backgroundColor: colors.card }} />
    </>}>
      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" stickyHeaderIndices={term ? undefined : [1]} contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}>
        {term ? (found.length ? grid(found, 5, 42) : <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('noEmojiFound')}</T>) : (
          <View style={{ gap: 8, paddingHorizontal: 14, paddingTop: 4 }}>
            {[pills.filter((p) => !p.wide), pills.filter((p) => p.wide)].map((line, i) => <View key={i} style={{ flexDirection: dir, gap: 8 }}>{line.map((p) => <Press key={p.key} onPress={p.onPress} scaleTo={0.96} accessibilityLabel={p.label} style={{ flexGrow: 1, flexShrink: 1, flexBasis: p.wide ? 0 : 'auto', height: 76, borderRadius: 26, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: p.lit ? colors.over : colors.card }}>
              {p.node || <>{p.icon ? <Icon name={p.icon} size={22} color={p.lit ? colors.overText : colors.text} /> : null}<T weight="bold" size={p.big ? 23 : 19} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ flexShrink: 1, letterSpacing: -0.5, color: p.lit ? colors.overText : colors.text }}>{p.label}</T></>}
            </Press>)}</View>)}
          </View>
        )}
        {term ? null : <View style={{ flexDirection: dir, paddingHorizontal: 14, paddingTop: 6, paddingBottom: 6, backgroundColor: colors.sheet }}>
          {tabs.map(([k, icon, word]) => <Press key={k} onPress={() => setTab(k)} accessibilityLabel={t(word)} style={{ flex: 1, height: 46, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 60, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === k ? colors.over : 'transparent' }}><Icon name={icon} size={24} color={tab === k ? colors.overText : colors.muted} /></View></Press>)}
        </View>}
        {term ? null : tab === 'recent' ? (recent.length ? grid(recent, 5, 42) : <T muted style={{ textAlign: 'center', marginTop: 34 }}>{t('nothingYet')}</T>) : tab === 'emoji' ? grid(EMOJI_GROUPS.flatMap((g) => g.emoji).slice(0, shown), 7, 36) : grid(STICKERS, 5, 42)}
      </ScrollView>
    </EditorSheet>
  );
}

/** Where a place is chosen for its sticker. */
export function PlaceSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (place: string) => void }) {
  const { t, rtl, colors } = useSettings(); const { height: H } = useWindowDimensions(); const { token } = useAccount(); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [q, setQ] = useState(''); const [near, setNear] = useState<{ here: string[]; places: { name: string }[] }>(peek<any>('/api/app/w/places?q=', token) || { here: [], places: [] });
  useEffect(() => { if (!open) { setQ(''); return; } const id = setTimeout(() => { api<typeof near>('/api/app/w/places?q=' + encodeURIComponent(q.trim()), { token }).then(setNear).catch(() => {}); }, q ? 260 : 0); return () => clearTimeout(id); }, [q, open, token]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = [...new Set([...(q.trim() ? [q.trim()] : near.here || []), ...(near.places || []).map((p) => p.name)])].slice(0, 30);
  return (
    <EditorSheet open={open} onClose={onClose} tall={H * 0.9} head={<><Handle /><SearchBox autoFocus value={q} onChange={setQ} maxLength={60} returnKeyType="done" onSubmitEditing={() => { if (q.trim()) onPick(q.trim()); }} placeholder={t('searchLocation')} style={{ marginVertical: 14, marginHorizontal: 14, backgroundColor: colors.card }} /></>}>
      <KeyboardSpace style={{ flex: 1 }}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 30 }}>
        {names.map((n) => <Press key={n} onPress={() => onPick(n)} style={{ height: 52, flexDirection: dir, alignItems: 'center', gap: 11, paddingHorizontal: 18 }}><Icon name="w-place" size={21} color={colors.text} /><T weight="bold" size={16} numberOfLines={1} style={{ flex: 1, textAlign: rtl ? 'right' : 'left' }}>{n}</T></Press>)}
      </ScrollView></KeyboardSpace>
    </EditorSheet>
  );
}
