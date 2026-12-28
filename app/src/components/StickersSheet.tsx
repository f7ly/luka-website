// The stickers of the editor: things to put on a wave, stickers that move, GIFs, and emoji. Only the rows near the screen
// are ever drawn, however long the list is, so it opens and moves at once.
import { Image } from 'expo-image';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { EMOJI_GROUPS } from '../lib/emojis';
import { emojiOf, findEmoji, inRows, lookFor, MOVING, pictureUri, type Found, type Pic, type WebPic } from '../lib/movingStickers';
import { useSettings } from '../lib/settings';
import Storage, { readNow } from '../lib/storage';
import { EditorSheet, Handle } from './EditorSheets';
import type { IconName } from './icons';
import { SearchBox } from './kit';
import { Icon, Press, T } from './ui';

export type StickerPill = { key: string; label: string; icon?: IconName; /** White, with black words. */ lit?: boolean; /** Larger letters. */ big?: boolean; /** Two to a row. */ wide?: number; node?: ReactNode; onPress: () => void };
type Tab = 'recent' | 'stickers' | 'gifs' | 'emoji';
/** What was put lately: an emoji, or a picture (its address, its shape and its small one). */
type Used = string | WebPic;
type Row = { k: 'pills' | 'tabs' | 'wait' | 'none' | 'by'; id: string } | { k: 'emoji'; id: string; list: string[]; n: number } | { k: 'pics'; id: string; list: WebPic[]; n: number; tall: number; cover?: boolean };
const RECENT = 'luka.recentEmoji'; const EMOJI = EMOJI_GROUPS.flatMap((g) => g.emoji); const OWN: WebPic[] = MOVING.map((x) => ({ u: x.u, s: x.u, w: 1, h: 1 }));
const keyOf = (x: Used) => (typeof x === 'string' ? x : x.u);
const readUsed = (): Used[] => { try { return (JSON.parse(readNow(RECENT) || '[]') as Used[]).filter((x) => typeof x === 'string' || typeof x?.u === 'string'); } catch { return []; } };
/** Whether there's anywhere to look for GIFs: known after the first answer. */
let anyWeb = false;

/** GIFs or stickers from outside: what's liked now, or what's looked for (once the typing rests), a page at a time. */
function useWeb(kind: 'gifs' | 'stickers', q: string, on: boolean, token: string | null) {
  const [got, setGot] = useState<{ q: string; items: WebPic[]; next: number } | null>(null); const [web, setWeb] = useState(anyWeb); const busy = useRef(0);
  const take = useCallback((r: Found, term: string, more: boolean) => {
    anyWeb = r.on; setWeb(r.on);
    setGot((was) => { const had = more && was?.q === term ? was.items : []; const have = new Set(had.map((x) => x.u)); return { q: term, items: [...had, ...r.items.filter((x) => !have.has(x.u) && have.add(x.u))], next: r.next }; });
  }, []);
  const has = got?.q === q;
  useEffect(() => {
    if (!on || !token || has) return; let live = true;
    const id = setTimeout(() => { lookFor(kind, q, 1, token).then((r) => { if (live) take(r, q, false); }, () => { if (live) setGot({ q, items: [], next: 0 }); }); }, q ? 320 : 0);
    return () => { live = false; clearTimeout(id); };
  }, [on, q, token, kind, has, take]);
  const more = useCallback(() => {
    if (!on || !has || !got?.next || busy.current) return; const mine = ++busy.current;
    lookFor(kind, q, got.next, token).then((r) => take(r, q, true), () => {}).finally(() => { if (busy.current === mine) busy.current = 0; });
  }, [on, has, got, kind, q, token, take]);
  return { web, items: has ? got!.items : [], waiting: on && web && !has, more };
}

