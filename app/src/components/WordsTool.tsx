// Writing on a wave: what's behind the words, their side and a mention over the picture; how large they are down the left;
// the colours and the letters over the keyboard; and the little menu over words that were put on.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { findPeopleLocal, rememberPeople } from '../lib/localData';
import { useSettings } from '../lib/settings';
import { wordsFont } from '../lib/theme';
import type { Overlay } from '../lib/waveDraft';
import { mentioning, withMention } from '../lib/wordMention';
import { KeyboardSpace } from './KeyboardSpace';
import { FONT_STYLES, inFont, lookShown, nextLook, OverlayText, sideRoom, WAVE_FONTS, wordLook, wordsRoom } from './WaveOverlays';
import { NEW_WORDS as WORDS } from './StoryMaker';
import { Main, Round } from './EditorParts';
import { Avatar, Icon, Press, T } from './ui';

const COLOURS = ['#ffffff', '#000000', '#ea4040', '#ff933d', '#f2cd46', '#78c25e', '#17c3b2', '#1aa7c9', '#3496f0', '#2444b3', '#5756d4', '#8a5cd6', '#b833d6', '#d36aa0', '#5b3a34', '#a3553f', '#a8895a', '#3f5a43', '#3f6b8a', '#253552', '#92cbd3', '#8fa3e8', '#b3a4ee', '#e0a6d6', '#eba39a', '#e6e29a', '#92979e', '#33363b'];
/** Words as they start on a wave. */
export const NEW_WORDS: Overlay = { ...WORDS, font: 'sans', size: 26, y: 0.5 };
const LOOKS: Overlay['style'][] = ['plain', 'outline', 'box', 'soft', 'lift'];
const GLIDE = { duration: 240, easing: Easing.out(Easing.cubic) };
const SIDES: NonNullable<Overlay['align']>[] = ['center', 'left', 'right'];
const TALL = 230, SMALL = 14, BIG = 80;

