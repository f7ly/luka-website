// Batch 1 pieces used in several places: the Canvas behind the player, emoji reactions on a song,
// and an artist's post card (Community).
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { placeOf } from '../lib/coverSize';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useCatalog } from '../lib/catalog';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { useFresh } from '../lib/fresh';
import { Avatar, Press, T, VerifiedBadge, WholeCover } from './ui';

export const REACTIONS = ['🔥', '❤️', '💔', '😮‍💨', '🎧'];

/** The artist's Canvas: a GIF (or picture) or a short video, looping, silent, filling its box. */
export function CanvasView({ uri }: { uri: string }) {
  const video = /\.(mp4|mov)(\?|$)/i.test(uri);
  return video ? <CanvasVideo uri={uri} /> : (
    <Image source={{ uri }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" autoplay />
  );
}

function CanvasVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = true; p.muted = true; p.audioMixingMode = 'mixWithOthers'; p.play(); });
  return <VideoView allowsVideoFrameAnalysis={false} player={player} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" nativeControls={false} allowsPictureInPicture={false} />;
}

/** One row of emoji under the song: tap to react, tap again to take it back. Counts show beside each. */
export function Reactions({ trackId }: { trackId: number }) {
  const { t, colors } = useSettings();
  const account = useAccount();
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [mine, setMine] = useState('');
  const load = useCallback(() => {
    api<{ counts: Record<string, number>; mine: string }>(`/api/app/tracks/${trackId}/reactions`, { token: account.token })
      .then((r) => { setCounts(r.counts || {}); setMine(r.mine || ''); }).catch(() => {});
  }, [trackId, account.token]);
  useEffect(() => { setCounts({}); setMine(''); load(); }, [load]);
  const pick = async (emoji: string) => {
    if (!account.listener) { router.push('/account'); return; }
    const next = mine === emoji ? '' : emoji;
    // Shown at once; the server follows.
    setCounts((c) => {
      const out = { ...c };
      if (mine) out[mine] = Math.max(0, (out[mine] || 1) - 1);
      if (next) out[next] = (out[next] || 0) + 1;
      return out;
    });
    setMine(next);
    try {
      if (next) await api(`/api/app/tracks/${trackId}/reaction`, { method: 'PUT', body: { emoji: next }, token: account.token });
      else await api(`/api/app/tracks/${trackId}/reaction`, { method: 'DELETE', token: account.token });
    } catch { load(); }
  };
  return (
    <View style={{ flexDirection: 'row', gap: 8, marginTop: 14, direction: 'ltr' } as any} accessibilityLabel={t('reactions')}>
      {REACTIONS.map((e) => (
        <Press key={e} haptic onPress={() => pick(e)} scaleTo={0.85}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 34, borderRadius: 17, backgroundColor: mine === e ? colors.accent : colors.raised }}>
          <T size={16}>{e}</T>
          {counts[e] ? <T weight="bold" size={12} style={{ color: mine === e ? colors.accentText : colors.text }}>{counts[e]}</T> : null}
        </Press>
      ))}
    </View>
  );
}

export type Post = { id: number; artistId: number; body: string; image: string; trackId: number | null; at: string; poll?: string[] | null };

