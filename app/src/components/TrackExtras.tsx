// LuKa Studio › a song: its words, the story behind it, its mood, early access for followers,
// where listeners stop it, and its smart link.
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Share, TextInput, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { MOODS, moodEmoji } from '../lib/extras';
import { usePlayer, useProgress } from '../lib/player';
import { useSettings } from '../lib/settings';
import { GlassText, Press, T } from './ui';

type Info = { lyrics: string; story: string; mood: string; earlyUntil: string | null; drops: number[] };

export function TrackExtras({ id }: { id: number }) {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [info, setInfo] = useState<Info | null>(null);
  const [lyrics, setLyrics] = useState('');
  const [story, setStory] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Info>(`/api/app/x/studio/track/${id}`, { token: account.token }).then((d) => { setInfo(d); setLyrics(d.lyrics); setStory(d.story); }).catch(() => {});
  }, [id, account.token]);

  const patch = async (body: object) => {
    setBusy(true);
    try { await api(`/api/app/x/studio/track/${id}`, { method: 'PATCH', body, token: account.token }); return true; }
    catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); return false; }
    finally { setBusy(false); }
  };
  if (!info) return null;

  const card = { borderRadius: 16, backgroundColor: colors.raised, padding: 16, gap: 10 };
  const box = { minHeight: 110, padding: 12, borderRadius: 12, backgroundColor: colors.bg, color: colors.text, fontFamily: font.medium, fontSize: 15, textAlignVertical: 'top', writingDirection: 'auto' } as any;
  const earlyDays = info.earlyUntil ? Math.max(0, Math.ceil((new Date(info.earlyUntil).getTime() - Date.now()) / 864e5)) : 0;
  const total = info.drops.reduce((n, v) => n + v, 0);
  const top = Math.max(1, ...info.drops);
  const link = `https://app.lukahere.com/s/${id}`;

  return (
    <View style={{ gap: 14 }}>
      <View style={card}>
        <View style={{ flexDirection: dir, justifyContent: 'space-between', alignItems: 'center' }}>
          <T weight="bold" size={15}>{t('lyrics')} · {t('storyBehind')}</T>
          {dirty ? <GlassText label={t('save')} busy={busy} onPress={async () => { if (await patch({ lyrics, story })) setDirty(false); }} /> : null}
        </View>
        <TextInput value={lyrics} onChangeText={(v) => { setLyrics(v); setDirty(true); }} multiline maxLength={8000} placeholder={t('lyricsPlaceholder')} placeholderTextColor={colors.faint} style={box} />
        <TextInput value={story} onChangeText={(v) => { setStory(v); setDirty(true); }} multiline maxLength={2000} placeholder={t('storyPlaceholder')} placeholderTextColor={colors.faint} style={box} />
      </View>

      <View style={card}>
        <T weight="bold" size={15}>{t('moodLabel')}</T>
        <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 6 }}>
          {MOODS.map((m) => {
            const on = info.mood === m;
            return (
              <Press key={m} onPress={async () => { const mood = on ? '' : m; setInfo({ ...info, mood }); await patch({ mood }); }} scaleTo={0.95}
                style={{ paddingHorizontal: 12, height: 32, borderRadius: 16, justifyContent: 'center', borderWidth: 1, borderColor: on ? colors.text : colors.line, backgroundColor: on ? colors.solid : 'transparent' }}>
                <T size={13} style={{ color: on ? colors.solidText : colors.text }}>{moodEmoji[m]} {t(('mood_' + m) as any)}</T>
              </Press>
            );
          })}
        </View>
      </View>

      <View style={card}>
        <T weight="bold" size={15}>{t('earlyDays')}</T>
        <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 6 }}>
          {[0, 1, 3, 7].map((d) => {
            const on = (earlyDays ? [1, 3, 7].find((x) => earlyDays <= x) ?? 7 : 0) === d;
            return (
              <Press key={d} onPress={async () => { if (await patch({ early_days: d })) setInfo({ ...info, earlyUntil: d ? new Date(Date.now() + d * 864e5).toISOString() : null }); }} scaleTo={0.95}
                style={{ paddingHorizontal: 14, height: 32, borderRadius: 16, justifyContent: 'center', borderWidth: 1, borderColor: on ? colors.text : colors.line, backgroundColor: on ? colors.solid : 'transparent' }}>
                <T size={13} style={{ color: on ? colors.solidText : colors.text }}>{d ? t('daysN', { n: d }) : t('earlyOff')}</T>
              </Press>
            );
          })}
        </View>
      </View>

      <View style={card}>
        <T weight="bold" size={15}>{t('dropOff')}</T>
        <T muted size={12}>{t('dropHint')}</T>
        {total ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 80, direction: 'ltr' } as any}>
            {info.drops.map((n, i) => <View key={i} style={{ flex: 1, height: Math.max(3, (n / top) * 80), borderRadius: 3, backgroundColor: i === 10 ? colors.solid : colors.muted }} />)}
          </View>
        ) : <T muted size={13}>{t('nothingYet')}</T>}
        {total ? <T muted size={12}>{t('finishRate')}: {Math.round((100 * info.drops[10]) / total)}%</T> : null}
      </View>

      <View style={[card, { flexDirection: dir, alignItems: 'center' }]}>
        <View style={{ flex: 1, gap: 3 }}>
          <T weight="bold" size={15}>{t('smartLink')}</T>
          <T muted size={12} numberOfLines={1} style={{ writingDirection: 'ltr' } as any}>{link.replace('https://', '')}</T>
        </View>
        <GlassText label={t('share')} onPress={() => { Clipboard.setStringAsync(link).catch(() => {}); Share.share({ message: link }).catch(() => {}); }} />
      </View>
    </View>
  );
}

