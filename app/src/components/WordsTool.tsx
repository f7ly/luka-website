// Writing on a wave, like TikTok's: the tools over the picture (style, colour, behind the words, side), the size on the
// right edge, the styles or colours over the keyboard, and a way to mention someone; and the little menu over words
// that were put on.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { findPeopleLocal, rememberPeople } from '../lib/localData';
import { useSettings } from '../lib/settings';
import { wordsFont } from '../lib/theme';
import type { Overlay } from '../lib/waveDraft';
import { mentioning, withMention } from '../lib/wordMention';
import { KeyboardSpace } from './KeyboardSpace';
import { FONT_STYLES, OverlayText, sansFor, WAVE_FONTS, wordLook, wordsRoom } from './WaveOverlays';
import { NEW_WORDS as WORDS } from './StoryMaker';
import { Avatar, Icon, Press, T } from './ui';

const COLOURS = ['#ffffff', '#000000', '#ea4040', '#ff933d', '#f2cd46', '#78c25e', '#17c3b2', '#1aa7c9', '#3496f0', '#2444b3', '#5756d4', '#8a5cd6', '#b833d6', '#d36aa0', '#5b3a34', '#a3553f', '#a8895a', '#3f5a43', '#3f6b8a', '#253552', '#92cbd3', '#8fa3e8', '#b3a4ee', '#e0a6d6', '#eba39a', '#e6e29a', '#92979e', '#33363b'];
/** Words as they start on a wave. */
export const NEW_WORDS: Overlay = { ...WORDS, font: 'sans', size: 26, y: 0.5 };
const LOOKS: Overlay['style'][] = ['plain', 'outline', 'box', 'soft', 'lift'];
const GLIDE = { duration: 240, easing: Easing.out(Easing.cubic) };
const SIDES: NonNullable<Overlay['align']>[] = ['center', 'left', 'right'];
const TALL = 235, SMALL = 14, BIG = 80;