/** The letter that shows what's behind the words now. */
function LookIcon({ look }: { look: Overlay['style'] }) {
  if (look === 'outline') return <View style={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}><OverlayText o={{ ...NEW_WORDS, text: 'A', size: 22, style: 'outline', color: '#000000' }} /></View>;
  if (look === 'lift') return <View style={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}><OverlayText o={{ ...NEW_WORDS, text: 'A', size: 23, style: 'lift' }} /></View>;
  const full = look === 'box';
  return <View style={{ width: 24, height: 24, borderRadius: 5, borderWidth: full || look === 'soft' ? 0 : 2, borderColor: '#fff', backgroundColor: full ? '#fff' : look === 'soft' ? 'rgba(255,255,255,0.3)' : 'transparent', alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={15} style={{ color: full ? '#000' : '#fff', lineHeight: 19 }}>A</T></View>;
}

type Person = { id: number; name: string; username: string; avatar?: string | null };

/** Writing. Done (or a tap outside) puts the words on; empty ones come off. */
export function WordsTool({ start, from, onReady, onDone, onCancel }: { /** As they were before. */ onCancel: () => void; start: Overlay; /** Where they were on the screen (their middle), how large next to being written, and how turned: they come from there. */ from?: { x: number; y: number; scale: number; rotate: number } | null; /** They're drawn here now. */ onReady?: () => void; onDone: (o: Overlay, /** Their middle on the screen. */ at: { x: number; y: number } | null) => void }) {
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
  const [o, setO] = useState<Overlay>({ ...NEW_WORDS, ...start }); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const bar = useRef<any>(null); const top = useRef(0);
  const size = (y: number) => { const part = 1 - Math.max(0, Math.min(1, (y - top.current) / TALL)); setO((v) => ({ ...v, size: Math.round(SMALL + part * (BIG - SMALL)) })); };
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
    <KeyboardSpace style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' }}>
      <View style={{ height: insets.top + 64, paddingTop: insets.top + 14, paddingHorizontal: 16, flexDirection: dir, justifyContent: 'space-between' }}>
        <Round icon="w-close-b" label={t('cancel')} onPress={onCancel} />
        <Main label={t('done')} onPress={finish} />
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: insets.top + 14, alignItems: 'center' }}><View style={{ height: 42, borderRadius: 21, paddingHorizontal: 18, gap: 24, flexDirection: dir, alignItems: 'center', backgroundColor: colors.veil }}>
          <Press onPress={() => setO(nextLook(o, LOOKS))} hitSlop={11} accessibilityLabel={t('textBackground')} style={{ width: 25, height: 36, alignItems: 'center', justifyContent: 'center' }}><LookIcon look={lookShown(o)} /></Press>
          <Press onPress={() => setO({ ...o, align: SIDES[(SIDES.indexOf(side) + 1) % SIDES.length] })} hitSlop={11} accessibilityLabel={t('alignWord')} style={{ width: 22, height: 36, justifyContent: 'center', gap: 4.4, alignItems: place }}>
            {[20, 12, 20].map((wide, i) => <View key={i} style={{ width: wide, height: 2.2, borderRadius: 1.1, backgroundColor: colors.over }} />)}
          </Press>
          <Press onPress={() => setO((v) => (mentioning(v.text) !== null ? v : { ...v, text: (v.text && !/\s$/.test(v.text) ? v.text + ' ' : v.text) + '@' }))} hitSlop={11} accessibilityLabel={t('mentionWord')} style={{ width: 23, height: 36, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-at" size={23} color={colors.text} /></Press>
        </View></View>
      </View>
      {/* A tap around the words puts them on. */}
      <Pressable onPress={finish} style={{ flex: 1, justifyContent: 'center', paddingHorizontal: (W - room) / 2, paddingBottom: 26 }}>
        {/* What's seen is the very thing that goes on the picture; the field over it, unseen, only takes the typing, so nothing moves as it grows. */}
        <View style={{ width: room, alignItems: place }}>
          <Animated.View ref={spot} collapsable={false} onLayout={arrive} style={[{ minWidth: 2 }, coming]}><OverlayText o={{ ...o, text: o.text || '\u200b', style: o.text ? o.style : 'plain' }} max={room} /></Animated.View>
          <TextInput autoFocus value={o.text} onChangeText={(text) => setO((v) => ({ ...v, text }))} multiline scrollEnabled={false} maxLength={120} selectionColor={colors.over} accessibilityLabel={t('typeSomething')}
            style={[wordLook(o, wordsFont(rtl)), { paddingLeft: 0, paddingRight: sideRoom(o), position: 'absolute', top: 0, left: 0, width: room, bottom: -o.size, color: 'transparent', paddingBottom: 0, paddingTop: 0, margin: 0, writingDirection: 'auto' }, Platform.OS === 'web' ? { outlineStyle: 'none', overflow: 'hidden', caretColor: colors.over } : null] as any} />
        </View>
      </Pressable>
      <View ref={bar} onLayout={() => bar.current?.measure((_x: number, _y: number, _w: number, _h: number, _px: number, py: number) => { top.current = py || 0; })} accessibilityLabel={t('textSize')}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => size(e.nativeEvent.pageY)} onResponderMove={(e) => size(e.nativeEvent.pageY)}
        style={{ position: 'absolute', left: 6, top: insets.top + 96, width: 46, height: TALL, alignItems: 'center' }}>
        <View pointerEvents="none" style={{ width: 5, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: TALL, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: 'rgba(255,255,255,0.4)' }} />
        <View pointerEvents="none" style={{ position: 'absolute', top: (1 - part) * (TALL - 28), width: 28, height: 28, borderRadius: 14, backgroundColor: colors.over, boxShadow: '0 1px 6px rgba(0,0,0,0.35)' }} />
      </View>
      <View style={{ height: 38, marginBottom: 11 }}>
        <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 11, paddingHorizontal: 18, alignItems: 'center' }}>
          {COLOURS.map((c) => (
            <Press key={c} onPress={() => setO({ ...o, color: c })} hitSlop={5} accessibilityLabel={c} style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c, borderWidth: 2, borderColor: colors.over }}>{o.color === c ? <View pointerEvents="none" style={{ position: 'absolute', top: -7, left: -7, right: -7, bottom: -7, borderRadius: 19, borderWidth: 2, borderColor: colors.over }} /> : null}</Press>
          ))}
        </ScrollView>
      </View>
      <View style={{ height: 54, marginBottom: 20 }}>
        {naming !== null && people.length ? (
          <ScrollView key="p" horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, alignItems: 'center' }}>
            {people.map((p) => <Press key={p.id} onPress={() => setO((v) => ({ ...v, text: withMention(v.text, p.username).slice(0, 120) }))} style={{ height: 46, borderRadius: 23, paddingLeft: 7, paddingRight: 15, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.veil }}><Avatar name={p.name} uri={p.avatar || undefined} size={32} /><T weight="bold" size={14.5} style={{ color: colors.text }}>{p.username}</T></Press>)}
          </ScrollView>
        ) : (
          <ScrollView key="f" horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 16, alignItems: 'center', flexGrow: 1, justifyContent: 'center' }}>
            {(WAVE_FONTS.includes(font) ? WAVE_FONTS : [font, ...WAVE_FONTS]).map((key) => { const f = FONT_STYLES.find((x) => x.key === key); if (!f) return null; const on = font === key; return (
              <Press key={key} onPress={() => setO(inFont(o, key))} scaleTo={0.93} accessibilityLabel={t(f.word)} style={{ width: 54, height: 54, borderRadius: 27, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.over : colors.veil }}>
                <OverlayText o={{ ...NEW_WORDS, text: rtl ? 'أب' : 'Aa', size: 21, font: key, color: on && !f.glow ? colors.overText : colors.over }} />
              </Press>
            ); })}
          </ScrollView>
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

const WIDE = 180, ROW = 50;
/** What can be done with words on the picture, over them (under them near the top). A tap anywhere else closes it. */
export function WordsMenu({ x, y, tall, w, h, items, onClose }: { /** The middle of the words, in points. */ x: number; y: number; tall: number; w: number; h: number; items: { icon: any; label: string; onPress: () => void }[]; onClose: () => void }) {
  const { rtl, colors } = useSettings(); const long = items.length * ROW + 10; const over = y - tall / 2 - 20 - long > 50; const left = Math.max(10, Math.min(w - WIDE - 10, x - WIDE / 2));
  const top = over ? y - tall / 2 - 20 - long : Math.min(h - long - 14, y + tall / 2 + 20); const back = colors.sheet;
  const arrow = Math.max(left + 16, Math.min(left + WIDE - 16, x)) - 7;
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Pressable onPress={onClose} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: arrow, top: over ? top + long : top - 7, width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderLeftColor: 'transparent', borderRightColor: 'transparent', ...(over ? { borderTopWidth: 7, borderTopColor: back } : { borderBottomWidth: 7, borderBottomColor: back }) }} />
      <View style={{ position: 'absolute', left, top, width: WIDE, borderRadius: 26, paddingVertical: 5, backgroundColor: back }}>
        {items.map((x2) => (
          <Press key={x2.label} onPress={() => { onClose(); x2.onPress(); }} style={{ height: ROW, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 13, paddingHorizontal: 18 }}>
            <Icon name={x2.icon} size={21} color={colors.text} /><T weight="bold" size={15.5} numberOfLines={1} style={{ color: colors.text, flexShrink: 1 }}>{x2.label}</T>
          </Press>
        ))}
      </View>
    </View>
  );
}
