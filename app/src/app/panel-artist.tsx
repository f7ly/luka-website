// The control panel's page of one artist: what's on their page, their songs and links, and the account that has it.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, CardRow, PageHead } from '../components/kit';
import { PanelAdd } from '../components/panel/Add';
import { EDGE, Field, Head, n2, None, pickPicture, Pill, Row } from '../components/panel/parts';
import { Avatar, Icon, Press } from '../components/ui';
import { MenuSheet, toast } from '../components/WaveSheets';
import { useFresh } from '../lib/fresh';
import { api } from '../lib/api';
import { goBack } from '../lib/goBack';
import { by, PANEL, putFile, sure, useDo } from '../lib/panel';
import { useSettings } from '../lib/settings';

type One = { id: number; name: string; username: string; bio: string; avatar: string; cover: string; channel_url: string; topic_url: string; spotify_url: string; published: boolean; audio_ok: boolean; auto_publish: boolean; owner: boolean; invite_code: string; followers: number; account: { id: number; name: string; avatar: string; verified: any } | null; songs: { tracks: number; live: number; ready: number; waiting: number; failed: number } };
type Shot = { uri: string; name: string; type: string };
const WORDS = ['name', 'bio', 'published', 'auto_publish'] as const, LINKS = ['channel_url', 'topic_url', 'spotify_url', 'audio_ok'] as const;

