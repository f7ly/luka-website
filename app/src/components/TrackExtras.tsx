// LuKa Studio › a song: its words, the story behind it, its mood, early access for followers,
// where listeners stop it, and its smart link.
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Alert, Share, TextInput, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { MOODS, moodEmoji } from '../lib/extras';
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
                style={{ paddingHorizontal: 12, height: 32, borderRadius: 16, justifyContent: 'center', borderWidth: 1, borderColor: on ? colors.text : colors.line, backgroundColor: on ? colors.text : 'transparent' }}>
                <T size={13} style={{ color: on ? colors.bg : colors.text }}>{moodEmoji[m]} {t(('mood_' + m) as any)}</T>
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
                style={{ paddingHorizontal: 14, height: 32, borderRadius: 16, justifyContent: 'center', borderWidth: 1, borderColor: on ? colors.text : colors.line, backgroundColor: on ? colors.text : 'transparent' }}>
                <T size={13} style={{ color: on ? colors.bg : colors.text }}>{d ? t('daysN', { n: d }) : t('earlyOff')}</T>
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
            {info.drops.map((n, i) => <View key={i} style={{ flex: 1, height: Math.max(3, (n / top) * 80), borderRadius: 3, backgroundColor: i === 10 ? colors.text : colors.muted }} />)}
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

/** In the player: the song's words and the story behind it, when the artist added them. */
export function SongWords({ id }: { id: number }) {
  const { t, colors } = useSettings();
  const [words, setWords] = useState(wordsCache.get(id) || null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(false);
    setWords(wordsCache.get(id) || null);
    api<{ lyrics: string; story: string }>(`/api/app/x/track/${id}`).then((d) => { wordsCache.set(id, d); setWords(d); }).catch(() => {});
  }, [id]);
  if (!words || (!words.lyrics && !words.story)) return null;
  return (
    <View style={{ gap: 12, marginTop: 26 }}>
      {words.lyrics ? (
        <Press onPress={() => setOpen(!open)} scaleTo={0.99} style={{ borderRadius: 16, backgroundColor: colors.raised, padding: 16, gap: 10 }}>
          <T weight="bold" size={16}>{t('lyrics')}</T>
          <T size={17} weight="medium" numberOfLines={open ? undefined : 6} style={{ lineHeight: 28, writingDirection: 'auto' as any }}>{words.lyrics}</T>
          {!open ? <T muted size={13}>{t('seeMore')}</T> : null}
        </Press>
      ) : null}
      {words.story ? (
        <View style={{ borderRadius: 16, backgroundColor: colors.raised, padding: 16, gap: 8 }}>
          <T weight="bold" size={16}>{t('storyBehind')}</T>
          <T size={15} style={{ lineHeight: 24, writingDirection: 'auto' as any }}>{words.story}</T>
        </View>
      ) : null}
    </View>
  );
}