const wordsCache = new Map<number, { lyrics: string; story: string }>();
const given = new Set<number>();
/** A private song's words come with its link, and only there. */
export function keepWords(id: number, words: { lyrics: string; story: string }) { wordsCache.set(id, words); given.add(id); }
const { captureRef } = require('react-native-view-shot') as { captureRef: (ref: any, options: any) => Promise<string> };

/** "[01:23.45] words" lines (synced lyrics); null when the words have no times. */
export function syncedLines(text: string) {
  const out: { at: number; line: string }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const times = [...raw.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!times.length) continue;
    const line = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of times) out.push({ at: Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number('0.' + m[3]) : 0), line });
  }
  return out.length >= 3 ? out.sort((a, b) => a.at - b.at) : null;
}

/** In the player: the song's words (moving with the song when they have times) and the story behind it. */
export function SongWords({ track, artist }: { track: { id: number; title: string; cover: string; color?: string }; artist: string }) {
  const id = track.id;
  const { t, colors } = useSettings();
  const player = usePlayer();
  const { position } = useProgress();
  const [words, setWords] = useState(wordsCache.get(id) || null);
  const [open, setOpen] = useState(false);
  const [sharing, setSharing] = useState('');
  const cardRef = useRef<any>(null);
  useEffect(() => {
    setOpen(false);
    setWords(wordsCache.get(id) || null);
    if (given.has(id)) return;
    api<{ lyrics: string; story: string }>(`/api/app/x/track/${id}`).then((d) => { wordsCache.set(id, d); setWords(d); }).catch(() => {});
  }, [id]);
  const synced = useMemo(() => (words?.lyrics ? syncedLines(words.lyrics) : null), [words?.lyrics]);
  useEffect(() => {
    if (!sharing) return;
    const go = setTimeout(async () => {
      try { const file = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' }); await Share.share({ url: file, message: sharing + ' — ' + track.title }); } catch { /* nothing to share */ }
      setSharing('');
    }, 150);
    return () => clearTimeout(go);
  }, [sharing]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!words || (!words.lyrics && !words.story)) return null;
  const now = synced ? Math.max(0, synced.findIndex((l, i) => position >= l.at && (i === synced.length - 1 || position < synced[i + 1].at))) : -1;
  const shown = synced ? synced.slice(Math.max(0, now - 1), open ? undefined : now + 5) : null;
  return (
    <View style={{ gap: 12, marginTop: 26 }}>
      {words.lyrics ? (
        <Press onPress={() => setOpen(!open)} scaleTo={0.99} style={{ borderRadius: 16, backgroundColor: colors.raised, padding: 16, gap: 10 }}>
          <T weight="bold" size={16}>{t('lyrics')}</T>
          {shown ? shown.map((l) => {
            const i = synced!.indexOf(l);
            return (
              <Press key={i} onPress={() => player.seek(l.at)} onLongPress={() => l.line && setSharing(l.line)} scaleTo={0.99}>
                <T size={20} weight="bold" style={{ lineHeight: 30, opacity: i === now ? 1 : 0.4, writingDirection: 'auto' as any }}>{l.line || '♪'}</T>
              </Press>
            );
          }) : <T size={17} weight="medium" numberOfLines={open ? undefined : 6} style={{ lineHeight: 28, writingDirection: 'auto' as any }}>{words.lyrics}</T>}
          {!open ? <T muted size={13}>{t('seeMore')}</T> : null}
          {synced ? <T muted size={12}>{t('shareLyric')}: {t('holdLine')}</T> : null}
        </Press>
      ) : null}
      {words.story ? (
        <View style={{ borderRadius: 16, backgroundColor: colors.raised, padding: 16, gap: 8 }}>
          <T weight="bold" size={16}>{t('storyBehind')}</T>
          <T size={15} style={{ lineHeight: 24, writingDirection: 'auto' as any }}>{words.story}</T>
        </View>
      ) : null}
      {/* The card that is shared: the line on the cover's colour (drawn off screen). */}
      {sharing ? (
        <View style={{ position: 'absolute', left: -2000, top: 0 }}>
          <View ref={cardRef} collapsable={false} style={{ width: 360, padding: 28, gap: 22, borderRadius: 24, backgroundColor: track.color || '#2a2b30' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Image source={{ uri: track.cover }} style={{ width: 48, height: 48, borderRadius: 6 }} />
              <View style={{ flex: 1 }}><T weight="bold" size={15} style={{ color: '#fff' }} numberOfLines={1}>{track.title}</T><T size={13} style={{ color: 'rgba(255,255,255,0.7)' }}>{artist}</T></View>
            </View>
            <T weight="bold" size={26} style={{ color: '#fff', lineHeight: 38, writingDirection: 'auto' as any }}>{sharing}</T>
            <T weight="bold" size={13} style={{ color: 'rgba(255,255,255,0.7)' }}>LuKaWaves</T>
          </View>
        </View>
      ) : null}
    </View>
  );
}
