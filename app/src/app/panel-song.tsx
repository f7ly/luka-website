// The control panel's page of one song: everything about it and its sound file, for a new one too.
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, CardRow, PageHead, Pills, Segments } from '../components/kit';
import { ArtistPick } from '../components/panel/Add';
import { EDGE, Field, Head, n2, None, pickPicture, Pill, Plate, Row, useDir } from '../components/panel/parts';
import { SongProgress } from '../components/SongProgress';
import { Icon, Press, T } from '../components/ui';
import { MenuSheet, Sheet, toast } from '../components/WaveSheets';
import { WhenPicker, whenLabel } from '../components/WhenPicker';
import { api } from '../lib/api';
import { goBack } from '../lib/goBack';
import { PANEL, putFile, sure, useDo } from '../lib/panel';
import { useSettings } from '../lib/settings';
import { newLyrics } from '../lib/songWords';
import { extOf, onSongReady, sendSong, sizeOfFile, useSongJobs, wakeSongs } from '../lib/songUpload';

type Song = { id: number; title: string; description: string; lyrics: string; story: string; genre: string; caption: string; record_label: string; youtube: string; release: boolean; released_at: string; explicit: boolean; allow_comments: boolean; allow_downloads: boolean; private: boolean; private_code: string; publish_at: string; published: boolean; artwork: string; ratio: number; canvas: string; artist: { id: number; name: string; avatar: string } | null; file: boolean; fileState: string; pulling: boolean; listens: number };
type Shot = { uri: string; name: string; type: string; ratio?: number };
type Sound = Shot & { size: number };
const EMPTY: Song = { id: 0, title: '', description: '', lyrics: '', story: '', genre: '', caption: '', record_label: '', youtube: '', release: false, released_at: '', explicit: false, allow_comments: true, allow_downloads: true, private: false, private_code: '', publish_at: '', published: true, artwork: '', ratio: 1, canvas: '', artist: null, file: false, fileState: '', pulling: false, listens: 0 };
const GENRES = ['Khaleeji', 'Arabic Pop', 'Tarab', 'Shailat', 'Hip-hop & Rap', 'R&B', 'Pop', 'Electronic', 'Acoustic', 'Instrumental', 'Other'];
const PLAIN = ['title', 'description', 'lyrics', 'story', 'genre', 'caption', 'record_label', 'release', 'released_at', 'explicit', 'allow_comments', 'allow_downloads', 'private', 'publish_at', 'published'] as const;
const MOST = 600 * 1024 * 1024;

