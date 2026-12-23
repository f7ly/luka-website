// LuKa Studio for artists, laid out like YouTube Studio: a header with "+" and the account picture,
// and four tabs at the bottom — Dashboard, Content, Analytics and Customize.
import { RowScroll } from '../components/WaveSheets';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, GlassIcon, GlassText, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { API_BASE, ApiError, api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { cleanUsername } from '../lib/usernameCheck';
import { StudioTools } from '../components/StudioTools';
import { TopListeners } from '../components/TopListeners';
import { SongProgress } from '../components/SongProgress';
import { onSongReady, useSongJobs, wakeSongs } from '../lib/songUpload';
import { PostCard, type Post } from '../components/Social';

type Studio = {
  artist: { id: number; name: string; username: string; bio: string; avatar: string; cover: string; verified: boolean; owner: boolean; audioOk: boolean };
  stats: { followers: number; monthly: number; subscribers: number; frequencies: number; today: number };
  daily: { day: string; listeners: number }[];
};
export type StudioTrack = {
  id: number; title: string; release: boolean; published: boolean; artwork: string; ratio: number; released: string;
  hasFile: boolean; fromYoutube: boolean; fileState?: string; fileNote?: string; listens: number; listens28: number; likes: number;
  reactions?: Record<string, number>; canvas?: string;
};
type Tab = 'dashboard' | 'content' | 'analytics' | 'community' | 'tools' | 'customize';
/** The artist's songs on Waves. */
type Sounds = { waves: number; views: number; sounds: { trackId: number; waves: number; views: number }[]; top: { id: number; poster: string; views: number; likes: number }[] };

let lastStudio: Studio | null = null;
let lastTracks: StudioTrack[] | null = null;
/** The track editor reads the list from here, so it opens instantly. */
export const studioTracks = () => lastTracks || [];

export const short = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M' : n >= 1e4 ? (n / 1e3).toFixed(n >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'K' : n.toLocaleString('en-US'));
const ago = (iso: string, ar: boolean) => {
  const days = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 864e5));
  if (!iso || Number.isNaN(days)) return '';
  if (days < 1) return ar ? 'اليوم' : 'Today';
  if (days < 30) return ar ? `قبل ${days} يوم` : `${days}d ago`;
  if (days < 365) return ar ? `قبل ${Math.floor(days / 30)} شهر` : `${Math.floor(days / 30)}mo ago`;
  return ar ? `قبل ${Math.floor(days / 365)} سنة` : `${Math.floor(days / 365)}y ago`;
};

