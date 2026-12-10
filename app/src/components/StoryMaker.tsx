// The story maker's tools, like Instagram's: the text tool (styles, colours, size, alignment, a
// background), the stickers tray, and the forms for a poll, a question, a mention, a link, a
// hashtag or a place (typed straight into the sticker itself).
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import type { Overlay } from '../lib/waveDraft';
import { StickerLook, STORY_GRADIENT, type StorySticker } from './StoryLayers';
import { FONT_STYLES, OVERLAY_COLORS, OverlayText } from './WaveOverlays';
import { Avatar, Icon, Press, T } from './ui';

export const NEW_WORDS: Overlay = { text: '', x: 0.5, y: 0.42, color: '#ffffff', style: 'plain', size: 30, font: 'modern', align: 'center' };
export const STORY_EMOJIS = ['😂', '😍', '🔥', '❤️', '😭', '🥹', '😎', '🤩', '🥳', '😴', '🤯', '😮', '👏', '🙌', '💯', '✨', '🎶', '🎧', '🎤', '🎸', '🌙', '☀️', '🌸', '🍿', '☕️', '🎉', '💜', '👀', '🫶', '🤍', '⭐️', '🌊'];

/** Writing on a story. Tap Done (or outside) to put it on; empty text takes it off. */
export function StoryTextTool({ start, k, onDone }: { start: Overlay; k: number; onDone: (o: Overlay) => void }) {
  const { t, lang } = useSettings();
  const insets = useSafeAreaInsets();
  const [o, setO] = useState<Overlay>({ ...NEW_WORDS, ...start });
  const [colors, setColors] = useState(false);
  const styles: Overlay['style'][] = ['plain', 'box', 'outline'];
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
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)' }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <View style={{ flex: 1 }} />
        <Press onPress={() => setColors(!colors)} hitSlop={8} accessibilityLabel={t('colourWord')}>
          <LinearGradient colors={['#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#af52de']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: o.color, borderWidth: 1, borderColor: '#fff' }} />
          </LinearGradient>
        </Press>
        <Press onPress={() => setO({ ...o, style: styles[(styles.indexOf(o.style) + 1) % styles.length] })} hitSlop={8} accessibilityLabel={t('textBackground')}
          style={{ width: 32, height: 30, borderRadius: 7, borderWidth: 1.5, borderColor: '#fff', backgroundColor: o.style === 'box' ? '#fff' : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={16} style={{ color: o.style === 'box' ? '#000' : '#fff', textDecorationLine: o.style === 'outline' ? 'underline' : 'none' }}>A</T>
        </Press>
        <Press onPress={() => setO({ ...o, align: aligns[(aligns.indexOf(o.align || 'center') + 1) % aligns.length] })} hitSlop={8} accessibilityLabel={t('alignWord')}
          style={{ width: 30, height: 30, justifyContent: 'center', gap: 4, alignItems: o.align === 'left' ? 'flex-start' : o.align === 'right' ? 'flex-end' : 'center' }}>
          {[22, 14, 22, 14].map((wid, i) => <View key={i} style={{ width: wid, height: 2, borderRadius: 1, backgroundColor: '#fff' }} />)}
        </Press>
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          <Press onPress={() => onDone(o)} hitSlop={10}><T weight="bold" size={17} style={{ color: '#fff' }}>{t('done')}</T></Press>
        </View>
      </View>

      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
        {/* Size: a thin wedge on the side, like Instagram's. */}
        <View ref={barView} onLayout={() => barView.current?.measure((_x: number, _y: number, _w: number, hh: number, _px: number, py: number) => { bar.current = { top: py, height: hh || 1 }; })}
          onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
          onResponderGrant={(e) => setSize(e.nativeEvent.pageY)} onResponderMove={(e) => setSize(e.nativeEvent.pageY)}
          style={{ width: 36, height: 220, marginLeft: 6, alignItems: 'center' }} accessibilityLabel={t('textSize')}>
          <View style={{ width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderTopWidth: 220, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: 'rgba(255,255,255,0.45)' }} />
          <View pointerEvents="none" style={{ position: 'absolute', top: (1 - (o.size - 14) / 66) * 220 - 9, width: 18, height: 18, borderRadius: 9, backgroundColor: '#fff' }} />
        </View>
        <View style={{ flex: 1, alignItems: o.align === 'left' ? 'flex-start' : o.align === 'right' ? 'flex-end' : 'center', paddingHorizontal: 18 }}>
          <OverlayText o={{ ...o, size: o.size * k }} input={(style) => (
            <TextInput autoFocus value={o.text} onChangeText={(text) => setO((v) => ({ ...v, text }))} multiline maxLength={200} placeholder={t('typeSomething')} placeholderTextColor="rgba(255,255,255,0.6)"
              style={[style, { minWidth: 40, maxWidth: '100%', writingDirection: 'auto' }] as any} />
          )} />
        </View>
      </View>

      <View style={{ paddingBottom: 12, gap: 10 }}>
        {colors ? (
          <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 16, alignItems: 'center' }}>
            {OVERLAY_COLORS.map((c) => (
              <Press key={c} onPress={() => setO({ ...o, color: c })} accessibilityLabel={c} style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c, borderWidth: o.color === c ? 3 : 2, borderColor: '#fff' }}><View /></Press>
            ))}
          </ScrollView>
        ) : (
          <>
            <T weight="bold" size={13} style={{ color: '#fff', textAlign: 'center' }}>{fontName ? (lang === 'ar' ? fontName.ar : fontName.en) : ''}</T>
            <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 16 }}>
              {FONT_STYLES.map((f) => {
                const on = (o.font || 'modern') === f.key;
                return (
                  <Press key={f.key} onPress={() => setO({ ...o, font: f.key })} accessibilityLabel={lang === 'ar' ? f.ar : f.en}
                    style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: '#fff', backgroundColor: on ? '#fff' : 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                    <OverlayText o={{ ...NEW_WORDS, text: 'Aa', size: 17, font: f.key, color: on ? '#000' : '#fff', style: 'plain' }} />
                  </Press>
                );
              })}
            </ScrollView>
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

