// The story maker's tools, like Instagram's: the text tool (styles, colours, size, alignment, a
// background), the stickers tray, and the forms for a poll, a question, a mention, a link, a
// hashtag or a place (typed straight into the sticker itself).
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, TextInput, View, Pressable } from 'react-native';
import { KeyboardSpace } from './KeyboardSpace';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { EMOJI_GROUPS } from '../lib/emojis';
import Storage, { readNow } from '../lib/storage';
import { useSettings } from '../lib/settings';
import type { Overlay } from '../lib/waveDraft';
import { DragSheet } from './DragSheet';
import { WhenPicker } from './WhenPicker';
import { STORY_GRADIENT, type StorySticker } from './StoryLayers';
import { findPeopleLocal, rememberPeople } from '../lib/localData';
import { FONT_STYLES, inFont, lookShown, MOVES, MovingWords, nextLook, OVERLAY_COLORS, OverlayText, STORY_FONTS } from './WaveOverlays';
import { Avatar, Icon, Press, T } from './ui';

export const NEW_WORDS: Overlay = { text: '', x: 0.5, y: 0.42, color: '#ffffff', style: 'plain', size: 30, font: 'classic', align: 'center' };
const RECENT_EMOJI = 'luka.emojiRecent';
// Arabic searched loosely: أ إ آ as ا, ة as ه, ى as ي, no diacritics.
const fold = (v: string) => v.replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