// An artist's poll: one vote per account; the bars show after voting.
function Poll({ postId, options }: { postId: number; options: string[] }) {
  const { t, colors } = useSettings();
  const account = useAccount();
  const [result, setResult] = useState<{ counts: number[]; mine: number | null; total: number } | null>(null);
  useEffect(() => { if (account.token) api(`/api/app/x/polls/${postId}`, { token: account.token }).then(setResult).catch(() => {}); }, [postId, account.token]);
  useFresh(() => { if (account.token) api(`/api/app/x/polls/${postId}`, { token: account.token }).then(setResult).catch(() => {}); }, { every: 15 });
  const vote = async (choice: number) => {
    if (!account.listener) { router.push('/account'); return; }
    const before = result;
    const counts = [...(result?.counts || [0, 0, 0, 0])];
    if (result?.mine != null) counts[result.mine] -= 1;
    counts[choice] += 1;
    setResult({ counts, mine: choice, total: (result?.total || 0) + (result?.mine == null ? 1 : 0) });
    try { setResult(await api(`/api/app/x/polls/${postId}`, { method: 'POST', body: { choice }, token: account.token })); } catch { setResult(before); }
  };
  const shown = result?.mine != null;
  return (
    <View style={{ gap: 8 }}>
      {options.map((o, i) => {
        const share = shown && result?.total ? Math.round(100 * (result.counts[i] || 0) / result.total) : 0;
        return (
          <Press key={i} onPress={() => vote(i)} scaleTo={0.98} style={{ height: 40, borderRadius: 10, borderWidth: 1, borderColor: result?.mine === i ? colors.text : colors.line, overflow: 'hidden', justifyContent: 'center', paddingHorizontal: 12 }}>
            {shown ? <View style={{ position: 'absolute', top: 0, bottom: 0, start: 0, width: `${share}%`, backgroundColor: colors.line }} /> : null}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T weight={result?.mine === i ? 'bold' : 'medium'} size={14} numberOfLines={1} style={{ flex: 1 }}>{o}</T>
              {shown ? <T weight="bold" size={13}>{share}%</T> : null}
            </View>
          </Press>
        );
      })}
      {shown ? <T muted size={12}>{t('votes', { n: result?.total || 0 })}</T> : null}
    </View>
  );
}

const ago = (iso: string, ar: boolean) => {
  const m = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return ar ? `قبل ${Math.max(1, m)} د` : `${Math.max(1, m)}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return ar ? `قبل ${h} س` : `${h}h`;
  const d = Math.floor(h / 24);
  return ar ? `قبل ${d} يوم` : `${d}d`;
};

/** An artist's post: picture, name, time, the text, an optional photo/GIF and a song to play. */
export function PostCard({ post, onDelete, width }: { post: Post; onDelete?: () => void; width?: number }) {
  const { t, colors, lang, rtl } = useSettings();
  const catalog = useCatalog();
  const player = usePlayer();
  const artist = catalog.artists.find((a) => a.id === post.artistId);
  const track = post.trackId ? catalog.byId(post.trackId) : undefined;
  const [ratio, setRatio] = useState(1);
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <View style={{ width, borderRadius: 16, backgroundColor: colors.raised, padding: 14, gap: 10 }}>
      <View style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
        <Press onPress={() => artist && router.push({ pathname: '/artist', params: { id: String(artist.id) } })} scaleTo={0.95}>
          <Avatar name={artist?.name || ''} uri={artist?.avatar || undefined} size={36} />
        </Press>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>
            <T weight="bold" size={14} numberOfLines={1} style={{ flexShrink: 1 }}>{artist?.name || ''}</T>
            {artist?.verified || artist?.owner ? <VerifiedBadge page={artist} tone={artist?.verified} size={12} owner={artist?.owner} /> : null}
          </View>
          <T muted size={12}>{ago(post.at, lang === 'ar')}</T>
        </View>
        {onDelete ? <Press onPress={onDelete} hitSlop={10}><T muted size={13}>{t('delete')}</T></Press> : null}
      </View>
      {post.body ? <T size={15} style={{ writingDirection: 'auto' as any }}>{post.body}</T> : null}
      {post.poll?.length ? <Poll postId={post.id} options={post.poll} /> : null}
      {post.image ? (
        <Image source={{ uri: post.image }} style={{ width: '100%', aspectRatio: Math.min(2, Math.max(0.6, ratio)), borderRadius: 12, backgroundColor: colors.bg }} contentFit="cover" autoplay
          onLoad={(e) => { if (e.source?.width && e.source?.height) setRatio(e.source.width / e.source.height); }} />
      ) : null}
      {track ? (
        <Press onPress={() => player.playList([track], track.id)} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 10, padding: 8, borderRadius: 10, backgroundColor: colors.bg }}>
          <WholeCover track={track} room={placeOf(44)} radius={11} />
          <T weight="medium" size={14} numberOfLines={1} style={{ flex: 1 }}>{track.title}</T>
          <T size={16}>▶︎</T>
        </Press>
      ) : null}
    </View>
  );
}