const Emojis = memo(function Emojis({ list, n, put }: { list: string[]; n: number; put: (e: string) => void }) {
  const { rtl } = useSettings(); const size = n > 5 ? 36 : 42;
  return <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', paddingHorizontal: 8, paddingBottom: 9 }}>{list.map((e, i) => <Text key={e + i} onPress={() => put(e)} allowFontScaling={false} accessibilityRole="button" accessibilityLabel={e} style={{ width: `${100 / n}%`, fontSize: size, lineHeight: Math.round(size * 1.24), textAlign: 'center' }}>{e}</Text>)}</View>;
});
/** One picture: its emoji first, itself as soon as it's here. */
const One = memo(function One({ x, tall, wide, cover, put }: { x: WebPic; tall: number; wide: string; cover?: boolean; put: (x: WebPic) => void }) {
  const { colors } = useSettings(); const [here, setHere] = useState(false); const e = emojiOf(x.u);
  return (
    <Press onPress={() => put(x)} scaleTo={0.9} accessibilityLabel={e || 'GIF'} style={{ width: wide as any, height: tall, padding: cover ? 3 : 7 }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: cover ? 14 : 12, overflow: 'hidden', backgroundColor: e || here && !cover ? 'transparent' : colors.card }}>
        {e && !here ? <Text allowFontScaling={false} style={{ position: 'absolute', fontSize: tall * 0.6, lineHeight: tall * 0.75 }}>{e}</Text> : null}
        <Image source={{ uri: pictureUri(x.s) }} recyclingKey={x.s} onLoad={() => setHere(true)} cachePolicy="memory-disk" contentFit={cover ? 'cover' : 'contain'} style={{ width: '100%', height: '100%' }} />
      </View>
    </Press>
  );
});
const Pics = memo(function Pics({ list, n, tall, cover, put }: { list: WebPic[]; n: number; tall: number; cover?: boolean; put: (x: WebPic) => void }) {
  const { rtl } = useSettings();
  return <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', paddingHorizontal: 10 }}>{list.map((x) => <One key={x.u} x={x} tall={tall} wide={`${100 / n}%`} cover={cover} put={put} />)}</View>;
});