/** Writing on a story. Tap Done (or outside) to put it on; empty text takes it off. */
export function StoryTextTool({ start, k, onDone, moves }: { start: Overlay; k: number; onDone: (o: Overlay) => void; /** Words can move (waves). */ moves?: boolean }) {
  const { t, colors: look } = useSettings();
  const insets = useSafeAreaInsets();
  const [o, setO] = useState<Overlay>({ ...NEW_WORDS, ...start });
  const [colors, setColors] = useState(false);
  const [moving, setMoving] = useState(false);
  const styles: Overlay['style'][] = ['plain', 'box', 'outline']; const shown = lookShown(o);
  const aligns: NonNullable<Overlay['align']>[] = ['center', 'left', 'right'];
  const fontName = FONT_STYLES.find((f) => f.key === (o.font || 'modern'));
  // The size bar on the side: drag up for bigger.
  const bar = useRef({ top: 0, height: 1 });
  const barView = useRef<any>(null);
  const setSize = (y: number) => {
    const part = 1 - Math.max(0, Math.min(1, (y - bar.current.top) / bar.current.height));
    setO((v) => ({ ...v, size: Math.round(14 + part * 66) }));
  };
  return (
    <KeyboardSpace style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)' }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <View style={{ flex: 1 }} />
        <Press onPress={() => { setMoving(false); setColors(!colors); }} hitSlop={8} accessibilityLabel={t('colourWord')}>
          <LinearGradient colors={['#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#af52de']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: o.color, borderWidth: 1, borderColor: '#fff' }} />
          </LinearGradient>
        </Press>
        <Press onPress={() => setO(nextLook(o, styles))} hitSlop={8} accessibilityLabel={t('textBackground')}
          style={{ width: 32, height: 30, borderRadius: 7, borderWidth: 1.5, borderColor: '#fff', backgroundColor: shown === 'box' ? '#fff' : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={16} style={{ color: shown === 'box' ? '#000' : '#fff', textDecorationLine: shown === 'outline' ? 'underline' : 'none' }}>A</T>
        </Press>
        <Press onPress={() => setO({ ...o, align: aligns[(aligns.indexOf(o.align || 'center') + 1) % aligns.length] })} hitSlop={8} accessibilityLabel={t('alignWord')}
          style={{ width: 30, height: 30, justifyContent: 'center', gap: 4, alignItems: o.align === 'left' ? 'flex-start' : o.align === 'right' ? 'flex-end' : 'center' }}>
          {[22, 14, 22, 14].map((wid, i) => <View key={i} style={{ width: wid, height: 2, borderRadius: 1, backgroundColor: '#fff' }} />)}
        </Press>
        {moves ? <Press onPress={() => { setColors(false); setMoving(!moving); }} hitSlop={8} accessibilityLabel={t('textMotion')}><Icon name="sparkles" size={24} color={moving || o.move ? look.brandOver : '#fff'} /></Press> : null}
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          <Press onPress={() => onDone(o)} hitSlop={10}><T weight="bold" size={17} style={{ color: '#fff' }}>{t('done')}</T></Press>
        </View>
      </View>

      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
        {/* Size: a thin wedge on the side, like Instagram's. It lies over the page, so the words are in the very middle of it. */}
        <View ref={barView} onLayout={() => barView.current?.measure((_x: number, _y: number, _w: number, hh: number, _px: number, py: number) => { bar.current = { top: py, height: hh || 1 }; })}
          onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
          onResponderGrant={(e) => setSize(e.nativeEvent.pageY)} onResponderMove={(e) => setSize(e.nativeEvent.pageY)}
          style={{ position: 'absolute', left: 6, zIndex: 1, width: 36, height: 220, alignItems: 'center' }} accessibilityLabel={t('textSize')}>
          <View style={{ width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderTopWidth: 220, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: 'rgba(255,255,255,0.45)' }} />
          <View pointerEvents="none" style={{ position: 'absolute', top: (1 - (o.size - 14) / 66) * 220 - 9, width: 18, height: 18, borderRadius: 9, backgroundColor: '#fff' }} />
        </View>
        {/* A tap around the words puts them on, like Instagram's. */}
        <Pressable onPress={() => onDone(o)} style={{ flex: 1, alignSelf: 'stretch', justifyContent: 'center', alignItems: o.align === 'left' ? 'flex-start' : o.align === 'right' ? 'flex-end' : 'center', paddingHorizontal: 46 }}>
          <OverlayText o={{ ...o, size: o.size * k }} input={(style) => (
            <TextInput autoFocus value={o.text} onChangeText={(text) => setO((v) => ({ ...v, text }))} multiline maxLength={200} placeholder={t('typeSomething')} placeholderTextColor="rgba(255,255,255,0.6)"
              style={[style, { minWidth: 40, maxWidth: '100%', writingDirection: 'auto' }] as any} />
          )} />
        </Pressable>
      </View>

      <View style={{ paddingBottom: 12, gap: 10 }}>
        {moving ? (
          <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 16, alignItems: 'center' }}>
            {MOVES.map((m) => { const on = (o.move || '') === m.key; return (
              <Press key={m.key || 'none'} onPress={() => setO({ ...o, move: m.key || undefined })} style={{ minWidth: 74, height: 74, borderRadius: 12, borderWidth: 1.5, borderColor: on ? look.brandOver : 'rgba(255,255,255,0.4)', backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8 }}>
                <MovingWords o={{ ...NEW_WORDS, text: 'Aa', size: 20, color: '#ffffff', style: 'plain', move: m.key || undefined }} run={on} />
                <T weight="bold" size={11} style={{ color: '#fff' }}>{t(m.word)}</T>
              </Press>
            ); })}
          </ScrollView>
        ) : colors ? (
          <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 16, alignItems: 'center' }}>
            {OVERLAY_COLORS.map((c) => (
              <Press key={c} onPress={() => setO({ ...o, color: c })} accessibilityLabel={c} style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c, borderWidth: o.color === c ? 3 : 2, borderColor: '#fff' }}><View /></Press>
            ))}
          </ScrollView>
        ) : (
          <>
            <T weight="bold" size={13} style={{ color: '#fff', textAlign: 'center' }}>{fontName ? t(fontName.word) : ''}</T>
            <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 16, flexGrow: 1, justifyContent: 'center' }}>
              {FONT_STYLES.filter((f) => STORY_FONTS.includes(f.key)).map((f) => {
                const on = (o.font || 'modern') === f.key;
                return (
                  <Press key={f.key} onPress={() => setO(inFont(o, f.key))} accessibilityLabel={t(f.word)}
                    style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: '#fff', backgroundColor: on ? '#fff' : 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                    <OverlayText flat o={{ ...NEW_WORDS, text: 'Aa', size: 17, font: f.key, color: on ? '#000' : '#fff', style: 'plain' }} />
                  </Press>
                );
              })}
            </ScrollView>
          </>
        )}
      </View>
    </KeyboardSpace>
  );
}

export type StickerKind = 'add' | 'mention' | 'poll' | 'quiz' | 'slider' | 'question' | 'link' | 'hashtag' | 'place' | 'countdown';

/** The stickers sheet, like Instagram's: a search, the kinds to fill in, then the iPhone's own emoji
 *  (every one, in its keyboard's groups, with the ones you used last first). */