/** The letter that shows what's behind the words now. */
function LookIcon({ look }: { look: Overlay['style'] }) {
  if (look === 'outline') return <View style={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}><OverlayText o={{ ...NEW_WORDS, text: 'A', size: 22, style: 'outline', color: '#000000' }} /></View>;
  if (look === 'lift') return <View style={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}><OverlayText o={{ ...NEW_WORDS, text: 'A', size: 23, style: 'lift' }} /></View>;
  const full = look === 'box';
  return <View style={{ width: 24, height: 24, borderRadius: 5, borderWidth: full || look === 'soft' ? 0 : 2, borderColor: '#fff', backgroundColor: full ? '#fff' : look === 'soft' ? 'rgba(255,255,255,0.3)' : 'transparent', alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={15} style={{ color: full ? '#000' : '#fff', lineHeight: 19 }}>A</T></View>;
}

type Person = { id: number; name: string; username: string; avatar?: string | null };

/** Writing. Done (or a tap outside) puts the words on; empty ones come off. */
export function WordsTool({ start, from, onReady, onDone }: { start: Overlay; /** Where they were on the screen (their middle), how large next to being written, and how turned: they come from there. */ from?: { x: number; y: number; scale: number; rotate: number } | null; /** They're drawn here now. */ onReady?: () => void; onDone: (o: Overlay, /** Their middle on the screen. */ at: { x: number; y: number } | null) => void }) {
  const { rtl, colors } = useSettings(); const { width: W } = useWindowDimensions(); const room = wordsRoom(W);
  const spot = useRef<any>(null); const came = useRef(false);
  const dx = useSharedValue(0), dy = useSharedValue(0), ds = useSharedValue(1), dr = useSharedValue(0), seen = useSharedValue(from ? 0 : 1);
  const coming = useAnimatedStyle(() => ({ opacity: seen.value, transform: [{ translateX: dx.value }, { translateY: dy.value }, { rotate: dr.value + 'deg' }, { scale: ds.value }] as any }));
  const middle = (then: (p: { x: number; y: number } | null) => void) => { if (!spot.current?.measureInWindow) return then(null); spot.current.measureInWindow((x: number, y: number, w: number, h: number) => then(w && h ? { x: x + w / 2, y: y + h / 2 } : null)); };
  const arrive = () => {
    if (came.current) return; came.current = true;
    if (!from) { onReady?.(); return; }
    middle((p) => {
      if (p) { dx.value = from.x - p.x; dy.value = from.y - p.y; ds.value = from.scale; dr.value = from.rotate; dx.value = withTiming(0, GLIDE); dy.value = withTiming(0, GLIDE); ds.value = withTiming(1, GLIDE); dr.value = withTiming(0, GLIDE); }
      seen.value = 1; onReady?.();
    });
  };
  const leaving = useRef(false);
  const finish = () => { if (leaving.current) return; leaving.current = true; middle((p) => onDone({ ...o, text: o.text.trim() ? o.text : '' }, p)); };
  const { t } = useSettings(); const insets = useSafeAreaInsets(); const account = useAccount();
  const [o, setO] = useState<Overlay>({ ...NEW_WORDS, ...start }); const [colours, setColours] = useState(false);
  // The size: half of its bar stands outside the edge until it's held.
  const bar = useRef<any>(null); const top = useRef(0); const slide = useSharedValue(1);
  const barLook = useAnimatedStyle(() => ({ transform: [{ translateX: slide.value * 22 }] }));
  const size = (y: number) => { const part = 1 - Math.max(0, Math.min(1, (y - top.current) / TALL)); setO((v) => ({ ...v, size: Math.round(SMALL + part * (BIG - SMALL)) })); };
  const hold = (on: boolean) => { slide.value = withTiming(on ? 0 : 1, { duration: 180 }); };
  const part = Math.max(0, Math.min(1, (o.size - SMALL) / (BIG - SMALL)));
  // Someone being named: an @ and what's written after it.
  const naming = mentioning(o.text); const [people, setPeople] = useState<Person[]>([]);
  useEffect(() => {
    if (naming === null || !account.token) { setPeople([]); return; }
    const near = findPeopleLocal(naming, 12).filter((p) => p.username) as Person[]; if (near.length) setPeople(near);
    let on = true;
    const id = setTimeout(() => {
      api<any>(naming ? '/api/app/w/search?q=' + encodeURIComponent('@' + naming) : `/api/app/people/${account.listener?.id}/following`, { token: account.token })
        .then((r) => { if (!on) return; const got = ((r.people || []) as Person[]).filter((p) => p.username); rememberPeople(got.slice(0, 40) as any); const have = new Set(got.map((p) => p.id)); setPeople([...got, ...near.filter((p) => !have.has(p.id))].slice(0, 12)); })
        .catch(() => { if (on && !near.length) setPeople([]); });
    }, 220);
    return () => { on = false; clearTimeout(id); };
  }, [naming, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const side = o.align || 'center'; const place = side === 'left' ? 'flex-start' : side === 'right' ? 'flex-end' : 'center';
  const font = o.font || 'sans';
  return (
    <KeyboardSpace style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)' }}>
      <View style={{ height: insets.top + 60, paddingTop: insets.top + 18, flexDirection: 'row', justifyContent: 'center', gap: 19 }}>
        <Press onPress={() => setColours(false)} hitSlop={9} accessibilityLabel={t('textStyle')} style={{ width: 28, height: 36, alignItems: 'center', justifyContent: 'center' }}><OverlayText o={{ ...NEW_WORDS, text: 'A', size: 24, font: 'typewriter' }} /></Press>
        <Press onPress={() => setColours(true)} hitSlop={9} accessibilityLabel={t('colourWord')} style={{ width: 28, height: 36, alignItems: 'center', justifyContent: 'center' }}>
          <LinearGradient colors={['#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#af52de']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 25, height: 25, borderRadius: 12.5, borderWidth: 2, borderColor: '#fff' }} />
        </Press>
        <Press onPress={() => setO({ ...o, style: LOOKS[(LOOKS.indexOf(o.style) + 1) % LOOKS.length] })} hitSlop={9} accessibilityLabel={t('textBackground')} style={{ width: 28, height: 36, alignItems: 'center', justifyContent: 'center' }}><LookIcon look={o.style} /></Press>
        <Press onPress={() => setO({ ...o, align: SIDES[(SIDES.indexOf(side) + 1) % SIDES.length] })} hitSlop={9} accessibilityLabel={t('alignWord')} style={{ width: 28, height: 36, justifyContent: 'center', gap: 4, alignItems: place }}>
          {[23, 14, 23, 14].map((wide, i) => <View key={i} style={{ width: wide, height: 2.2, borderRadius: 1.1, backgroundColor: '#fff' }} />)}
        </Press>
        <Press onPress={finish} hitSlop={12} style={{ position: 'absolute', right: 16, top: insets.top + 18, height: 36, justifyContent: 'center' }}><T size={15.5} style={{ color: '#fff', ...sansFor(t('done')) }}>{t('done')}</T></Press>
      </View>
      {/* A tap around the words puts them on. */}
      <Pressable onPress={finish} style={{ flex: 1, justifyContent: 'center', paddingHorizontal: (W - room) / 2, paddingBottom: 26 }}>
        {/* What's seen is the very thing that goes on the picture; the field over it, unseen, only takes the typing, so nothing moves as it grows. */}
        <View style={{ width: room, alignItems: place }}>
          <Animated.View ref={spot} collapsable={false} onLayout={arrive} style={[{ minWidth: 2 }, coming]}><OverlayText o={{ ...o, text: o.text || '\u200b', style: o.text ? o.style : 'plain' }} max={room} /></Animated.View>
          <TextInput autoFocus value={o.text} onChangeText={(text) => setO((v) => ({ ...v, text }))} multiline scrollEnabled={false} maxLength={120} selectionColor={colors.over} accessibilityLabel={t('typeSomething')}
            style={[wordLook(o, wordsFont(rtl)), { position: 'absolute', top: 0, left: 0, width: room, bottom: -o.size, color: 'transparent', padding: 0, paddingTop: 0, margin: 0, writingDirection: 'auto' }, Platform.OS === 'web' ? { outlineStyle: 'none', overflow: 'hidden', caretColor: colors.over } : null] as any} />
        </View>
      </Pressable>
      <View ref={bar} onLayout={() => bar.current?.measure((_x: number, _y: number, _w: number, _h: number, _px: number, py: number) => { top.current = py || 0; })} accessibilityLabel={t('textSize')}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => { hold(true); size(e.nativeEvent.pageY); }} onResponderMove={(e) => size(e.nativeEvent.pageY)} onResponderRelease={() => hold(false)} onResponderTerminate={() => hold(false)}
        style={{ position: 'absolute', right: 0, top: insets.top + 104, width: 44, height: TALL }}>
        <Animated.View style={[{ flex: 1, alignItems: 'center' }, barLook]}>
          <View style={{ width: 0, height: 0, borderLeftWidth: 10, borderRightWidth: 10, borderTopWidth: TALL, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: 'rgba(255,255,255,0.4)' }} />
          <View style={{ position: 'absolute', top: (1 - part) * TALL - 15, width: 30, height: 30, borderRadius: 15, backgroundColor: '#fff' }} />
        </Animated.View>
      </View>
      <View style={{ height: 32, marginBottom: 14 }}>
        <ScrollView key={colours ? 'c' : 's'} horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: colours ? 13 : 12, paddingHorizontal: 16, alignItems: 'center' }}>
          {colours ? COLOURS.map((c) => { const on = o.color === c; const d = on ? 28 : 23; return (
            <Press key={c} onPress={() => setO({ ...o, color: c })} hitSlop={6} accessibilityLabel={c} style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: c, borderWidth: 2, borderColor: '#fff' }}><View /></Press>
          ); }) : (WAVE_FONTS.includes(font) ? WAVE_FONTS : [font, ...WAVE_FONTS]).map((key) => { const f = FONT_STYLES.find((x) => x.key === key); if (!f) return null; const on = font === key; return (
            <Press key={key} onPress={() => setO({ ...o, font: key })} style={{ height: 32, minWidth: 74, paddingHorizontal: 12, borderRadius: 6, borderWidth: 1.2, borderColor: on ? '#fff' : 'rgba(255,255,255,0.32)', backgroundColor: 'rgba(0,0,0,0.2)', alignItems: 'center', justifyContent: 'center' }}>
              <OverlayText o={{ ...NEW_WORDS, text: t(f.word), size: 13, font: key }} />
            </Press>
          ); })}
        </ScrollView>
      </View>
      <View style={{ height: 48, backgroundColor: 'rgba(60,56,52,0.75)', justifyContent: 'center' }}>
        {naming !== null && people.length ? (
          <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16, paddingHorizontal: 16, alignItems: 'center' }}>
            {people.map((p) => <Press key={p.id} onPress={() => setO((v) => ({ ...v, text: withMention(v.text, p.username).slice(0, 120) }))} style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><Avatar name={p.name} uri={p.avatar || undefined} size={30} /><T weight="medium" size={14} style={{ color: '#fff' }}>{p.username}</T></Press>)}
          </ScrollView>
        ) : (
          <Press onPress={() => setO((v) => (mentioning(v.text) !== null ? v : { ...v, text: (v.text && !/\s$/.test(v.text) ? v.text + ' ' : v.text) + '@' }))} style={{ height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 }}><Icon name="at" size={18} color="#fff" /><T size={14.5} style={{ color: '#fff', ...sansFor(t('mentionWord')) }}>{t('mentionWord')}</T></Press>
        )}
      </View>
    </KeyboardSpace>
  );
}