export default function PanelArtist() {
  const { id = '' } = useLocalSearchParams<{ id: string }>(); const { t, colors } = useSettings(); const insets = useSafeAreaInsets(); const { run, busy, setBusy, token } = useDo(); const road = PANEL + '/artists/' + Number(id), way = by('app/artists/' + Number(id));
  const [was, setWas] = useState<One | null>(null); const [now, setNow] = useState<One | null>(null); const [failed, setFailed] = useState(false); const [face, setFace] = useState<Shot | null>(null); const [banner, setBanner] = useState<Shot | null>(null); const [sheet, setSheet] = useState<'' | 'link' | 'leave'>('');
  // What was typed stays; the rest is as it is now.
  const load = useCallback(() => api<One>(road, { token }).then((r) => { setFailed(false); setWas((w) => { setNow((n) => (n && w ? { ...r, ...Object.fromEntries([...WORDS, ...LINKS, 'username' as const].filter((k) => n[k] !== w[k]).map((k) => [k, n[k]])) } : r)); return r; }); }).catch(() => setFailed(true)), [road, token]);
  useEffect(() => { load(); }, [load]); useFresh(load, { every: 20 });
  if (!now || !was) return <View style={{ flex: 1, backgroundColor: colors.page }}><PageHead title={t('pnPickArtist')} onBack={() => goBack()} /><None load={!failed} again={failed && load} /></View>;
  const set = (part: Partial<One>) => setNow((n) => (n ? { ...n, ...part } : n)); const differs = (keys: readonly (keyof One)[]) => Object.fromEntries(keys.filter((k) => now[k] !== was[k]).map((k) => [k, now[k]]));
  const words = differs(WORDS), links = differs(LINKS), handle = now.username.trim() !== was.username; const dirty = Boolean(Object.keys(words).length || Object.keys(links).length || handle || face || banner);
  const saved = () => { setFace(null); setBanner(null); toast(t('pnSaved')); setWas(now); load(); };
  const sendLinks = async (body: object): Promise<void> => { const r = await run<any>(road, 'PATCH', body); if (!r) return; if (r.confirm) return sure(t('pnIsIt', { name: r.confirm.name }), t('pnYes'), t('cancel'), () => { sendLinks({ ...body, channel_url: r.confirm.channel_url, topic_url: r.confirm.topic_url, sure: 1 }); }, false); saved(); };
  const save = async () => {
    if (busy || !now.name.trim()) return; const body: Record<string, unknown> = { ...words };
    try { setBusy(true); if (face) body.avatar_url = await putFile(token, face); if (banner) body.cover_url = await putFile(token, banner); } catch (e: any) { toast(e?.message || t('somethingWrong')); return; } finally { setBusy(false); }
    if (Object.keys(body).length && !(await run(road, 'PATCH', body))) return;
    if (handle) { const r = await run<any>(way + '/username', 'POST', { username: now.username.trim() }); if (!r) return; if (r.taken) { toast(t('usernameTaken')); return; } }
    if (Object.keys(links).length) return sendLinks(links); saved();
  };
  const act = async (to: string, said: (r: any) => string) => { const r = await run<any>(way + to, 'POST', {}); if (r) { toast(said(r)); load(); } }; const drafts = was.songs.tracks - was.songs.live, all = was.songs.ready + was.songs.waiting + was.songs.failed;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead title={was.name} under={n2(was.followers) + ' ' + t('pnFollowers')} onBack={() => (dirty && !busy ? setSheet('leave') : goBack())} end={<View style={{ opacity: dirty ? 1 : 0.4 }} pointerEvents={dirty ? 'auto' : 'none'}><Pill label={t('save')} busy={busy} onPress={save} /></View>} />
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingHorizontal: EDGE, paddingTop: 14, paddingBottom: insets.bottom + 60 }}>
        <Press onPress={async () => { const s = await pickPicture(); if (s) setBanner(s); }} scaleTo={0.985} accessibilityLabel={t('pnBanner')} style={{ height: 130, borderRadius: 18, overflow: 'hidden', backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>{banner || now.cover ? <Image source={{ uri: banner?.uri || now.cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name="w-picture" size={30} color={colors.muted} />}</Press>
        <Press onPress={async () => { const s = await pickPicture(); if (s) setFace(s); }} scaleTo={0.95} accessibilityLabel={t('pnPhoto')} style={{ alignSelf: 'center', marginTop: -48, marginBottom: 18, borderRadius: 52, borderWidth: 4, borderColor: colors.page }}><Avatar name={now.name} uri={face?.uri || now.avatar || undefined} size={96} /></Press>
        <Field label={t('pnName')} value={now.name} onChangeText={(name) => set({ name })} maxLength={80} />
        <Field label={t('pnUser')} value={now.username} onChangeText={(username) => set({ username })} autoCapitalize="none" autoCorrect={false} maxLength={24} />
        <Field label={t('pnAbout')} value={now.bio} onChangeText={(bio) => set({ bio })} tall maxLength={1500} />

        <Head>{t('pnShowing')}</Head>
        <Card>
          <CardRow icon="w-eye" label={t('pnShown')} on={now.published} onSwitch={(published) => set({ published })} />
          <CardRow icon="w-cloud-down" label={t('pnPull')} on={now.audio_ok} onSwitch={(audio_ok) => set({ audio_ok })} />
          <CardRow icon="w-send" label={t('pnAuto')} on={now.auto_publish} onSwitch={(auto_publish) => set({ auto_publish })} last />
        </Card>

        <Head>{t('pnSongs')}</Head>
        <Card>
          <CardRow icon="w-song" label={t('pnSongs')} value={was.songs.ready === all ? n2(was.songs.tracks) : t('pnSound', { a: n2(was.songs.ready), b: n2(all) })} onPress={() => router.push({ pathname: '/panel-page', params: { page: 'songs', id: String(was.id), name: was.name } })} />
          <CardRow icon="w-plus" label={t('pnFromFile')} onPress={() => router.push({ pathname: '/panel-song', params: { id: 'new', artist: String(was.id), name: was.name, avatar: was.avatar } })} />
          <CardRow icon="w-link" label={t('pnFromLink')} onPress={() => setSheet('link')} last={!(was.channel_url || was.topic_url) && !drafts} />
          {was.channel_url || was.topic_url ? <CardRow icon="w-reload" chevron={false} label={t('pnRead')} onPress={() => { toast(t('pnReading')); act('/sync', (r) => t('pnAdded', { n: r.added || 0 })); }} last={!drafts} /> : null}
          {drafts > 0 ? <CardRow icon="w-check" chevron={false} label={t('pnPublishAll', { n: n2(drafts) })} onPress={() => act('/publish', () => t('pnDone'))} last /> : null}
        </Card>

        <Head>{t('pnLinks')}</Head>
        {([['channel_url', 'pnChannel'], ['topic_url', 'pnTopic'], ['spotify_url', 'pnSpotify']] as const).map(([k, w]) => <Field key={k} label={t(w)} value={now[k]} onChangeText={(v) => set({ [k]: v })} autoCapitalize="none" autoCorrect={false} />)}

        <Head>{t('pnAccount')}</Head>
        {was.account ? <Row who={was.account} title={was.account.name} onPress={() => router.push({ pathname: '/panel-person', params: { id: String(was.account!.id), name: was.account!.name, avatar: was.account!.avatar } })} end={<Icon name="w-next-b" flip size={17} color={colors.muted} />} /> : null}
        <Card>
          {was.account ? null : <CardRow icon="w-key" chevron={false} label={t('pnInvite')} value={was.invite_code || undefined} onPress={async () => { const code = was.invite_code || (await run<{ code: string }>(way + '/invite', 'POST', {}))?.code; if (code) { load(); Share.share({ message: code }).catch(() => {}); } }} />}
          <CardRow icon="w-person" label={t('pnOpenIt')} onPress={() => router.push({ pathname: '/artist', params: { id: String(was.id) } })} last={was.owner} />
          {was.account && !was.owner ? <CardRow icon="w-unlock" danger label={t('pnUnlink')} onPress={() => sure(t('pnUnlinkSure', { name: was.account!.name }), t('pnUnlink'), t('cancel'), () => { act('/unlink', () => t('pnDone')); })} /> : null}
          {was.owner ? null : <CardRow icon="w-bin" danger label={t('pnDelete')} onPress={() => sure(t('pnDelArtist', { name: was.name }), t('pnDelete'), t('cancel'), async () => { if (await run(way, 'DELETE')) { toast(t('pnDeleted')); goBack(); } })} last />}
        </Card>
      </ScrollView>
      <PanelAdd open={sheet === 'link'} first="link" artist={was.id} onClose={() => { setSheet(''); load(); }} />
      <MenuSheet open={sheet === 'leave'} onClose={() => setSheet('')} title={t('discardAsk')} items={[{ icon: 'w-close', label: t('discardWord'), danger: true, onPress: () => goBack() }]} />
    </KeyboardAvoidingView>
  );
}