export function StickersSheet({ open, onClose, pills, onEmoji, onPicture }: { open: boolean; onClose: () => void; pills: StickerPill[]; onEmoji: (e: string) => void; onPicture: (pic: Pic, emoji: string) => void }) {
  const { t, rtl, colors } = useSettings(); const { token } = useAccount(); const { height: H } = useWindowDimensions(); const insets = useSafeAreaInsets(); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [tab, setTab] = useState<Tab>('stickers'); const [q, setQ] = useState(''); const [typing, setTyping] = useState(false); const [used, setUsed] = useState<Used[]>([]);
  useEffect(() => { if (open) { setUsed(readUsed()); return; } const id = setTimeout(() => { setQ(''); setTab('stickers'); setTyping(false); }, 260); return () => clearTimeout(id); }, [open]);
  const term = q.trim().toLowerCase();
  const stickers = useWeb('stickers', term, open && (Boolean(term) || tab === 'stickers'), token); const gifs = useWeb('gifs', term, open && stickers.web && (Boolean(term) || tab === 'gifs'), token);
  const does = useRef({ onEmoji, onPicture }); does.current = { onEmoji, onPicture };
  const keep = useCallback((x: Used) => { const next = [x, ...readUsed().filter((y) => keyOf(y) !== keyOf(x))].slice(0, 32); Storage.setItem(RECENT, JSON.stringify(next)).catch(() => {}); }, []);
  const putEmoji = useCallback((e: string) => { keep(e); does.current.onEmoji(e); }, [keep]);
  // (Older copies of the app show its emoji.)
  const putPic = useCallback((x: WebPic) => { keep(x); does.current.onPicture({ u: x.u, w: x.w, h: x.h }, emojiOf(x.u) || '✨'); }, [keep]);

  const rows = useMemo((): Row[] => {
    const emoji = (list: string[], n: number, id: string): Row[] => inRows(list, n).map((l, i) => ({ k: 'emoji', id: id + i, list: l, n }));
    const pics = (list: WebPic[], id: string): Row[] => inRows(list, 4).map((l, i) => ({ k: 'pics', id: id + i, list: l, n: 4, tall: 84 }));
    const wide = (list: WebPic[]): Row[] => inRows(list, 3).map((l, i) => ({ k: 'pics', id: 'g' + i, list: l, n: 3, tall: 112, cover: true }));
    const by: Row[] = [{ k: 'by', id: 'by' }]; const wait: Row[] = [{ k: 'wait', id: 'wait' }]; const none: Row[] = [{ k: 'none', id: 'none' }];
    if (term) {
      const found = findEmoji(term); const mine = OWN.filter((x) => found.includes(emojiOf(x.u)));
      const all = [...pics(mine, 'm'), ...pics(stickers.items, 'w'), ...emoji(found, 5, 'e'), ...wide(gifs.items)];
      return [...all, ...(stickers.waiting || gifs.waiting ? wait : all.length ? [] : none), ...(stickers.items.length || gifs.items.length ? by : [])];
    }
    const top: Row[] = [{ k: 'pills', id: 'pills' }, { k: 'tabs', id: 'tabs' }];
    if (tab === 'emoji') return [...top, ...emoji(EMOJI, 7, 'e')];
    if (tab === 'recent') { const p = used.filter((x): x is WebPic => typeof x !== 'string'); return used.length ? [...top, ...pics(p, 'm'), ...emoji(used.filter((x): x is string => typeof x === 'string'), 5, 'e')] : [...top, ...none]; }
    if (tab === 'gifs') return [...top, ...wide(gifs.items), ...(gifs.waiting ? wait : gifs.items.length ? by : none)];
    return [...top, ...pics(OWN, 'm'), ...pics(stickers.items, 'w'), ...(stickers.items.length ? by : [])];
  }, [term, tab, used, stickers.items, stickers.waiting, gifs.items, gifs.waiting]);

  const tabs: [Tab, IconName | '', string][] = [['recent', 'w-star', t('recentlyUsed')], ['stickers', 'w-sticker', t('stickers')], ...(stickers.web ? [['gifs', '', t('gifWord')] as [Tab, '', string]] : []), ['emoji', 'w-smile', t('emojiWord')]];
  const row = ({ item: r }: { item: Row }) => {
    if (r.k === 'emoji') return <Emojis list={r.list} n={r.n} put={putEmoji} />;
    if (r.k === 'pics') return <Pics list={r.list} n={r.n} tall={r.tall} cover={r.cover} put={putPic} />;
    if (r.k === 'wait') return <ActivityIndicator color={colors.muted} style={{ marginTop: 26 }} />;
    if (r.k === 'none') return <T muted style={{ textAlign: 'center', marginTop: 34 }}>{t(term ? 'noStickersFound' : 'nothingYet')}</T>;
    if (r.k === 'by') return <T muted size={11} style={{ textAlign: 'center', marginTop: 14 }}>{t('byKlipy')}</T>;
    if (r.k === 'pills') return (
      <View style={{ gap: 8, paddingHorizontal: 14, paddingTop: 4 }}>
        {[pills.filter((p) => !p.wide), pills.filter((p) => p.wide)].map((line, i) => <View key={i} style={{ flexDirection: dir, gap: 8 }}>{line.map((p) => <Press key={p.key} onPress={p.onPress} scaleTo={0.96} accessibilityLabel={p.label} style={{ flexGrow: 1, flexShrink: 1, flexBasis: p.wide ? 0 : 'auto', height: 76, borderRadius: 26, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: p.lit ? colors.over : colors.card }}>
          {p.node || <>{p.icon ? <Icon name={p.icon} size={22} color={p.lit ? colors.overText : colors.text} /> : null}<T weight="bold" size={p.big ? 23 : 19} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ flexShrink: 1, letterSpacing: -0.5, color: p.lit ? colors.overText : colors.text }}>{p.label}</T></>}
        </Press>)}</View>)}
      </View>
    );
    return (
      <View style={{ flexDirection: dir, paddingHorizontal: 14, paddingTop: 6, paddingBottom: 6, backgroundColor: colors.sheet }}>
        {tabs.map(([k, icon, word]) => { const ink = tab === k ? colors.overText : colors.muted; return (
          <Press key={k} onPress={() => setTab(k)} accessibilityLabel={word} accessibilityState={{ selected: tab === k }} style={{ flex: 1, height: 46, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 60, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === k ? colors.over : 'transparent' }}>{icon ? <Icon name={icon} size={24} color={ink} /> : <T weight="bold" size={15} style={{ color: ink }}>{word}</T>}</View></Press>
        ); })}
      </View>
    );
  };
  return (
    <EditorSheet open={open} onClose={onClose} tall={Math.max(440, H * 0.653)} grows raised={typing || Boolean(term)} head={<>
      <Handle />
      <SearchBox value={q} onChange={setQ} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} placeholder={t('searchStickers')} style={{ marginTop: 14, marginHorizontal: 14, marginBottom: 8, backgroundColor: colors.card }} />
    </>}>
      <FlatList key={term ? 'found' : tab} data={rows} renderItem={row} keyExtractor={(r) => r.id} style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
        stickyHeaderIndices={term ? undefined : [1]} initialNumToRender={9} maxToRenderPerBatch={6} updateCellsBatchingPeriod={30} windowSize={5}
        onEndReached={() => { if (term || tab === 'gifs') gifs.more(); else if (tab === 'stickers') stickers.more(); }} onEndReachedThreshold={1.2} contentContainerStyle={{ paddingBottom: insets.bottom + 20 }} />
    </EditorSheet>
  );
}