export type StickerKind = 'mention' | 'poll' | 'question' | 'link' | 'hashtag' | 'place';

/** The stickers tray: the kinds to fill in, then emoji to drop straight on. */
export function StickerTray({ onPick, onEmoji }: { onPick: (kind: StickerKind) => void; onEmoji: (emoji: string) => void }) {
  const { t, colors } = useSettings();
  const samples: [StickerKind, StorySticker][] = [
    ['mention', { type: 'mention', username: t('mentionWord'), x: 0, y: 0 }],
    ['poll', { type: 'poll', question: '', options: [t('pollWord')], x: 0, y: 0 }],
    ['question', { type: 'hashtag', tag: t('questionsWord'), x: 0, y: 0 }],
    ['link', { type: 'link', url: '', label: t('linkWord'), x: 0, y: 0 }],
    ['hashtag', { type: 'hashtag', tag: t('hashtagWord'), x: 0, y: 0 }],
    ['place', { type: 'place', place: t('placeWord'), x: 0, y: 0 }],
  ];
  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 20, gap: 18 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 }}>
        {samples.map(([kind, s]) => (
          <Press key={kind} onPress={() => onPick(kind)} scaleTo={0.94} accessibilityLabel={kind}
            style={{ minWidth: 104, height: 52, borderRadius: 14, backgroundColor: colors.dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
            {kind === 'poll' ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#fff', borderRadius: 9, paddingHorizontal: 10, paddingVertical: 6 }}>
                <Icon name="stats-chart" size={15} color="#ee5a6f" />
                <T weight="bold" size={14} style={{ color: '#ee5a6f' }}>{t('pollWord').toUpperCase()}</T>
              </View>
            ) : kind === 'question' ? (
              <LinearGradient colors={[...STORY_GRADIENT]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 9, paddingHorizontal: 10, paddingVertical: 6 }}>
                <T weight="bold" size={14} style={{ color: '#fff' }}>{t('questionsWord').toUpperCase()}</T>
              </LinearGradient>
            ) : <View pointerEvents="none"><StickerLook s={s} k={0.68} /></View>}
          </Press>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
        {STORY_EMOJIS.map((e) => (
          <Press key={e} onPress={() => onEmoji(e)} scaleTo={0.85} accessibilityLabel={e} style={{ width: 46, height: 46, alignItems: 'center', justifyContent: 'center' }}>
            <T size={32}>{e}</T>
          </Press>
        ))}
      </View>
    </View>
  );
}

type Person = { id: number; name: string; username: string; avatar: string };

/** Filling in a sticker, typed into the sticker itself; Done puts it on the story. */
export function StickerForm({ kind, start, k, face, onDone, onCancel }: {
  kind: StickerKind; start?: StorySticker | null; k: number; face?: { name: string; avatar?: string | null };
  onDone: (s: StorySticker) => void; onCancel: () => void;
}) {
  const { t, font } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const at = { x: start?.x ?? 0.5, y: start?.y ?? 0.45, scale: start?.scale ?? 1 };
  const [question, setQuestion] = useState(start?.type === 'poll' ? start.question : '');
  const [options, setOptions] = useState<string[]>(start?.type === 'poll' ? start.options : ['', '']);
  const [prompt, setPrompt] = useState(start?.type === 'question' ? start.prompt : t('askMeQuestion'));
  const [word, setWord] = useState(start?.type === 'mention' ? start.username : start?.type === 'hashtag' ? start.tag : start?.type === 'place' ? start.place : start?.type === 'link' ? start.url : '');
  const [label, setLabel] = useState(start?.type === 'link' ? start.label || '' : '');
  const [people, setPeople] = useState<Person[]>([]);
  const [picked, setPicked] = useState<Person | null>(null);

  // People to mention: who you follow first, then anyone by name.
  useEffect(() => {
    if (kind !== 'mention' || !account.token) return;
    const q = word.replace(/^@/, '').trim();
    const id = setTimeout(() => {
      (q ? api<any>('/api/app/w/search?q=' + encodeURIComponent('@' + q), { token: account.token }) : api<any>(`/api/app/people/${account.listener?.id}/following`, { token: account.token }))
        .then((r) => setPeople((r.people || []).filter((p: Person) => p.username).slice(0, 12))).catch(() => setPeople([]));
    }, 220);
    return () => clearTimeout(id);
  }, [word, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const done = () => {
    if (kind === 'poll') {
      const list = options.map((o) => o.trim()).map((o, i) => o || (i === 0 ? t('yesWord') : i === 1 ? t('noWord') : '')).filter(Boolean);
      onDone({ ...at, type: 'poll', question: question.trim(), options: list.slice(0, 4) });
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
      {icon ? <Icon name={icon} size={f(20)} color={color} /> : <T style={{ fontFamily: font.bold, fontSize: f(21), color }}>{prefix}</T>}
      <TextInput autoFocus value={word} onChangeText={(v) => { setWord(v); setPicked(null); }} placeholder={placeholder} placeholderTextColor="#c7c7c7" autoCapitalize="none" autoCorrect={false}
        keyboardType={icon === 'link' ? 'url' : 'default'} returnKeyType="done" onSubmitEditing={done}
        style={{ fontFamily: font.bold, fontSize: f(21), color, minWidth: 80, maxWidth: 260, paddingVertical: 2, textTransform: icon === 'link' ? 'none' : 'uppercase' } as any} />
    </View>
  );
  const card = { width: f(270), borderRadius: f(18), backgroundColor: '#fff', padding: f(12), gap: f(8) };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
        <Press onPress={onCancel} hitSlop={10}><T size={16} style={{ color: '#fff' }}>{t('cancel')}</T></Press>
        <Press onPress={done} hitSlop={10}><T weight="bold" size={17} style={{ color: '#fff' }}>{t('done')}</T></Press>
      </View>
      <ScrollView keyboardShouldPersistTaps="always" contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 24, gap: 14 }}>
        {kind === 'poll' ? (
          <View style={card}>
            <TextInput autoFocus value={question} onChangeText={setQuestion} placeholder={t('askAQuestion')} placeholderTextColor="#b9b9b9" maxLength={120} multiline
              style={{ fontFamily: font.bold, fontSize: f(18), color: '#111', textAlign: 'center', paddingVertical: 4 }} />
            {options.map((o, i) => (
              <View key={i} style={{ height: f(44), borderRadius: f(12), backgroundColor: '#f1f1f1', flexDirection: 'row', alignItems: 'center', paddingHorizontal: f(12) }}>
                <TextInput value={o} onChangeText={(v) => setOptions(options.map((x, j) => (j === i ? v : x)))} maxLength={40}
                  placeholder={i === 0 ? t('yesWord') : i === 1 ? t('noWord') : t('optionN', { n: i + 1 })} placeholderTextColor="#9b9b9b"
                  style={{ flex: 1, fontFamily: font.bold, fontSize: f(16), color: '#111', textAlign: 'center' }} />
                {i > 1 ? <Press onPress={() => setOptions(options.filter((_, j) => j !== i))} hitSlop={8} accessibilityLabel={t('remove')}><Icon name="close-circle" size={18} color="#9b9b9b" /></Press> : null}
              </View>
            ))}
            {options.length < 4 ? (
              <Press onPress={() => setOptions([...options, ''])} style={{ height: f(38), alignItems: 'center', justifyContent: 'center' }}>
                <T weight="bold" size={14} style={{ color: '#ee5a6f' }}>+ {t('addOption')}</T>
              </Press>
            ) : null}
          </View>
        ) : kind === 'question' ? (
          <View style={{ width: f(260), alignItems: 'center' }}>
            <View style={{ width: '100%', borderRadius: f(18), backgroundColor: '#fff', overflow: 'hidden' }}>
              <LinearGradient colors={[...STORY_GRADIENT]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: f(30), paddingBottom: f(14), paddingHorizontal: f(16) }}>
                <TextInput autoFocus value={prompt} onChangeText={setPrompt} selectTextOnFocus maxLength={120} multiline style={{ fontFamily: font.bold, fontSize: f(18), color: '#fff', textAlign: 'center' }} />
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
              style={{ color: '#fff', fontFamily: font.regular, fontSize: 15, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.4)', minWidth: 220, textAlign: 'center', paddingVertical: 6 }} />
          </>
        ) : kind === 'hashtag' ? pillInput('#', '#f2762e', t('hashtagWord'))
          : pillInput('', '#8a3ab9', t('placeWord'), 'location')}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