export default function StudioPage() {
  const { t, colors, font, rtl, lang } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<Studio | null>(lastStudio);
  const [tracks, setTracks] = useState<StudioTrack[] | null>(lastTracks);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [kind, setKind] = useState<'frequencies' | 'releases'>('frequencies');
  const [bio, setBio] = useState(lastStudio?.artist.bio || '');
  const [bioDirty, setBioDirty] = useState(false);
  const [handle, setHandle] = useState(lastStudio?.artist.username || '');
  const [handleDirty, setHandleDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<'' | 'avatar' | 'cover'>('');
  const [open, setOpen] = useState<number | null>(null);
  // Community: a new post (text, an optional photo/GIF, an optional song) and the artist's posts.
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [draft, setDraft] = useState('');
  const [draftImage, setDraftImage] = useState<{ uri: string; type: string } | null>(null);
  const [draftTrack, setDraftTrack] = useState<number | null>(null);
  const [posting, setPosting] = useState(false);
  const [poll, setPoll] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const [sounds, setSounds] = useState<Sounds | null>(null);
  const ar = lang === 'ar';
  const artistMode = account.asArtist && Boolean(account.listener?.artist);

  const jobs = useSongJobs();
  useEffect(() => { wakeSongs(account.token); }, [account.token]);

  const load = useCallback(() => {
    api<Studio>('/api/app/artist/studio', { token: account.token }).then((d) => {
      lastStudio = d; setData(d); setError('');
      setBio((old) => (bioDirty ? old : d.artist.bio));
      setHandle((old) => (handleDirty ? old : d.artist.username));
    }).catch((e: any) => setError(e?.message || t('tryAgain')));
    api<{ tracks: StudioTrack[] }>('/api/app/artist/studio/tracks', { token: account.token }).then((r) => { lastTracks = r.tracks; setTracks(r.tracks); }).catch(() => {});
    api<{ posts: Post[] }>('/api/app/artist/studio/posts', { token: account.token }).then((r) => setPosts(r.posts || [])).catch(() => {});
    api<Sounds>('/api/app/artist/studio/sounds', { token: account.token }).then(setSounds).catch(() => {});
  }, [account.token, bioDirty, handleDirty]); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusEffect(useCallback(() => { load(); const timer = setInterval(load, 30000); return () => clearInterval(timer); }, [load]));
  useEffect(() => onSongReady(load), [load]);

  const patchStudio = async (body: object, after?: () => void) => {
    setSaving(true);
    try { await api('/api/app/artist/studio', { method: 'PATCH', body, token: account.token }); after?.(); load(); }
    catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
    finally { setSaving(false); }
  };
  const setAudio = async (on: boolean) => {
    if (data) setData({ ...data, artist: { ...data.artist, audioOk: on } });
    try { await api('/api/app/artist/studio', { method: 'PATCH', body: { audioOk: on }, token: account.token }); }
    catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); load(); }
  };
  const upload = async (which: 'avatar' | 'cover') => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert(t('photoAccess')); return; }
    // "Current" keeps a GIF as the GIF (otherwise iOS hands back a still JPEG).
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setUploading(which);
    try {
      // A moving GIF goes up as it is, so it keeps moving on the artist page.
      if (asset.mimeType === 'image/gif' || /\.gif$/i.test(asset.fileName || asset.uri)) {
        const gif = await (await fetch(asset.uri)).blob();
        const sent = await fetch(`${API_BASE}/api/app/artist/studio/${which}`, { method: 'POST', headers: { 'content-type': 'image/gif', authorization: `Bearer ${account.token}` }, body: gif });
        const answer = await sent.json().catch(() => ({}));
        if (!sent.ok) throw new ApiError(answer?.error || 'Upload failed', sent.status);
        load(); account.reload().catch(() => {});
        return;
      }
      const side = Math.min(asset.width || 0, asset.height || 0);
      const actions: ImageManipulator.Action[] = which === 'avatar' && side
        ? [{ crop: { originX: Math.round(((asset.width || 0) - side) / 2), originY: Math.round(((asset.height || 0) - side) / 2), width: side, height: side } }, { resize: { width: 1000 } }]
        : [{ resize: { width: 1600 } }];
      const small = await ImageManipulator.manipulateAsync(asset.uri, actions, { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG });
      const blob = await (await fetch(small.uri)).blob();
      const response = await fetch(`${API_BASE}/api/app/artist/studio/${which}`, { method: 'POST', headers: { 'content-type': 'image/jpeg', authorization: `Bearer ${account.token}` }, body: blob });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new ApiError(body?.error || 'Upload failed', response.status);
      load(); account.reload().catch(() => {});
    } catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
    finally { setUploading(''); }
  };
  const pickPostImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert(t('photoAccess')); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    if (asset.mimeType === 'image/gif' || /\.gif$/i.test(asset.fileName || asset.uri)) { setDraftImage({ uri: asset.uri, type: 'image/gif' }); return; }
    const small = await ImageManipulator.manipulateAsync(asset.uri, [{ resize: { width: 1600 } }], { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG });
    setDraftImage({ uri: small.uri, type: 'image/jpeg' });
  };
  const publishPost = async () => {
    if (!draft.trim() && !draftImage) return;
    setPosting(true);
    try {
      let image = '';
      if (draftImage) {
        const blob = await (await fetch(draftImage.uri)).blob();
        const sent = await fetch(`${API_BASE}/api/app/artist/studio/posts/image`, { method: 'POST', headers: { 'content-type': draftImage.type, authorization: `Bearer ${account.token}` }, body: blob });
        const answer = await sent.json().catch(() => ({}));
        if (!sent.ok) throw new ApiError(answer?.error || 'Upload failed', sent.status);
        image = answer.path;
      }
      await api('/api/app/artist/studio/posts', { method: 'POST', body: { body: draft.trim(), image, track_id: draftTrack, poll: poll?.filter((o) => o.trim()) }, token: account.token });
      setDraft(''); setDraftImage(null); setDraftTrack(null); setPoll(null);
      load();
    } catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
    finally { setPosting(false); }
  };
  const deletePost = (id: number) => Alert.alert(t('deletePostAsk'), undefined, [
    { text: t('cancel'), style: 'cancel' },
    { text: t('delete'), style: 'destructive', onPress: async () => { await api(`/api/app/artist/studio/posts/${id}`, { method: 'DELETE', token: account.token }).catch(() => {}); load(); } },
  ]);

  const switchAccount = () => Alert.alert(account.listener?.artist?.name || '', undefined, [
    { text: t('switchToListener', { name: account.listener?.name || '' }), onPress: () => { account.setAsArtist(false); router.replace('/'); } },
    { text: t('studioViewPage'), onPress: () => data && router.push({ pathname: '/artist', params: { id: String(data.artist.id) } }) },
    { text: t('cancel'), style: 'cancel' },
  ]);
  const asRelease = kind === 'releases' && tab === 'content';
  // "+": a song from a YouTube / YouTube Music link (a song, playlist or album), or upload one.
  const fromLink = () => Alert.prompt(t('studioFromLink'), t('studioFromLinkHint'), async (link) => {
    if (!link?.trim()) return;
    try {
      const r = await api<{ added: number; already: number; ready: number; waiting: number; other: number; title: string; audioOk: boolean }>('/api/app/artist/studio/tracks?from=link', { method: 'POST', body: { url: link.trim(), release: asRelease }, token: account.token });
      const lines: string[] = [];
      if (r.title && !r.added) lines.push(r.ready ? t('studioLinkReadyOne', { title: r.title }) : t('studioLinkAlready', { n: 1 }));
      else {
        if (r.added) lines.push(t('studioLinkAdded', { n: r.added }));
        if (r.ready) lines.push(t('studioLinkReady', { n: r.ready }));
        if (r.already - r.ready > 0) lines.push(t('studioLinkAlready', { n: r.already - r.ready }));
      }
      if (r.other) lines.push(t('studioLinkOther', { n: r.other }));
      if (r.waiting) lines.push(r.audioOk ? t('studioLinkPulling') : t('studioLinkAudioOff'));
      Alert.alert(t('studioFromLink'), lines.join('\n'));
      load();
    } catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
  }, 'plain-text', '', 'url');
  const addNew = () => Alert.alert(t('studioAdd'), undefined, [
    { text: t('studioFromLink'), onPress: fromLink },
    { text: t('studioUploadNew'), onPress: () => router.push({ pathname: '/studio-track', params: { id: 'new', release: asRelease ? '1' : '0' } }) },
    { text: t('cancel'), style: 'cancel' },
  ]);

  const a = data?.artist;
  const card = { borderRadius: 16, backgroundColor: colors.raised };
  const dir = rtl ? 'row-reverse' as const : 'row' as const;

  // One content card: cover, title, age, and its numbers (like YouTube Studio's "Latest published content").
  const contentRow = (x: StudioTrack, expandable = false) => (
    <View key={x.id} style={[card, { padding: 14, gap: 12, opacity: x.published || jobs[x.id] ? 1 : 0.6 }]}>
      <Press onPress={() => router.push({ pathname: '/studio-track', params: { id: String(x.id) } })} scaleTo={0.98} style={{ flexDirection: dir, gap: 12, alignItems: 'center' }}>
        {x.artwork
          ? <Image source={{ uri: x.artwork }} style={{ width: x.ratio > 1.2 ? 96 : x.ratio < 0.9 ? 46 : 64, height: x.ratio > 1.2 ? 54 : x.ratio < 0.9 ? 80 : 64, borderRadius: 8, backgroundColor: colors.bg }} contentFit="cover" />
          : <View style={{ width: 64, height: 64, borderRadius: 8, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}><Icon name="musical-notes" size={24} color={colors.muted} /></View>}
        <View style={{ flex: 1, gap: 4 }}>
          <T weight="medium" size={15} numberOfLines={2}>{x.title}</T>
          <T muted size={12}>{!x.published && x.fileState === 'processing' ? t('songNearly') : !x.published ? (x.hasFile || x.fromYoutube ? t('studioHidden') : t('studioNoFile')) : !x.hasFile && !x.fromYoutube ? t('studioNoFile') : ago(x.released, ar)}</T>
        </View>
      </Press>
      {jobs[x.id] ? <SongProgress job={jobs[x.id]} small /> : null}
      <View style={{ height: 0.5, backgroundColor: colors.faint }} />
      <Press onPress={() => expandable && setOpen(open === x.id ? null : x.id)} scaleTo={1} style={{ flexDirection: dir, alignItems: 'center', gap: 22 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}><Icon name="stats-chart" size={17} /><T size={14}>{short(x.listens)}</T></View>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}><Icon name="heart-outline" size={18} /><T size={14}>{short(x.likes)}</T></View>
        {Object.entries(x.reactions || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([e, n]) => (
          <View key={e} style={{ flexDirection: dir, alignItems: 'center', gap: 3 }}><T size={14}>{e}</T><T size={13}>{short(n)}</T></View>
        ))}
        <View style={{ flex: 1 }} />
        {expandable ? <Icon name={open === x.id ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} /> : null}
      </Press>
      {expandable && open === x.id ? (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: dir, justifyContent: 'space-between' }}><T muted size={13}>{t('studioListens28')}</T><T size={13} weight="bold">{short(x.listens28)}</T></View>
          <View style={{ flexDirection: dir, justifyContent: 'space-between' }}><T muted size={13}>{t('studioListensAll')}</T><T size={13} weight="bold">{short(x.listens)}</T></View>
          <View style={{ flexDirection: dir, justifyContent: 'space-between' }}><T muted size={13}>{t('studioLikes')}</T><T size={13} weight="bold">{short(x.likes)}</T></View>
        </View>
      ) : null}
    </View>
  );

  const stat = (label: string, value: number) => (
    <View style={[card, { flex: 1, minWidth: '45%' as any, padding: 16, gap: 6 }]}>
      <T muted size={13}>{label}</T>
      <T weight="bold" size={24}>{short(value)}</T>
    </View>
  );
  const chart = () => {
    const max = Math.max(1, ...(data?.daily || []).map((d) => d.listeners));
    return (
      <View style={[card, { padding: 16, gap: 12 }]}>
        <View style={{ flexDirection: dir, justifyContent: 'space-between' }}>
          <T weight="bold" size={15}>{t('studioLast28')}</T>
          <T muted size={13}>{t('studioToday', { n: data?.stats.today || 0 })}</T>
        </View>
        <View style={{ height: 110, flexDirection: 'row', alignItems: 'flex-end', gap: 3, direction: 'ltr' } as any}>
          {(data?.daily || []).map((d, i, all) => (
            <View key={d.day} style={{ flex: 1, height: Math.max(3, (d.listeners / max) * 110), borderRadius: 3, backgroundColor: i === all.length - 1 ? colors.text : colors.muted, opacity: d.listeners ? 1 : 0.35 }} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', direction: 'ltr' } as any}>
          <T muted size={11}>{data?.daily[0]?.day.slice(5)}</T>
          <T muted size={11}>{data?.daily[(data?.daily.length || 1) - 1]?.day.slice(5)}</T>
        </View>
      </View>
    );
  };

  const published = (tracks || []).filter((x) => x.published);
  const body = () => {
    if (!data || !a) return <View style={{ padding: 40, alignItems: 'center' }}>{error ? <T muted size={14} style={{ textAlign: 'center' }}>{error}</T> : <ActivityIndicator color={colors.muted} />}</View>;

    if (tab === 'dashboard') return (
      <View style={{ gap: 22 }}>
        {/* The channel: picture, name and the big followers number. */}
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 16 }}>
          <Avatar name={a.name} uri={a.avatar || undefined} size={96} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}>
              <T weight="bold" size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{a.name}</T>
              {a.verified || a.owner ? <VerifiedBadge size={15} owner={a.owner} /> : null}
            </View>
            <T weight="bold" size={30}>{data.stats.followers.toLocaleString('en-US')}</T>
            <T muted size={14}>{t('studioTotalFollowers')}</T>
          </View>
        </View>
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: dir, justifyContent: 'space-between', alignItems: 'baseline' }}>
            <T weight="bold" size={20}>{t('studioAnalytics')}</T>
            <T muted size={13}>{t('studioLast28Short')}</T>
          </View>
          <View style={{ flexDirection: dir, gap: 10 }}>
            {stat(t('studioListenersMonth'), data.stats.monthly)}
            {stat(t('studioSubscribers'), data.stats.subscribers)}
          </View>
        </View>
        <TopListeners />
        <View style={{ gap: 12 }}>
          <T weight="bold" size={17}>{t('studioLatest')}</T>
          {!tracks ? <ActivityIndicator color={colors.muted} /> : published.slice(0, 5).map((x) => contentRow(x, true))}
        </View>
      </View>
    );

    if (tab === 'content') {
      const list = (tracks || []).filter((x) => (kind === 'releases' ? x.release : !x.release));
      return (
        <View style={{ gap: 14 }}>
          <View style={{ flexDirection: dir, gap: 6, padding: 3, borderRadius: 20, backgroundColor: colors.raised }}>
            {([['frequencies', t('frequencies')], ['releases', t('studioReleases')]] as const).map(([key, label]) => (
              <Press key={key} onPress={() => setKind(key)} scaleTo={0.96} style={{ flex: 1, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: kind === key ? colors.accent : 'transparent' }}>
                <T weight="bold" size={14} style={{ color: kind === key ? colors.accentText : colors.text }}>{label}</T>
              </Press>
            ))}
          </View>
          {!tracks ? <ActivityIndicator color={colors.muted} /> : !list.length ? <T muted size={14} style={{ textAlign: 'center', marginTop: 20 }}>{t('studioNoItems')}</T> : list.map((x) => contentRow(x))}
        </View>
      );
    }

    if (tab === 'analytics') {
      const top = [...(tracks || [])].sort((x, y) => y.listens28 - x.listens28).slice(0, 10);
      return (
        <View style={{ gap: 14 }}>
          <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 10 }}>
            {stat(t('studioListenersMonth'), data.stats.monthly)}
            {stat(t('studioFollowers'), data.stats.followers)}
            {stat(t('studioSubscribers'), data.stats.subscribers)}
            {stat(t('studioFrequencies'), data.stats.frequencies)}
          </View>
          {chart()}
          {/* Your songs on Waves, like TikTok's sound pages for artists. */}
          {sounds ? (
            <View style={{ gap: 12, marginTop: 6 }}>
              <T weight="bold" size={17}>{t('studioOnWaves')}</T>
              <View style={{ flexDirection: dir, gap: 10 }}>
                {stat(t('studioWavesUsing'), sounds.waves)}
                {stat(t('studioWavesViews'), sounds.views)}
              </View>
              {!sounds.waves ? <T muted size={13}>{t('studioNoWavesYet')}</T> : null}
              {sounds.sounds.map((s) => {
                const x = (tracks || []).find((tr) => tr.id === s.trackId);
                if (!x) return null;
                return (
                  <Press key={s.trackId} onPress={() => router.push({ pathname: '/sound', params: { id: String(s.trackId) } })} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12 }}>
                    {x.artwork ? <Image source={{ uri: x.artwork }} style={{ width: 40, height: 40, borderRadius: 6 }} contentFit="cover" /> : <View style={{ width: 40, height: 40, borderRadius: 6, backgroundColor: colors.raised }} />}
                    <View style={{ flex: 1 }}>
                      <T size={14} numberOfLines={1}>{x.title}</T>
                      <T muted size={12}>{t('studioWavesCount', { n: short(s.waves) })} · {t('studioViewsCount', { n: short(s.views) })}</T>
                    </View>
                  </Press>
                );
              })}
              {sounds.top.length ? (
                <RowScroll contentContainerStyle={{ gap: 8, flexDirection: dir }}>
                  {sounds.top.map((w) => (
                    <Press key={w.id} onPress={() => router.push({ pathname: '/wave', params: { id: String(w.id) } })} scaleTo={0.96} style={{ width: 96, height: 136, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.raised }}>
                      {w.poster ? <Image source={{ uri: w.poster }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" /> : null}
                      <View style={{ position: 'absolute', left: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                        <Icon name="play" size={11} color="#fff" />
                        <T weight="bold" size={12} style={{ color: '#fff' }}>{short(w.views)}</T>
                      </View>
                    </Press>
                  ))}
                </RowScroll>
              ) : null}
            </View>
          ) : null}
          <T weight="bold" size={17} style={{ marginTop: 6 }}>{t('studioTop')}</T>
          {top.map((x, i) => (
            <Press key={x.id} onPress={() => router.push({ pathname: '/studio-track', params: { id: String(x.id) } })} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12 }}>
              <T muted size={14} style={{ width: 20, textAlign: 'center' }}>{i + 1}</T>
              {x.artwork ? <Image source={{ uri: x.artwork }} style={{ width: 44, height: 44, borderRadius: 6 }} contentFit="cover" /> : <View style={{ width: 44, height: 44, borderRadius: 6, backgroundColor: colors.raised }} />}
              <T size={14} numberOfLines={1} style={{ flex: 1 }}>{x.title}</T>
              <T weight="bold" size={14}>{short(x.listens28)}</T>
            </Press>
          ))}
        </View>
      );
    }

    if (tab === 'community') return (
      <View style={{ gap: 14 }}>
        {/* Write a post: it shows on the artist page and in followers' Home, and alerts every follower. */}
        <View style={[card, { padding: 14, gap: 12 }]}>
          <TextInput value={draft} onChangeText={setDraft} multiline maxLength={1000} placeholder={t('postPlaceholder')} placeholderTextColor={colors.faint}
            style={{ minHeight: 90, color: colors.text, fontFamily: font.medium, fontSize: 15, textAlignVertical: 'top', writingDirection: 'auto' as any }} />
          {draftImage ? (
            <View>
              <Image source={{ uri: draftImage.uri }} style={{ width: '100%', height: 180, borderRadius: 12 }} contentFit="cover" autoplay />
              <Press onPress={() => setDraftImage(null)} style={{ position: 'absolute', top: 8, right: 8 }} hitSlop={8}><Icon name="close-circle" size={26} color="#fff" /></Press>
            </View>
          ) : null}
          {poll ? (
            <View style={{ gap: 6 }}>
              {poll.map((o, i) => (
                <TextInput key={i} value={o} onChangeText={(v) => setPoll(poll.map((x, j) => (j === i ? v : x)))} maxLength={60} placeholder={t('pollOption', { n: i + 1 })} placeholderTextColor={colors.faint}
                  style={{ height: 40, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.line, color: colors.text, fontFamily: font.medium, fontSize: 14, writingDirection: 'auto' as any }} />
              ))}
              {poll.length < 4 ? <Press onPress={() => setPoll([...poll, ''])} hitSlop={6}><T muted size={13}>+ {t('pollOption', { n: poll.length + 1 })}</T></Press> : null}
            </View>
          ) : null}
          {tracks?.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {tracks.filter((x) => x.published).slice(0, 15).map((x) => (
                <Press key={x.id} onPress={() => setDraftTrack(draftTrack === x.id ? null : x.id)} scaleTo={0.95}
                  style={{ width: 72, gap: 4, opacity: draftTrack && draftTrack !== x.id ? 0.45 : 1 }}>
                  <Image source={{ uri: x.artwork }} style={{ width: 72, height: 72, borderRadius: 8, borderWidth: draftTrack === x.id ? 2 : 0, borderColor: colors.text }} contentFit="cover" />
                  <T size={11} numberOfLines={1}>{x.title}</T>
                </Press>
              ))}
            </ScrollView>
          ) : null}
          <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between' }}>
            <Press onPress={pickPostImage} hitSlop={8} style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}>
              <Icon name="image-outline" size={22} /><T weight="bold" size={14}>{t('addPhoto')}</T>
            </Press>
            <Press onPress={() => setPoll(poll ? null : ['', ''])} hitSlop={8} style={{ flexDirection: dir, alignItems: 'center', gap: 6 }}>
              <Icon name="stats-chart-outline" size={20} color={poll ? colors.text : colors.muted} /><T weight="bold" size={14} style={{ color: poll ? colors.text : colors.muted }}>{t('addPoll')}</T>
            </Press>
            <GlassText label={t('postIt')} onPress={publishPost} busy={posting} disabled={!draft.trim() && !draftImage} />
          </View>
        </View>
        <T muted size={12}>{t('postHint')}</T>
        {posts === null ? <ActivityIndicator color={colors.muted} /> : posts.map((p) => <PostCard key={p.id} post={p} onDelete={() => deletePost(p.id)} />)}
      </View>
    );

    if (tab === 'tools') return <StudioTools tracks={tracks} />;

    // Customize: how the artist page looks.
    return (
      <View style={{ gap: 22 }}>
        <View style={[card, { overflow: 'hidden' }]}>
          <Press onPress={() => upload('cover')} scaleTo={0.99} style={{ height: 130, backgroundColor: colors.bg }}>
            {a.cover ? <Image source={{ uri: a.cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
            <View style={{ position: 'absolute', bottom: 8, right: 8 }}><GlassText label={uploading === 'cover' ? '…' : t('studioCover')} onPress={() => upload('cover')} busy={uploading === 'cover'} /></View>
          </Press>
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 14, padding: 14 }}>
            <Press onPress={() => upload('avatar')} scaleTo={0.95}>
              <Avatar name={a.name} uri={a.avatar || undefined} size={72} />
              {uploading === 'avatar' ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 36, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#fff" /></View> : null}
            </Press>
            <Press onPress={() => upload('avatar')} hitSlop={6}><T weight="bold" size={14}>{t('studioPicture')}</T></Press>
          </View>
        </View>

        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: dir, justifyContent: 'space-between', alignItems: 'center' }}>
            <T weight="bold" size={17}>{t('usernameLabel')}</T>
            {handleDirty ? <GlassText label={t('save')} onPress={() => patchStudio({ username: handle }, () => { setHandleDirty(false); account.reload().catch(() => {}); })} busy={saving} /> : null}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, height: 50, borderRadius: 14, backgroundColor: colors.raised, direction: 'ltr' } as any}>
            <T muted size={16}>@</T>
            <TextInput value={handle} onChangeText={(v) => { setHandle(cleanUsername(v, 24)); setHandleDirty(true); }}
              autoCapitalize="none" autoCorrect={false} maxLength={24}
              style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 16, paddingHorizontal: 4, textAlign: 'left' }} />
          </View>
        </View>

        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: dir, justifyContent: 'space-between', alignItems: 'center' }}>
            <T weight="bold" size={17}>{t('studioAbout')}</T>
            {bioDirty ? <GlassText label={t('save')} onPress={() => patchStudio({ bio }, () => setBioDirty(false))} busy={saving} /> : null}
          </View>
          <TextInput value={bio} onChangeText={(v) => { setBio(v); setBioDirty(true); }} multiline maxLength={1500}
            style={{ minHeight: 120, padding: 14, borderRadius: 14, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 15, textAlignVertical: 'top', writingDirection: 'auto' as any }} />
        </View>

        <View style={[card, { flexDirection: dir, alignItems: 'center', gap: 14, padding: 16 }]}>
          <View style={{ flex: 1, gap: 4 }}>
            <T weight="bold" size={15}>{t('studioAudio')}</T>
            <T muted size={13}>{t('studioAudioHint')}</T>
          </View>
          <Switch value={a.audioOk} onValueChange={setAudio} />
        </View>

        <Press onPress={() => router.push({ pathname: '/artist', params: { id: String(a.id) } })} scaleTo={0.96}
          style={{ alignSelf: 'center', height: 48, paddingHorizontal: 30, borderRadius: 24, borderWidth: 1, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={15}>{t('studioViewPage')}</T>
        </Press>
      </View>
    );
  };

  const tabs: [Tab, string, any][] = [
    ['dashboard', t('studioDashboard'), 'grid'],
    ['content', t('studioContent'), 'albums-outline'],
    ['analytics', t('studioAnalyticsTab'), 'bar-chart-outline'],
    ['community', t('studioCommunity'), 'people-outline'],
    ['tools', t('studioTools'), 'construct-outline'],
    ['customize', t('studioCustomize'), 'brush-outline'],
  ];

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Header: LuKa Studio, add, and the account picture (or back, when opened as a listener). */}
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10, flexDirection: dir, alignItems: 'center', gap: 12 }}>
        {<GlassIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} label={t('back')} />}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, direction: 'ltr' } as any}>
          <Image source={require('../../assets/icon.png')} style={{ width: 30, height: 30, borderRadius: 15 }} />
          <T weight="bold" size={24}>Studio</T>
        </View>
        <Press onPress={addNew} hitSlop={8} scaleTo={0.9} accessibilityLabel={t('studioAdd')}>
          <Icon name="add-circle-outline" size={30} />
        </Press>
        {artistMode ? (
          <Press onPress={switchAccount} scaleTo={0.9} hitSlop={8}>
            <Avatar name={a?.name || account.listener?.artist?.name || ''} uri={a?.avatar || account.listener?.artist?.avatar || undefined} size={34} />
          </Press>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 100 }} keyboardShouldPersistTaps="handled">
        {body()}
      </ScrollView>

      {/* Bottom tabs, like YouTube Studio. */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 4, paddingTop: 8, flexDirection: dir, backgroundColor: colors.bg, borderTopWidth: 0.5, borderTopColor: colors.faint }}>
        {tabs.map(([key, label, icon]) => (
          <Press key={key} onPress={() => setTab(key)} scaleTo={0.92} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
            <Icon name={icon} size={24} color={tab === key ? colors.text : colors.muted} />
            <T size={11} weight={tab === key ? 'bold' : 'medium'} style={{ color: tab === key ? colors.text : colors.muted }}>{label}</T>
          </Press>
        ))}
      </View>
    </KeyboardAvoidingView>
  );
}