export function StickerSheet({ visible, onClose, onPick, onEmoji, onPhoto, plain }: { /** In a chat it goes as a picture: only the ones that need no tap. */ plain?: boolean; visible: boolean; onClose: () => void; onPick: (kind: StickerKind) => void; onEmoji: (emoji: string) => void; onPhoto: () => void }) {
  const { t, colors, font, rtl } = useSettings();
  const [q, setQ] = useState('');
  const [recent, setRecent] = useState<string[]>(() => { try { return JSON.parse(readNow(RECENT_EMOJI) || '[]'); } catch { return []; } });
  const [group, setGroup] = useState(() => (recent.length ? 'recent' : 'people'));
  const [shown, setShown] = useState(96);
  // The rest of the emoji come in once the sheet has finished sliding up (so the slide stays smooth).
  useEffect(() => { setShown(48); const id = setTimeout(() => setShown(10000), visible ? 420 : 60); return () => clearTimeout(id); }, [group, visible]);
  useEffect(() => { if (!visible) setQ(''); }, [visible]);
  const pickEmoji = (e: string) => {
    const next = [e, ...recent.filter((x) => x !== e)].slice(0, 32);
    setRecent(next);
    Storage.setItem(RECENT_EMOJI, JSON.stringify(next)).catch(() => {});
    onEmoji(e);
  };
  const term = q.trim().toLowerCase();
  const list = term
    ? EMOJI_GROUPS.flatMap((g) => g.emoji.filter((e, i) => e === term || g.names[i].includes(term) || fold(g.namesAr[i]).includes(fold(term)))).slice(0, 160)
    : group === 'recent' ? recent : EMOJI_GROUPS.find((g) => g.key === group)?.emoji || [];
  const groupName = group === 'recent' ? t('recentlyUsed') : (() => { const g = EMOJI_GROUPS.find((x) => x.key === group); return g ? t(g.word) : ''; })();
  const tabs: { key: string; icon: any }[] = [...(recent.length ? [{ key: 'recent', icon: 'time-outline' }] : []), ...EMOJI_GROUPS.map((g) => ({ key: g.key, icon: g.icon }))];
  const chips: { kind: StickerKind | 'photo'; icon: any; label: string; color: string }[] = [
    { kind: 'place', icon: 'location', label: t('placeWord'), color: '#8a3ab9' },
    { kind: 'mention', icon: 'at', label: t('mentionWord'), color: '#c2399b' },
    { kind: 'photo', icon: 'image', label: t('onePhoto'), color: '#1fa855' },
    { kind: 'add', icon: 'camera', label: t('addYours'), color: '#b34fd8' },
    { kind: 'poll', icon: 'stats-chart', label: t('pollWord'), color: colors.text },
    { kind: 'quiz', icon: 'school', label: t('quizWord'), color: '#5b51d8' },
    { kind: 'slider', icon: 'happy', label: t('sliderWord'), color: colors.text },
    { kind: 'question', icon: 'help-circle', label: t('questionsWord'), color: '#b34fd8' },
    { kind: 'countdown', icon: 'timer-outline', label: t('countdownWord'), color: '#f2762e' },
    { kind: 'link', icon: 'link', label: t('linkWord'), color: '#2f6fde' },
    { kind: 'hashtag', icon: 'pricetag', label: '#' + t('hashtagWord'), color: '#f2762e' },
  ];
  const offered = plain ? chips.filter((c) => ['place', 'mention', 'photo', 'hashtag'].includes(c.kind)) : chips;
  const header = (
    <View style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6, gap: 10 }}>
      <View style={{ height: 38, borderRadius: 19, backgroundColor: colors.dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)', flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10 }}>
        <Icon name="search" size={17} color={colors.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder={t('searchEmoji')} placeholderTextColor={colors.muted} autoCorrect={false} autoCapitalize="none"
          style={{ flex: 1, color: colors.text, ...font.regular, fontSize: 15, textAlign: rtl ? 'right' : 'left' }} />
        {q ? <Press onPress={() => setQ('')} hitSlop={8} accessibilityLabel={t('closeWord')}><Icon name="close-circle" size={17} color={colors.muted} /></Press> : null}
      </View>
      {!term ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {tabs.map((x) => (
            <Press key={x.key} onPress={() => setGroup(x.key)} hitSlop={4} scaleTo={0.85} accessibilityLabel={x.key}
              style={{ width: 34, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: group === x.key ? (colors.dark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.08)') : 'transparent' }}>
              <Icon name={x.icon} size={19} color={group === x.key ? colors.text : colors.muted} />
            </Press>
          ))}
        </View>
      ) : null}
    </View>
  );
  return (
    <DragSheet visible={visible} onClose={onClose} header={header}>
      <View style={{ paddingHorizontal: 12, paddingBottom: 20, gap: 16 }}>
        {!term ? (
          // Like Instagram's: a chip for each kind, wrapping in rows.
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, paddingTop: 4 }}>
            {offered.map((c) => (
              <Press key={c.kind} onPress={() => (c.kind === 'photo' ? onPhoto() : onPick(c.kind))} scaleTo={0.94} accessibilityLabel={c.label}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)' }}>
                <Icon name={c.icon} size={16} color={c.color} />
                <T weight="bold" size={14} style={{ color: c.color }}>{c.label}</T>
              </Press>
            ))}
          </View>
        ) : null}
        <View style={{ gap: 6 }}>
          {!term ? <T muted weight="bold" size={13} style={{ paddingHorizontal: 6, textAlign: rtl ? 'right' : 'left' }}>{groupName}</T> : null}
          {term && !list.length ? <T muted size={14} style={{ textAlign: 'center', paddingVertical: 20 }}>{t('noEmojiFound')}</T> : null}
          {/* Plain text cells (hundreds of them), drawn by the phone's own emoji font. */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {list.slice(0, shown).map((e, i) => (
              <Text key={e + i} onPress={() => pickEmoji(e)} allowFontScaling={false} accessibilityRole="button" accessibilityLabel={e}
                style={{ width: '12.5%', fontSize: 31, lineHeight: 44, textAlign: 'center' }}>{e}</Text>
            ))}
          </View>
        </View>
      </View>
    </DragSheet>
  );
}

