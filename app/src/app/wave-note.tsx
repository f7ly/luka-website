// Writing your note: your picture with the bubble over it, a song if you like, who sees it, and Share. It goes by itself
// after a day; the one that's up can be taken down here.
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SoundPicker } from '../components/SoundPicker';
import { MenuSheet, toast, ToastHost } from '../components/WaveSheets';
import { Avatar, Icon, Press, T } from '../components/ui';
import { inWaves, useAccount } from '../lib/account';
import { useCatalog } from '../lib/catalog';
import { dropNote, loadNotes, saveNote, useNotes, type Note } from '../lib/notes';
import { useSettings } from '../lib/settings';

const MOST = 60;
export default function WaveNote() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount(); const catalog = useCatalog(); const insets = useSafeAreaInsets();
  const { mine } = useNotes(); const me = account.listener; const face = me?.artist ? inWaves(me.artist) : me;
  const [body, setBody] = useState(mine?.body || ''); const [track, setTrack] = useState<number | null>(mine?.trackId || null);
  const [who, setWho] = useState<NonNullable<Note['audience']>>(mine?.audience || 'everyone');
  const [busy, setBusy] = useState(false); const [picking, setPicking] = useState(false); const [asking, setAsking] = useState(false);
  const touched = useRef(false);
  useEffect(() => { loadNotes(account.token); }, [account.token]);
  useEffect(() => { if (mine && !touched.current) { setBody(mine.body); setTrack(mine.trackId); setWho(mine.audience || 'everyone'); } }, [mine]);
  const song = track ? catalog.byId(track) : undefined; const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const back = colors.dark ? '#2b2d32' : '#ffffff';
  const same = Boolean(mine) && mine!.body === body.trim() && mine!.trackId === track && (mine!.audience || 'everyone') === who;
  const ready = Boolean(body.trim() || track) && !same && !busy;
  const done = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const share = async () => { if (!ready) return; setBusy(true); try { await saveNote(account.token, { body: body.trim(), trackId: track, audience: who }); done(); } catch (e: any) { toast(e?.message || t('somethingWrong')); setBusy(false); } };
  const drop = async () => { setBusy(true); try { await dropNote(account.token); done(); } catch (e: any) { toast(e?.message || t('somethingWrong')); setBusy(false); } };
  const seen = { everyone: t('everyone'), followers: t('followersOnly'), close: t('closeFriendsWord') };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 10 }}>
      <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', height: 42, paddingHorizontal: 16 }}>
        <Press onPress={done} hitSlop={10} accessibilityLabel={t('cancel')}><Icon name="close" size={28} /></Press>
        <T weight="bold" size={17}>{t('noteWord')}</T>
        <Press onPress={share} disabled={!ready} hitSlop={10}>{busy ? <ActivityIndicator size="small" /> : <T weight="bold" size={16} style={{ color: '#fe2c55', opacity: ready ? 1 : 0.4 }}>{t('share')}</T>}</Press>
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ alignItems: 'center' }}>
          <View style={{ zIndex: 2, minWidth: 150, maxWidth: 250, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 13, marginBottom: -14, backgroundColor: back, alignItems: 'center', gap: 4, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 3 } }}>
            {song ? <Press onPress={() => { touched.current = true; setTrack(null); }} hitSlop={8} accessibilityLabel={t('removeWord')} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Icon name="musical-notes" size={13} color="#fe2c55" /><T weight="bold" size={13.5} numberOfLines={1} style={{ flexShrink: 1 }}>{song.title}</T><Icon name="close" size={14} color={colors.muted} /></Press> : null}
            <TextInput autoFocus multiline value={body} onChangeText={(v) => { touched.current = true; setBody(v.replace(/\n/g, ' ').slice(0, MOST)); }} maxLength={MOST} placeholder={t('noteShare')} placeholderTextColor={colors.faint} selectionColor="#fe2c55" accessibilityLabel={t('noteWord')}
              style={{ minWidth: 120, maxWidth: 214, maxHeight: 110, color: colors.text, fontFamily: font.medium, fontSize: 17, lineHeight: 23, textAlign: 'center', paddingVertical: 0, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
            <View style={{ position: 'absolute', left: 34, bottom: -8, width: 18, height: 18, borderRadius: 9, backgroundColor: back }} /><View style={{ position: 'absolute', left: 26, bottom: -18, width: 8, height: 8, borderRadius: 4, backgroundColor: back }} />
          </View>
          <Avatar name={face?.name || ''} uri={face?.avatar || undefined} size={150} />
        </View>
        <T muted size={13} style={{ marginTop: 18 }}>{body.length}/{MOST}</T>
        <T muted size={13.5} style={{ marginTop: 6 }}>{t('noteDay')}</T>
      </View>
      <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 16 }}>
        {([['musical-notes-outline', t('addSound'), () => setPicking(true)], [who === 'close' ? 'star-outline' : who === 'followers' ? 'people-outline' : 'earth-outline', seen[who], () => setAsking(true)]] as [any, string, () => void][]).map(([icon, label, go]) => <Press key={icon} onPress={go} style={{ flex: 1, flexDirection: dir, gap: 7, height: 46, borderRadius: 23, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={18} /><T weight="bold" size={14.5} numberOfLines={1}>{label}</T></Press>)}
        {mine ? <Press onPress={drop} disabled={busy} accessibilityLabel={t('noteDelete')} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="trash-outline" size={19} color="#fe2c55" /></Press> : null}
      </View>
      <SoundPicker open={picking} onClose={() => setPicking(false)} selected={track || undefined} onPick={(x) => { touched.current = true; setTrack(x.id); setPicking(false); }} />
      <MenuSheet open={asking} onClose={() => setAsking(false)} title={t('noteWho')} items={(['everyone', 'followers', 'close'] as const).map((k) => ({ icon: k === 'close' ? 'star-outline' : k === 'followers' ? 'people-outline' : 'earth-outline', label: seen[k], on: who === k, onPress: () => { touched.current = true; setWho(k); } }))} />
      <ToastHost />
    </KeyboardAvoidingView>
  );
}
