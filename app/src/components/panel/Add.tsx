// The panel's +: songs from a link, a song from a file (its own page), a new artist, a word to every phone.
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { by, sure, useDo, usePanel } from '../../lib/panel';
import { useSettings } from '../../lib/settings';
import { SearchBox } from '../kit';
import { Icon } from '../ui';
import { MenuSheet, Sheet, toast } from '../WaveSheets';
import type { Artist } from './Artists';
import { Field, None, Pill, Row } from './parts';

type Step = '' | 'link' | 'artist' | 'alert';
/** Which box of the server's a link belongs in. */
export const linkBox = (v: string) => (/spotify\.com|music\.apple\.com|itunes\.apple\.com|deezer\.com/i.test(v) ? 'spotify_url' : /music\.youtube\.com/i.test(v) ? 'topic_url' : 'channel_url');
/** An artist's link: read first, asked about when it's one video's, and brought back when it was removed. */
export function useNewArtist(done: (id: number) => void) {
  const { t } = useSettings(); const { run, busy } = useDo();
  const add = async (body: Record<string, unknown>): Promise<void> => {
    const r = await run<any>(by('app/artists'), 'POST', { audio_ok: 1, auto_publish: 1, verified: 1, published: 1, ...body }); if (!r) return;
    if (r.confirm) return sure(t('pnIsIt', { name: r.confirm.name }), t('pnYes'), t('cancel'), () => { add({ ...body, channel_url: r.confirm.channel_url, topic_url: r.confirm.topic_url, sure: 1 }); }, false);
    if (r.exists) { Alert.alert(t('pnExists', { name: r.exists.name })); return; }
    if (r.gone) return sure(t('pnBack', { name: r.gone.name }), t('pnBring'), t('cancel'), async () => { if (await run(by('app/artists/' + r.gone.id + '/back'), 'POST', {})) { toast(t('pnDone')); done(r.gone.id); } }, false);
    toast(t('pnAdded', { n: r.added || 1 })); done(r.artist?.id || 0);
  };
  return { add, busy };
}

export function ArtistPick({ value, onPick }: { value: number; onPick: (id: number, a?: Artist) => void }) {
  const { t, colors } = useSettings(); const { data } = usePanel<{ artists: Artist[] }>(by('app/artists'), 60); const [q, setQ] = useState(''); const one = data?.artists.find((a) => a.id === value);
  if (one) return <View style={{ marginBottom: 14 }}><Row art={one.avatar_url} round title={one.name} onPress={() => onPick(0)} end={<Icon name="w-close-circle-on" size={22} color={colors.muted} />} /></View>;
  const rows = (data?.artists || []).filter((a) => !Number(a.listener_page) && a.name.toLowerCase().includes(q.trim().toLowerCase()));
  return <View style={{ gap: 8, marginBottom: 14 }}><SearchBox value={q} onChange={setQ} placeholder={t('pnPickArtist')} /><ScrollView style={{ maxHeight: 220 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{data ? rows.slice(0, 60).map((a) => <Row key={a.id} art={a.avatar_url} round title={a.name} onPress={() => onPick(a.id, a)} />) : <None load />}</ScrollView></View>;
}

export function PanelAdd({ open, onClose, first = '', artist: given = 0 }: { open: boolean; onClose: () => void; /** Straight to one of them. */ first?: Step; artist?: number }) {
  const { t } = useSettings(); const { run, busy } = useDo(); const [step, setStep] = useState<Step>(''); const [link, setLink] = useState(''); const [title, setTitle] = useState(''); const [body, setBody] = useState(''); const [artist, setArtist] = useState(given);
  const shut = () => { setStep(''); setLink(''); setTitle(''); setBody(''); setArtist(given); onClose(); };
  const fresh = useNewArtist((id) => { shut(); if (id) router.push({ pathname: '/panel-page', params: { page: 'artists', id: String(id) } }); });
  const on = (s: Step) => (first ? open && first === s : step === s);
  const sendLink = async () => { if (!artist || !link.trim()) return; const r = await run<any>(by('app/artists/' + artist + '/link'), 'POST', { url: link.trim() }); if (r) { toast(t('pnAdded', { n: r.added || 0 })); shut(); } };
  const tell = () => { if (!body.trim()) return; sure(t('pnSendSure'), t('pnSend'), t('cancel'), async () => { const r = await run<any>(by('app/notify'), 'POST', { title: title.trim(), body: body.trim() }); if (r) { toast(t('pnSentTo', { n: r.sent || 0 })); shut(); } }, false); };
  return (
    <>
      <MenuSheet open={open && !first && !step} onClose={() => { if (!step) onClose(); }} items={[{ icon: 'w-link', label: t('pnFromLink'), onPress: () => setStep('link') }, { icon: 'w-song', label: t('pnFromFile'), onPress: () => { onClose(); router.push({ pathname: '/panel-song', params: { id: 'new' } }); } }, { icon: 'w-mic', label: t('pnNewArtist'), onPress: () => setStep('artist') }, { icon: 'w-bell', label: t('pnAlert'), onPress: () => setStep('alert') }]} />
      <Sheet open={on('link')} onClose={shut} title={t('pnFromLink')}>{given ? null : <ArtistPick value={artist} onPick={setArtist} />}<Field label={t('pnLink')} value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false} keyboardType="url" /><Pill tall={52} busy={busy} label={t('pnAdd')} onPress={sendLink} /></Sheet>
      <Sheet open={on('artist')} onClose={shut} title={t('pnNewArtist')}><Field label={t('pnLink')} value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false} keyboardType="url" /><Pill tall={52} busy={fresh.busy} label={t('pnAdd')} onPress={() => { if (link.trim()) fresh.add({ [linkBox(link)]: link.trim() }); }} /></Sheet>
      <Sheet open={on('alert')} onClose={shut} title={t('pnAlert')}><Field label={t('pnAlertTitle')} value={title} onChangeText={setTitle} maxLength={60} /><Field label={t('pnAlertBody')} value={body} onChangeText={setBody} tall maxLength={180} /><Pill tall={52} busy={busy} label={t('pnSend')} onPress={tell} /></Sheet>
    </>
  );
}