type Person = { id: number; name: string; username: string; avatar: string };

/** Filling in a sticker, typed into the sticker itself; Done puts it on the story. */
export function StickerForm({ kind, start, k, face, onDone, onCancel }: {
  kind: StickerKind; start?: StorySticker | null; k: number; face?: { name: string; avatar?: string | null };
  onDone: (s: StorySticker) => void; onCancel: () => void;
}) {
  const { t, font, colors } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const at = { x: start?.x ?? 0.5, y: start?.y ?? 0.45, scale: start?.scale ?? 1 };
  const [question, setQuestion] = useState(start?.type === 'poll' || start?.type === 'quiz' || start?.type === 'slider' ? start.question : '');
  const [right, setRight] = useState(start?.type === 'quiz' ? start.answer || 0 : 0); const [emoji, setEmoji] = useState(start?.type === 'slider' ? start.emoji : '😍');
  const [options, setOptions] = useState<string[]>(start?.type === 'poll' || start?.type === 'quiz' ? start.options : ['', '']);
  const [prompt, setPrompt] = useState(start?.type === 'question' || start?.type === 'add' ? start.prompt : kind === 'add' ? '' : t('askMeQuestion'));
  const [word, setWord] = useState(start?.type === 'mention' ? start.username : start?.type === 'hashtag' ? start.tag : start?.type === 'place' ? start.place : start?.type === 'link' ? start.url : '');
  const [label, setLabel] = useState(start?.type === 'link' ? start.label || '' : '');
  const [when, setWhen] = useState<Date | null>(start?.type === 'countdown' ? new Date(start.at) : null);
  const [title, setTitle] = useState(start?.type === 'countdown' ? start.title : '');
  const [people, setPeople] = useState<Person[]>([]);
  const [picked, setPicked] = useState<Person | null>(null);

  // People to mention: who you follow first, then anyone by name.
  useEffect(() => {
    if (kind !== 'mention' || !account.token) return;
    const q = word.replace(/^@/, '').trim();
    // The people the phone already knows show at once; the server's answer fills in behind.
    const near = findPeopleLocal(q, 12).filter((p) => p.username);
    if (near.length) setPeople(near);
    const id = setTimeout(() => {
      (q ? api<any>('/api/app/w/search?q=' + encodeURIComponent('@' + q), { token: account.token }) : api<any>(`/api/app/people/${account.listener?.id}/following`, { token: account.token }))
        .then((r) => { const got = (r.people || []).filter((p: Person) => p.username); rememberPeople(got.slice(0, 40)); const have = new Set(got.map((p: Person) => p.id)); setPeople([...got, ...near.filter((p) => !have.has(p.id))].slice(0, 12)); }).catch(() => { if (!near.length) setPeople([]); });
    }, 220);
    return () => clearTimeout(id);
  }, [word, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const done = () => {
    if (kind === 'poll') {
      const list = options.map((o) => o.trim()).map((o, i) => o || (i === 0 ? t('yesWord') : i === 1 ? t('noWord') : '')).filter(Boolean);
      onDone({ ...at, type: 'poll', question: question.trim(), options: list.slice(0, 4) });
    } else if (kind === 'quiz') {
      const kept = options.map((o, i) => ({ o: o.trim(), i })).filter((x) => x.o);
      if (!question.trim() || kept.length < 2) return onCancel();
      onDone({ ...at, type: 'quiz', question: question.trim(), options: kept.map((x) => x.o), answer: Math.max(0, kept.findIndex((x) => x.i === right)) });
    } else if (kind === 'slider') onDone({ ...at, type: 'slider', question: question.trim(), emoji });
    else if (kind === 'countdown') {
      if (!when) return;
      onDone({ ...at, type: 'countdown', title: title.trim(), at: when.toISOString() });
    } else if (kind === 'add') {
      if (!prompt.trim()) return onCancel();
      onDone({ ...at, type: 'add', prompt: prompt.trim() });
    } else if (kind === 'question') onDone({ ...at, type: 'question', prompt: prompt.trim() || t('askMeQuestion') });
    else if (kind === 'mention') {
      const name = (picked?.username || word).replace(/^@/, '').trim();
      if (!name) return onCancel();
      onDone({ ...at, type: 'mention', username: name, id: picked?.id });
    } else if (kind === 'link') {
      const url = /^https?:\/\//i.test(word.trim()) ? word.trim() : word.trim() ? 'https://' + word.trim() : '';
      if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(url)) return onCancel();
      onDone({ ...at, type: 'link', url, label: label.trim() || undefined });
    } else if (kind === 'hashtag') {
      const tag = word.replace(/^#/, '').replace(/\s+/g, '');
      if (!tag) return onCancel();
      onDone({ ...at, type: 'hashtag', tag });
    } else {
      if (!word.trim()) return onCancel();
      onDone({ ...at, type: 'place', place: word.trim() });
    }
  };

  const f = (n: number) => n * k;
  const pillInput = (prefix: string, color: string, placeholder: string, icon?: 'location' | 'link') => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#fff', borderRadius: f(10), paddingHorizontal: f(12), paddingVertical: f(6), minWidth: 140 }}>
      {icon ? <Icon name={icon} size={f(20)} color={color} /> : <T style={{ ...font.bold, fontSize: f(21), color }}>{prefix}</T>}
      <TextInput autoFocus value={word} onChangeText={(v) => { setWord(v); setPicked(null); }} placeholder={placeholder} placeholderTextColor="#c7c7c7" autoCapitalize="none" autoCorrect={false}
        keyboardType={icon === 'link' ? 'url' : 'default'} returnKeyType="done" onSubmitEditing={done}
        style={{ ...font.bold, fontSize: f(21), color, minWidth: 80, maxWidth: 260, paddingVertical: 2, textTransform: icon === 'link' ? 'none' : 'uppercase' } as any} />
    </View>
  );
  const card = { width: f(270), borderRadius: f(18), backgroundColor: '#fff', padding: f(12), gap: f(8) };
  return (
    <KeyboardSpace style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
        <Press onPress={onCancel} hitSlop={10}><T size={16} style={{ color: '#fff' }}>{t('cancel')}</T></Press>
        <Press onPress={done} hitSlop={10}><T weight="bold" size={17} style={{ color: '#fff' }}>{t('done')}</T></Press>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 24, gap: 14 }}>
        {kind === 'poll' ? (
          <View style={card}>
            <TextInput autoFocus value={question} onChangeText={setQuestion} placeholder={t('askAQuestion')} placeholderTextColor="#b9b9b9" maxLength={120} multiline
              style={{ ...font.bold, fontSize: f(18), color: '#111', textAlign: 'center', paddingVertical: 4 }} />
            {options.map((o, i) => (
              <View key={i} style={{ height: f(44), borderRadius: f(12), backgroundColor: '#f1f1f1', flexDirection: 'row', alignItems: 'center', paddingHorizontal: f(12) }}>
                <TextInput value={o} onChangeText={(v) => setOptions(options.map((x, j) => (j === i ? v : x)))} maxLength={40}
                  placeholder={i === 0 ? t('yesWord') : i === 1 ? t('noWord') : t('optionN', { n: i + 1 })} placeholderTextColor="#9b9b9b"
                  style={{ flex: 1, ...font.bold, fontSize: f(16), color: '#111', textAlign: 'center' }} />
                {i > 1 ? <Press onPress={() => setOptions(options.filter((_, j) => j !== i))} hitSlop={8} accessibilityLabel={t('remove')}><Icon name="close-circle" size={18} color="#9b9b9b" /></Press> : null}
              </View>
            ))}
            {options.length < 4 ? (
              <Press onPress={() => setOptions([...options, ''])} style={{ height: f(38), alignItems: 'center', justifyContent: 'center' }}>
                <T weight="bold" size={14} style={{ color: '#111' }}>+ {t('addOption')}</T>
              </Press>
            ) : null}
          </View>
        ) : kind === 'quiz' ? (
          <View style={{ ...card, padding: 0, overflow: 'hidden' }}>
            <LinearGradient colors={['#5b51d8', '#833ab4']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: f(13) }}><TextInput autoFocus value={question} onChangeText={setQuestion} placeholder={t('askAQuestion')} placeholderTextColor="rgba(255,255,255,0.65)" maxLength={120} multiline style={{ ...font.bold, fontSize: f(18), color: '#fff', textAlign: 'center' }} /></LinearGradient>
            <View style={{ padding: f(11), gap: f(8) }}>
              {options.map((o, i) => (
                <View key={i} style={{ height: f(44), borderRadius: f(22), borderWidth: 1.5, borderColor: right === i ? '#1fbf4f' : '#dcdce2', flexDirection: 'row', alignItems: 'center', gap: f(8), paddingHorizontal: f(8) }}>
                  <Press onPress={() => setRight(i)} hitSlop={6} accessibilityLabel={t('rightAnswer')} style={{ width: f(28), height: f(28), borderRadius: f(14), backgroundColor: right === i ? '#1fbf4f' : '#f0eef9', alignItems: 'center', justifyContent: 'center' }}>{right === i ? <Icon name="checkmark" size={f(17)} color="#fff" /> : <T weight="bold" size={f(12)} style={{ color: '#5b51d8' }}>{'ABCD'[i]}</T>}</Press>
                  <TextInput value={o} onChangeText={(v) => setOptions(options.map((x, j) => (j === i ? v : x)))} maxLength={40} placeholder={t('optionN', { n: i + 1 })} placeholderTextColor="#9b9b9b" style={{ flex: 1, minWidth: 0, ...font.bold, fontSize: f(15), color: '#111' }} />
                  {i > 1 ? <Press onPress={() => { setOptions(options.filter((_, j) => j !== i)); if (right >= i) setRight(Math.max(0, right - 1)); }} hitSlop={8} accessibilityLabel={t('remove')}><Icon name="close-circle" size={18} color="#9b9b9b" /></Press> : null}
                </View>
              ))}
              {options.length < 4 ? <Press onPress={() => setOptions([...options, ''])} style={{ height: f(34), alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={14} style={{ color: '#5b51d8' }}>+ {t('addOption')}</T></Press> : null}
              <T size={12} style={{ color: '#8e8e8e', textAlign: 'center' }}>{t('pickRight')}</T>
            </View>
          </View>
        ) : kind === 'slider' ? (
          <>
            <View style={{ ...card, alignItems: 'center' }}>
              <TextInput autoFocus value={question} onChangeText={setQuestion} placeholder={t('askAQuestion')} placeholderTextColor="#b9b9b9" maxLength={120} multiline style={{ ...font.bold, fontSize: f(18), color: '#111', textAlign: 'center', alignSelf: 'stretch' }} />
              <View style={{ alignSelf: 'stretch', height: f(46), justifyContent: 'center' }}><View style={{ height: f(9), borderRadius: 5, backgroundColor: '#ececf0' }} /><T style={{ position: 'absolute', left: f(20), fontSize: f(28), lineHeight: f(36) }}>{emoji}</T></View>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, paddingHorizontal: 20 }}>{['😍', '🔥', '😂', '😮', '😡', '💔', '👏', '🥶', '😴', '🎧', '🚗', '🤍'].map((e) => <Press key={e} onPress={() => setEmoji(e)} scaleTo={0.85} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: emoji === e ? 'rgba(255,255,255,0.3)' : 'transparent', alignItems: 'center', justifyContent: 'center' }}><T style={{ fontSize: 28, lineHeight: 36 }}>{e}</T></Press>)}</View>
          </>
        ) : kind === 'countdown' ? (
          <View style={{ width: '100%', alignItems: 'center', gap: 16 }}>
            <LinearGradient colors={[...STORY_GRADIENT]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: f(260), borderRadius: f(18), padding: f(14) }}>
              <TextInput autoFocus value={title} onChangeText={setTitle} placeholder={t('countdownName')} placeholderTextColor="rgba(255,255,255,0.7)" maxLength={60}
                style={{ ...font.bold, fontSize: f(17), color: '#fff', textAlign: 'center' }} />
            </LinearGradient>
            <View style={{ width: '100%', paddingHorizontal: 12, borderRadius: 16, backgroundColor: colors.bg, paddingVertical: 10 }}>
              <WhenPicker value={when} onPick={setWhen} />
            </View>
          </View>
        ) : kind === 'add' ? (
          <View style={{ width: f(230), borderRadius: f(18), backgroundColor: '#fff', padding: f(14), paddingTop: f(24), alignItems: 'center', gap: f(10) }}>
            <TextInput autoFocus value={prompt} onChangeText={setPrompt} placeholder={t('addYoursHint')} placeholderTextColor="#b9b9b9" maxLength={80} multiline style={{ ...font.bold, fontSize: f(18), color: '#111', textAlign: 'center', alignSelf: 'stretch' }} />
            <View style={{ alignSelf: 'stretch', borderRadius: f(10), backgroundColor: '#efefef', paddingVertical: f(9), alignItems: 'center' }}><T weight="bold" size={f(14)} style={{ color: '#111' }}>{t('addYours')}</T></View>
          </View>
        ) : kind === 'question' ? (
          <View style={{ width: f(260), alignItems: 'center' }}>
            <View style={{ width: '100%', borderRadius: f(18), backgroundColor: '#fff', overflow: 'hidden' }}>
              <LinearGradient colors={[...STORY_GRADIENT]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: f(30), paddingBottom: f(14), paddingHorizontal: f(16) }}>
                <TextInput autoFocus value={prompt} onChangeText={setPrompt} selectTextOnFocus maxLength={120} multiline style={{ ...font.bold, fontSize: f(18), color: '#fff', textAlign: 'center' }} />
              </LinearGradient>
              <View style={{ margin: f(10), borderRadius: f(10), backgroundColor: '#efefef', paddingVertical: f(11), alignItems: 'center' }}>
                <T size={f(14)} style={{ color: '#8e8e8e' }}>{t('viewersRespondHere')}</T>
              </View>
            </View>
            {face ? <View style={{ position: 'absolute', top: -f(20), borderRadius: f(24), borderWidth: 3, borderColor: '#fff' }}><Avatar name={face.name} uri={face.avatar || undefined} size={f(38)} /></View> : null}
          </View>
        ) : kind === 'mention' ? (
          <>
            {pillInput('@', '#c2399b', t('usernameWord'))}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, paddingHorizontal: 16 }}>
              {people.map((p) => (
                <Press key={p.id} onPress={() => { setPicked(p); setWord(p.username); }} scaleTo={0.94} style={{ alignItems: 'center', width: 72, gap: 4, opacity: picked && picked.id !== p.id ? 0.5 : 1 }}>
                  <Avatar name={p.name} uri={p.avatar || undefined} size={52} />
                  <T size={11} numberOfLines={1} style={{ color: '#fff' }}>{p.username}</T>
                </Press>
              ))}
            </View>
          </>
        ) : kind === 'link' ? (
          <>
            {pillInput('', '#2f6fde', 'https://', 'link')}
            <TextInput value={label} onChangeText={setLabel} placeholder={t('linkLabelHint')} placeholderTextColor="rgba(255,255,255,0.6)" maxLength={40}
              style={{ color: '#fff', ...font.regular, fontSize: 15, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.4)', minWidth: 220, textAlign: 'center', paddingVertical: 6 }} />
          </>
        ) : kind === 'hashtag' ? pillInput('#', '#f2762e', t('hashtagWord'))
          : pillInput('', '#8a3ab9', t('placeWord'), 'location')}
      </ScrollView>
    </KeyboardSpace>
  );
}