export default function PanelSong() {
  const p = useLocalSearchParams<{ id: string; artist?: string; name?: string; avatar?: string }>(); const { t, colors, lang } = useSettings(); const dir = useDir(); const insets = useSafeAreaInsets(); const { run, busy, setBusy, token } = useDo();
  const [id, setId] = useState(Number(p.id) || 0); const road = PANEL + '/songs/' + id;
  const [was, setWas] = useState<Song | null>(() => (id ? null : { ...EMPTY, artist: Number(p.artist) ? { id: Number(p.artist), name: p.name || '', avatar: p.avatar || '' } : null })); const [now, setNow] = useState<Song | null>(was); const [failed, setFailed] = useState(false);
  const [cover, setCover] = useState<Shot | null>(null); const [canvas, setCanvas] = useState<Shot | null>(null); const [sound, setSound] = useState<Sound | null>(null); const [sheet, setSheet] = useState<'' | 'artist' | 'when' | 'sound' | 'leave'>('');
  const job = useSongJobs()[id];
  const load = useCallback(() => (id ? api<Song>(PANEL + '/songs/' + id, { token }).then((r) => { setFailed(false); setWas(r); setNow((n) => (n ? { ...n, id: r.id, file: r.file, fileState: r.fileState, pulling: r.pulling, listens: r.listens, private_code: r.private_code, ...(r.published !== n.published && !r.file ? { published: r.published } : {}) } : r)); }).catch(() => setFailed(true)) : Promise.resolve()), [id, token]);
  useEffect(() => { load(); wakeSongs(token); }, [load, token]); useEffect(() => { const off = onSongReady(load); return () => { off(); }; }, [load]);
  // One being pulled comes in by itself.
  useEffect(() => { if (!was?.pulling) return; const every = setInterval(load, 10000); return () => clearInterval(every); }, [was?.pulling, load]);

  const set = (part: Partial<Song>) => setNow((n) => (n ? { ...n, ...part } : n));
  const changed = was && now ? Object.fromEntries(PLAIN.filter((k) => now[k] !== was[k]).map((k) => [k, k === 'publish_at' ? now[k] || null : now[k]])) : {};
  const moved = Boolean(now?.artist && now.artist.id !== was?.artist?.id); const link = Boolean(now && was && now.youtube.trim() !== was.youtube); const noCanvas = Boolean(was?.canvas && !now?.canvas && !canvas);
  const dirty = Boolean(Object.keys(changed).length || moved || link || noCanvas || cover || canvas || sound);
  const leave = () => (dirty && !busy ? setSheet('leave') : goBack());

  const choose = async (a: Shot, known?: number) => { const size = known || (await sizeOfFile(a.uri)); if (size > MOST) { toast(t('songTooBig')); return; } setSound({ ...a, size }); if (!now?.title.trim()) set({ title: a.name.replace(/\.[a-z0-9]{2,5}$/i, '').slice(0, 200) }); };
  const fromFiles = async () => { try { const r = await require('expo-document-picker').getDocumentAsync({ type: ['audio/*'], copyToCacheDirectory: true }); const a = r.canceled ? null : r.assets?.[0]; if (a) await choose({ uri: a.uri, name: a.name || 'song.m4a', type: a.mimeType || 'audio/mp4' }, a.size); } catch { toast(t('somethingWrong')); } };
  const fromVideo = async () => { const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 1 }); const v = r.canceled ? null : r.assets?.[0]; if (v) await choose({ uri: v.uri, name: v.fileName || 'video.mp4', type: v.mimeType || (/\.mov$/i.test(v.uri) ? 'video/quicktime' : 'video/mp4') }, v.fileSize); };
  const pickCanvas = async () => { const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 1, videoMaxDuration: 30, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current }); const a = r.canceled ? null : r.assets?.[0]; if (!a) return; const type = a.mimeType || (a.type === 'video' ? 'video/mp4' : 'image/jpeg'); setCanvas({ uri: a.uri, name: 'canvas.' + (type.split('/')[1] || 'jpg').replace('quicktime', 'mov').replace('jpeg', 'jpg'), type }); };

  const save = async () => {
    if (!now || !was || busy) return; if (!now.title.trim()) { toast(t('studioNeedTitle')); return; } if (!now.artist) { setSheet('artist'); return; }
    setBusy(true);
    try {
      let at = id; if (!at) { at = (await api<{ id: number }>(PANEL + '/songs', { method: 'POST', body: { title: now.title.trim(), artist_id: now.artist.id, release: now.release }, token })).id; setId(at); }
      const body: Record<string, unknown> = { ...changed, ...(id && moved ? { artist_id: now.artist.id } : {}), ...(link ? { youtube_url: now.youtube.trim() } : {}), ...(noCanvas ? { canvas_url: '' } : {}) };
      if (cover) Object.assign(body, { artwork_url: await putFile(token, cover), artwork_ratio: cover.ratio });
      if (canvas) body.canvas_url = await putFile(token, canvas);
      // It's shown once there's something to play: a new file brings it out by itself when it's ready.
      const has = was.file || Boolean(now.youtube.trim()); const coming = Boolean(sound) || job?.state === 'up' || job?.state === 'processing'; const hidden = now.published && !has;
      if (hidden) delete body.published; else if (!id) body.published = now.published;
      if (Object.keys(body).length) await api(PANEL + '/songs/' + at, { method: 'PATCH', body, token });
      if (body.lyrics !== undefined) newLyrics(at, now.lyrics);
      setCover(null); setCanvas(null);
      if (sound) { sendSong(token, { at: PANEL + '/songs/' + at, id: at, title: now.title.trim(), uri: sound.uri, name: sound.name, ext: extOf(sound.name, sound.type), type: sound.type, size: sound.size, publish: now.published }); setSound(null); setWas({ ...now, id: at }); return; }
      toast(t(hidden && !coming ? 'studioSavedHidden' : 'pnSaved')); goBack();
    } catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); } finally { setBusy(false); }
  };
  const dropSound = () => sure(t('pnDelSound'), t('pnDelete'), t('cancel'), async () => { if (await run(road + '/sound', 'DELETE')) { toast(t('pnDeleted')); set({ published: false }); load(); } });
  const pull = async () => { if (await run(road + '/pull', 'POST', {})) { toast(t('pnPulling')); load(); } };
  const drop = () => sure(t('pnDelSong', { name: was?.title || '' }), t('pnDelete'), t('cancel'), async () => { if (await run(road, 'DELETE', { sure: true })) { toast(t('pnDeleted')); goBack(); } });

  if (!now || !was) return <View style={{ flex: 1, backgroundColor: colors.page }}><PageHead title={t('pnEdit')} onBack={() => goBack()} /><None load={!failed} again={failed && load} /></View>;
  const art = cover?.uri || now.artwork; const ratio = Math.min(1.8, Math.max(0.6, cover?.ratio || now.ratio || 1)); const going = job && job.state !== 'ready';
  const said = sound ? `${sound.name} · ${(sound.size / 1048576).toFixed(1)} MB` : was.file ? t('studioFileReady') : was.pulling ? t('pnPulling') : t('studioNoFile'); const loop = canvas?.uri || now.canvas;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <PageHead title={id ? t('pnEdit') : t('pnNewSong')} under={id && was.listens ? n2(was.listens) + ' ' + t('pnListens') : undefined} onBack={leave} end={<View style={{ opacity: dirty ? 1 : 0.4 }} pointerEvents={dirty ? 'auto' : 'none'}><Pill label={t('save')} busy={busy} onPress={save} /></View>} />
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingHorizontal: EDGE, paddingTop: 14, paddingBottom: insets.bottom + 60 }}>
        <Press onPress={async () => { const s = await pickPicture(); if (s) setCover(s); }} scaleTo={0.97} accessibilityLabel={t('studioChangeCover')} style={{ alignSelf: 'center', alignItems: 'center', gap: 10, marginBottom: 20 }}>
          {art ? <Image source={{ uri: art }} style={{ height: 176, aspectRatio: ratio, borderRadius: 14, backgroundColor: colors.raised }} contentFit="cover" /> : <View style={{ width: 176, height: 176, borderRadius: 14, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-picture" size={40} color={colors.muted} /></View>}
          <T weight="semi" size={15}>{t(art ? 'studioChangeCover' : 'pnCover')}</T>
        </Press>
        <Field label={t('pnTitle')} value={now.title} onChangeText={(title) => set({ title })} maxLength={200} />
        <T muted size={14}>{t('pnPickArtist')}</T>
        <Row round art={now.artist?.avatar} title={now.artist?.name || t('pnChoose')} onPress={() => setSheet('artist')} end={<Icon name="w-next-b" flip size={17} color={colors.muted} />} />
        <Segments style={{ marginTop: 10 }} value={now.release ? 'r' : 'f'} onPick={(k) => set({ release: k === 'r' })} items={[{ key: 'f', label: t('studioTypeFrequency') }, { key: 'r', label: t('studioTypeRelease') }]} />

        <Head>{t('studioFile')}</Head>
        <Plate>
          {going ? <SongProgress job={job} /> : (
            <>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 12 }}><Icon name={was.file || sound ? 'w-song-on' : 'w-song'} size={26} /><T weight="medium" size={16} numberOfLines={1} style={{ flex: 1 }}>{said}</T>{sound ? <Press onPress={() => setSound(null)} hitSlop={10} accessibilityLabel={t('pnRemove')}><Icon name="close-circle" size={22} color={colors.muted} /></Press> : null}</View>
              <View style={{ flexDirection: dir, gap: 9, marginTop: 14 }}>
                <Pill flex label={t(was.file ? 'studioReplace' : 'pnPickFile')} onPress={() => setSheet('sound')} />
                {was.file ? <Pill flex quiet label={t('pnDelete')} onPress={dropSound} /> : was.youtube && !was.pulling ? <Pill flex quiet label={t('pnPullOne')} onPress={pull} /> : null}
              </View>
            </>
          )}
        </Plate>

        <Head>{t('pnShowing')}</Head>
        <Card>
          <CardRow icon="w-eye" label={t('pnShown')} on={now.published} onSwitch={(published) => set({ published })} />
          <CardRow icon="w-lock" label={t('privateTrack')} on={now.private} onSwitch={(v) => set({ private: v })} />
          {was.private && was.private_code ? <CardRow icon="w-share" chevron={false} label={t('copyPrivateLink')} onPress={() => { Share.share({ message: `https://app.lukahere.com/f/${id}?k=${was.private_code}` }).catch(() => {}); }} /> : null}
          <CardRow icon="w-schedule" label={t('scheduleRelease')} value={now.publish_at ? whenLabel(now.publish_at, lang) : undefined} onPress={() => setSheet('when')} />
          <CardRow icon="w-comment" label={t('allowComments')} on={now.allow_comments} onSwitch={(v) => set({ allow_comments: v })} />
          <CardRow icon="w-download" label={t('allowDownloads')} on={now.allow_downloads} onSwitch={(v) => set({ allow_downloads: v })} />
          <CardRow icon="w-info" label={t('explicit')} on={now.explicit} onSwitch={(v) => set({ explicit: v })} last />
        </Card>

        <Head>{t('pnDetails')}</Head>
        <Field label={t('pnLyrics')} value={now.lyrics} onChangeText={(lyrics) => set({ lyrics })} tall maxLength={12000} />
        <Field label={t('pnAbout')} value={now.description} onChangeText={(description) => set({ description })} tall maxLength={4000} />
        <Field label={t('storyBehind')} value={now.story} onChangeText={(story) => set({ story })} tall maxLength={2000} />
        <T muted size={14} style={{ marginBottom: 7 }}>{t('genre')}</T>
        <Pills small pad={EDGE} style={{ marginHorizontal: -EDGE, marginBottom: 16 }} value={now.genre || null} onPick={(g) => set({ genre: now.genre === g ? '' : g })} items={GENRES.map((g) => ({ key: g, label: g }))} />
        <Field label={t('caption')} value={now.caption} onChangeText={(caption) => set({ caption })} maxLength={300} />
        <Field label={t('recordLabel')} value={now.record_label} onChangeText={(record_label) => set({ record_label })} maxLength={120} />
        <Field label={t('releaseDate')} value={now.released_at} onChangeText={(released_at) => set({ released_at })} placeholder="2026-12-31" keyboardType="numbers-and-punctuation" maxLength={10} />
        <Field label={t('pnYoutube')} value={now.youtube} onChangeText={(youtube) => set({ youtube })} autoCapitalize="none" autoCorrect={false} />

        <Head>Canvas</Head>
        <Plate><View style={{ flexDirection: dir, alignItems: 'center', gap: 14 }}>{loop && !/video/.test(canvas?.type || '') && !/\.(mp4|mov)(\?|$)/.test(loop) ? <Image source={{ uri: loop }} style={{ width: 54, height: 72, borderRadius: 9 }} contentFit="cover" /> : <Icon name="w-video" size={26} color={loop ? colors.text : colors.muted} />}<View style={{ flex: 1, flexDirection: dir, gap: 9 }}><Pill flex label={t(loop ? 'studioReplace' : 'pnAdd')} onPress={pickCanvas} />{loop ? <Pill flex quiet label={t('pnDelete')} onPress={() => { setCanvas(null); set({ canvas: '' }); }} /> : null}</View></View></Plate>
        {id ? <Card style={{ marginTop: 26 }}><CardRow icon="w-licence" label={t('rights')} onPress={() => router.push({ pathname: '/song-rights', params: { id: String(id), staff: '1' } })} /><CardRow icon="w-play-line" label={t('pnOpenIt')} onPress={() => router.push(`/track/${id}`)} /><CardRow icon="w-bin" label={t('pnDelete')} danger onPress={drop} last /></Card> : null}
      </ScrollView>
      <Sheet open={sheet === 'artist'} onClose={() => setSheet('')} title={t('pnPickArtist')}><ArtistPick value={0} onPick={(_, a) => { if (a) set({ artist: { id: a.id, name: a.name, avatar: a.avatar_url } }); setSheet(''); }} /></Sheet>
      <Sheet open={sheet === 'when'} onClose={() => setSheet('')} title={t('scheduleRelease')}><WhenPicker value={now.publish_at ? new Date(now.publish_at) : null} onPick={(at) => { set({ publish_at: at ? at.toISOString() : '', ...(at ? { published: true } : {}) }); if (at) setSheet(''); }} /></Sheet>
      <MenuSheet open={sheet === 'sound'} onClose={() => setSheet('')} items={[{ icon: 'w-doc', label: t('studioFromFiles'), onPress: fromFiles }, { icon: 'w-video', label: t('studioFromVideos'), onPress: fromVideo }]} />
      <MenuSheet open={sheet === 'leave'} onClose={() => setSheet('')} title={t('discardAsk')} items={[{ icon: 'w-close', label: t('discardWord'), danger: true, onPress: () => goBack() }]} />
    </KeyboardAvoidingView>
  );
}
