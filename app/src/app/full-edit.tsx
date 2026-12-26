// Editing someone's account or something of theirs, for the app's own account: what's there now, and Save.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, TextInput, View } from 'react-native';
import { goBack } from '../lib/goBack';
import { Switch } from '../components/Switch';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFitter } from '../components/PhotoCropper';
import { Icon, Press, T } from '../components/ui';
import { MenuSheet, ToastHost } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { absolute, api } from '../lib/api';
import type { WordKey } from '../lib/i18n';
import { wholeLink } from '../lib/myProfile';
import type { Shape } from '../lib/pictureFile';
import { newPicture } from '../lib/profilePhotos';
import { againHidden } from '../lib/hiddenMusic';
import { patchWave } from '../lib/waves';
import { sayWhy } from '../lib/sayWhy';
import { useSettings } from '../lib/settings';
import { newLyrics } from '../lib/songWords';
import { TimeWords } from '../components/WordsTimer';

type Kind = 'line' | 'handle' | 'words' | 'links' | 'date' | 'switch' | Shape;
const FIELDS: Record<string, [Kind, WordKey]> = {
  avatar: ['round', 'editPhoto'], cover: ['wide', 'coverWord'], name: ['line', 'nameLabel'], username: ['handle', 'usernameLabel'], bio: ['words', 'bioLabel'], links: ['links', 'linksLabel'],
  artwork: ['square', 'coverWord'], title: ['line', 'songTitle'], lyrics: ['words', 'lyrics'], description: ['words', 'description'], genre: ['line', 'genre'], caption: ['line', 'caption'], record_label: ['line', 'recordLabel'], released_at: ['date', 'releaseDate'],
  headline: ['line', 'studioTitle'], about: ['words', 'caption'], said: ['words', 'commentWord'], place: ['line', 'location'], alt: ['words', 'altWord'], allow_replies: ['switch', 'allowReplies'], allow_download: ['switch', 'waveDownloads'],
  explicit: ['switch', 'explicit'], allow_comments: ['switch', 'allowComments'], allow_downloads: ['switch', 'allowDownloads'],
};
const PICTURES: string[] = ['round', 'wide', 'square'];
type Row = Record<string, string | string[] | boolean>;
const plain = (v: string | string[] | boolean | undefined) => (Array.isArray(v) ? v.join('\n') : typeof v === 'boolean' ? (v ? '1' : '') : v || '');
export default function FullEdit() {
  const { kind, id } = useLocalSearchParams<{ kind: string; id: string }>();
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount(); const insets = useSafeAreaInsets(); const fitter = useFitter();
  const path = `/api/app/w/full/${kind}/${Number(id)}`;
  const [was, setWas] = useState<Row | null>(null);
  const [now, setNow] = useState<Record<string, string>>({});
  const [shots, setShots] = useState<Record<string, { uri: string; path: string }>>({});
  const [busy, setBusy] = useState(''); const [wrong, setWrong] = useState(''); const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    let live = true; let again: ReturnType<typeof setTimeout> | undefined;
    const read = () => api<Row>(path, { token: account.token, fresh: true } as any).then((r) => { if (!live) return; setWrong(''); setWas(r); setNow(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, plain(v)]))); })
      .catch((e) => { if (live) { setWrong(sayWhy(e, t)); if (!e?.status || e.status >= 500) again = setTimeout(read, 4000); } });
    read(); return () => { live = false; clearTimeout(again); };
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  const keys = was ? Object.keys(FIELDS).filter((k) => k in was) : [];
  const typed = keys.filter((k) => !PICTURES.includes(FIELDS[k][0]) && now[k].trim() !== plain(was![k]).trim());
  const changed = typed.length + Object.keys(shots).length > 0;
  const save = async () => {
    if (!changed || busy) return;
    const body: Record<string, any> = Object.fromEntries(Object.entries(shots).map(([k, v]) => [k, v.path]));
    for (const k of typed) {
      if (FIELDS[k][0] === 'switch') { body[k] = Boolean(now[k]); continue; }
      if (FIELDS[k][0] !== 'links') { body[k] = now[k].trim(); continue; }
      const list = now[k].split('\n').map((l) => l.trim()).filter(Boolean);
      if (list.some((l) => !wholeLink(l))) { setWrong(t('linkBad')); return; }
      body[k] = [...new Set(list.map(wholeLink))];
    }
    setBusy('save'); setWrong('');
    try { await api(path, { method: 'PATCH', body, token: account.token }); if (body.lyrics !== undefined) newLyrics(Number(id), body.lyrics); if (kind === 'track' || kind === 'artist') againHidden(); if (kind === 'wave') patchWave(Number(id), { ...(body.about !== undefined ? { caption: body.about } : {}), ...(body.headline !== undefined ? { title: body.headline } : {}), ...(body.place !== undefined ? { location: body.place } : {}), ...(body.allow_comments !== undefined ? { allowComments: body.allow_comments } : {}), ...(body.allow_download !== undefined ? { allowDownload: body.allow_download } : {}) }); goBack(); } catch (e) { setWrong(sayWhy(e, t)); setBusy(''); }
  };
  const pick = async (k: string) => {
    if (busy) return; setWrong('');
    try { const got = await newPicture(account, FIELDS[k][0] as Shape, { fit: fitter.fit, gifTooBig: t('gifTooBig'), photosOnly: t('photosOnly') }, (on) => setBusy(on ? k : '')); if (got) setShots((s) => ({ ...s, [k]: got })); }
    catch (e) { setWrong(sayWhy(e, t)); }
  };
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const start = rtl ? 'right' as const : 'left' as const;
  const box = { borderRadius: 12, backgroundColor: colors.raised, color: colors.text, ...font.medium, fontSize: 16, paddingHorizontal: 14, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top + 8 }}>
      <View style={{ flexDirection: dir, justifyContent: 'space-between', alignItems: 'center', height: 40, paddingHorizontal: 16 }}>
        <Press onPress={() => (changed ? setLeaving(true) : goBack())} hitSlop={10}><T size={16}>{t('cancel')}</T></Press>
        <Press onPress={save} disabled={!changed || Boolean(busy)} hitSlop={10}>{busy === 'save' ? <ActivityIndicator size="small" /> : <T weight="bold" size={16} style={{ color: colors.brandInk, opacity: changed && !busy ? 1 : 0.4 }}>{t('save')}</T>}</Press>
      </View>
      {wrong ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 6, marginTop: 8, paddingHorizontal: 16 }}><Icon name="warning" size={15} color={colors.red} /><T size={14} style={{ color: colors.red, flex: 1, textAlign: start }}>{wrong}</T></View> : null}
      {was ? (
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 50, gap: 20 }}>
          {keys.map((k) => {
            const [what, word] = FIELDS[k]; const label = <T muted size={13.5} style={{ textAlign: start }}>{t(word)}</T>;
            if (what === 'switch') return (
              <View key={k} style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', gap: 12 }}><T size={16} style={{ flex: 1, textAlign: start }}>{t(word)}</T><Switch value={Boolean(now[k])} onValueChange={(on) => setNow((x) => ({ ...x, [k]: on ? '1' : '' }))} accessibilityLabel={t(word)} /></View>
            );
            if (PICTURES.includes(what)) {
              const uri = shots[k]?.uri || absolute(plain(was[k])); const round = what === 'round'; const wide = what === 'wide'; const side = round ? 112 : 160;
              return (
                <View key={k} style={{ gap: 8 }}>{label}
                  <Press onPress={() => pick(k)} scaleTo={0.98} accessibilityLabel={t(word)} style={{ alignSelf: wide ? 'stretch' : 'center', width: wide ? undefined : side, height: wide ? 150 : side, borderRadius: round ? 56 : 14, overflow: 'hidden', backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                    {uri ? <Image source={{ uri }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" /> : null}
                    <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' }}>{busy === k ? <ActivityIndicator size="small" color="#fff" /> : <Icon name="camera" size={18} color="#fff" />}</View>
                  </Press>
                </View>
              );
            }
            const long = what === 'words' || what === 'links'; const latin = what === 'handle' || what === 'links' || what === 'date';
            return (
              <View key={k} style={{ gap: 8 }}>{label}
                <TextInput value={now[k]} onChangeText={(v) => { setWrong(''); setNow((x) => ({ ...x, [k]: v })); }} multiline={long} accessibilityLabel={t(word)} selectionColor={colors.brandInk} {...(latin ? { autoCapitalize: 'none', autoCorrect: false } as any : {})}
                  style={[box, long ? { minHeight: what === 'links' ? 76 : 110, paddingTop: 12, paddingBottom: 12, textAlignVertical: 'top' } : { height: 50 }, { textAlign: latin ? 'left' : now[k] ? undefined : start, writingDirection: latin ? 'ltr' : 'auto' }]} />
                {k === 'lyrics' && kind === 'track' ? <TimeWords title={now.title || ''} audio={absolute(plain(was.audio))} text={now.lyrics || ''} onDone={async (v) => {
                  try { await api(path, { method: 'PATCH', body: { lyrics: v }, token: account.token }); newLyrics(Number(id), v); setWas((r) => ({ ...r, lyrics: v })); setNow((x) => ({ ...x, lyrics: v })); return true; }
                  catch (e) { Alert.alert(sayWhy(e, t)); return false; }
                }} /> : null}
              </View>
            );
          })}
        </ScrollView>
      ) : wrong ? null : <ActivityIndicator style={{ marginTop: 60 }} />}
      <MenuSheet open={leaving} onClose={() => setLeaving(false)} title={t('discardAsk')} items={[{ icon: 'exit-outline', label: t('discardWord'), danger: true, onPress: () => goBack() }]} />
      {fitter.page}<ToastHost />
    </View>
  );
}