/** Round words that were tapped: a dashed line (and how tall they are, for the menu to stand over them). */
export function Chosen({ on, k = 1, children, onTall }: { on: boolean; /** How much larger than seen it's drawn. */ k?: number; children: ReactNode; onTall: (h: number) => void }) {
  const tall = useRef(40); useEffect(() => { if (on) onTall(tall.current / k); }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View onLayout={(e) => { tall.current = e.nativeEvent.layout.height; if (on) onTall(tall.current / k); }}>
      {children}
      {on ? <View pointerEvents="none" style={{ position: 'absolute', top: -8 * k, bottom: -8 * k, left: -9 * k, right: -9 * k, borderRadius: 9 * k, borderWidth: 1.2 * k, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.85)' }} /> : null}
    </View>
  );
}

const WIDE = 164, ROW = 47;
/** What can be done with words on the picture, over them (under them near the top). A tap anywhere else closes it. */
export function WordsMenu({ x, y, tall, w, h, items, onClose }: { /** The middle of the words, in points. */ x: number; y: number; tall: number; w: number; h: number; items: { icon: any; label: string; onPress: () => void }[]; onClose: () => void }) {
  const long = items.length * ROW; const over = y - tall / 2 - 20 - long > 50; const left = Math.max(10, Math.min(w - WIDE - 10, x - WIDE / 2));
  const top = over ? y - tall / 2 - 20 - long : Math.min(h - long - 14, y + tall / 2 + 20); const back = 'rgba(72,70,70,0.97)';
  const arrow = Math.max(left + 16, Math.min(left + WIDE - 16, x)) - 7;
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Pressable onPress={onClose} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: arrow, top: over ? top + long : top - 7, width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderLeftColor: 'transparent', borderRightColor: 'transparent', ...(over ? { borderTopWidth: 7, borderTopColor: back } : { borderBottomWidth: 7, borderBottomColor: back }) }} />
      <View style={{ position: 'absolute', left, top, width: WIDE, borderRadius: 9, backgroundColor: back }}>
        {items.map((x2, i) => (
          <Press key={x2.label} onPress={() => { onClose(); x2.onPress(); }} style={{ height: ROW, flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 13, borderTopWidth: i ? 0.5 : 0, borderTopColor: 'rgba(255,255,255,0.18)' }}>
            <Icon name={x2.icon} size={19} color="#fff" /><T weight="medium" size={14.5} numberOfLines={1} style={{ color: '#fff', flexShrink: 1 }}>{x2.label}</T>
          </Press>
        ))}
      </View>
    </View>
  );
}
