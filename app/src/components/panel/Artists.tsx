// The panel's artists: how far their songs' sound is, and what can be done to each.
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Share, View } from 'react-native';
import { api } from '../../lib/api';
import { by, PANEL, putFile, sure, useDo, usePanel } from '../../lib/panel';
import { useSettings } from '../../lib/settings';
import { SearchBox } from '../kit';
import { Icon } from '../ui';
import { MenuSheet, Sheet, toast } from '../WaveSheets';
import { PanelAdd } from './Add';
import { AMBER, EDGE, Field, n2, None, pickPicture, Pill, Row } from './parts';

export type Artist = { id: number; name: string; username?: string; avatar_url: string; verified: any; owner: any; published: number; listener_page?: number; audio_ok: number; account_id?: number | null; invite_code?: string; channel_url?: string; topic_url?: string; tracks: number; live: number; sound: { ready: number; waiting: number; failed: number } };
export function PanelArtists({ foot, first }: { foot: number; first?: number }) {
  const { t, colors } = useSettings(); const { data, failed, load } = usePanel<{ artists: Artist[] }>(by('app/artists'), 30); const { run, busy, setBusy, token } = useDo();
  const [q, setQ] = useState(''); const [id, setId] = useState(first || 0); const [open, setOpen] = useState(Boolean(first)); const [part, setPart] = useState<'' | 'edit' | 'link'>(''); const [form, setForm] = useState({ name: '', bio: '', channel_url: '', topic_url: '', spotify_url: '' });
  const rows = useMemo(() => (data?.artists || []).filter((a) => !Number(a.listener_page) && (!q.trim() || a.name.toLowerCase().includes(q.trim().toLowerCase()))), [data, q]); const a = data?.artists.find((x) => x.id === id);
  useEffect(() => { if (part === 'edit' && id) api<any>(PANEL + '/artists/' + id, { token }).then((r) => setForm({ name: r.name, bio: r.bio, channel_url: r.channel_url, topic_url: r.topic_url, spotify_url: r.spotify_url })).catch(() => {}); }, [part, id, token]);
  const change = async (body: object): Promise<any> => { const r = await run<any>(PANEL + '/artists/' + id, 'PATCH', body); if (!r) return; if (r.confirm) return sure(t('pnIsIt', { name: r.confirm.name }), t('pnYes'), t('cancel'), () => change({ ...body, channel_url: r.confirm.channel_url, topic_url: r.confirm.topic_url, sure: 1 }), false); toast(t('pnSaved')); setPart(''); load(); };
  const picture = async () => { const p = await pickPicture(); if (!p) return; setBusy(true); try { await change({ avatar_url: await putFile(token, p) }); } catch (e: any) { toast(e?.message || t('somethingWrong')); } finally { setBusy(false); } };
  const invite = async () => { const r = await run<{ code: string }>(by('app/artists/' + id + '/invite'), 'POST', {}); if (r?.code) { load(); Share.share({ message: r.code }).catch(() => {}); } };
  const drafts = a ? a.tracks - a.live : 0;
  return (
    <>
      <FlatList data={rows} keyExtractor={(x) => String(x.id)} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: foot }}
        ListHeaderComponent={<SearchBox value={q} onChange={setQ} placeholder={t('search')} style={{ marginHorizontal: EDGE, marginTop: 8, marginBottom: 8 }} />} ListEmptyComponent={<None load={!data} again={!data && failed && load} />}
        renderItem={({ item: x }) => { const all = x.sound.ready + x.sound.waiting + x.sound.failed; return <View style={{ paddingHorizontal: EDGE }}><Row art={x.avatar_url} round title={x.name} dot={!Number(x.published) ? colors.faint : x.sound.waiting + x.sound.failed ? AMBER : undefined} under={x.sound.ready === all ? n2(all) + ' ' + t('pnSongsN') : t('pnSound', { a: n2(x.sound.ready), b: n2(all) })} onPress={() => { setId(x.id); setOpen(true); }} end={<Icon name="w-more" size={22} color={colors.muted} />} /></View>; }} />
      <MenuSheet open={open && Boolean(a)} onClose={() => setOpen(false)} header={a ? <View style={{ paddingHorizontal: EDGE, paddingBottom: 6 }}><Row art={a.avatar_url} round title={a.name} under={n2(a.live) + ' ' + t('pnSongsN')} /></View> : null} items={a ? [
        { icon: 'w-song', label: t('pnSongs'), onPress: () => router.push({ pathname: '/panel-page', params: { page: 'songs', id: String(a.id), name: a.name } }) },
        { icon: 'w-link', label: t('pnFromLink'), onPress: () => setPart('link') },
        ...(a.channel_url || a.topic_url ? [{ icon: 'w-reload', label: t('pnRead'), onPress: async () => { toast(t('pnReading')); const r = await run<any>(by('app/artists/' + a.id + '/sync'), 'POST', {}); if (r) { toast(t('pnAdded', { n: r.added || 0 })); load(); } } }] : []),
        ...(drafts > 0 ? [{ icon: 'w-send', label: t('pnPublishAll', { n: n2(drafts) }), onPress: async () => { const r = await run<any>(by('app/artists/' + a.id + '/publish'), 'POST', {}); if (r) { toast(t('pnDone')); load(); } } }] : []),
        { icon: 'w-pen', label: t('pnEdit'), onPress: () => setPart('edit') }, { icon: 'w-picture', label: t('pnPhoto'), onPress: picture },
        { icon: 'w-cloud-down', label: t('pnPull'), on: Boolean(Number(a.audio_ok)), onSwitch: (on: boolean) => { change({ audio_ok: on }); }, onPress: () => {} },
        { icon: 'w-eye', label: t('pnShown'), on: Boolean(Number(a.published)), onSwitch: (on: boolean) => { change({ published: on }); }, onPress: () => {} },
        ...(a.account_id ? [] : [{ icon: 'w-key', label: t('pnInvite'), onPress: invite }]),
        ...(Number(a.owner) ? [] : [{ icon: 'w-bin', label: t('pnDelete'), danger: true, onPress: () => sure(t('pnDelArtist', { name: a.name }), t('pnDelete'), t('cancel'), async () => { if (await run(by('app/artists/' + a.id), 'DELETE')) { toast(t('pnDeleted')); load(); } }) }]),
      ] : []} />
      <Sheet open={part === 'edit'} onClose={() => setPart('')} title={a?.name || ''}>
        <Field label={t('pnName')} value={form.name} onChangeText={(name) => setForm({ ...form, name })} maxLength={80} /><Field label={t('pnAbout')} value={form.bio} onChangeText={(bio) => setForm({ ...form, bio })} multiline maxLength={1500} />
        {([['channel_url', 'pnChannel'], ['topic_url', 'pnTopic'], ['spotify_url', 'pnSpotify']] as const).map(([k, w]) => <Field key={k} label={t(w)} value={form[k]} onChangeText={(v) => setForm({ ...form, [k]: v })} autoCapitalize="none" autoCorrect={false} />)}
        <Pill tall={52} busy={busy} label={t('save')} onPress={() => { if (form.name.trim()) change(form); }} />
      </Sheet>
      {id ? <PanelAdd key={id} open={part === 'link'} first="link" artist={id} onClose={() => { setPart(''); load(); }} /> : null}
    </>
  );
}
