// Under the player (like SoundCloud): the song's numbers, Repost, and comments written at a second of the song.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, TextInput, View } from 'react-native';
import { useAccount } from '../lib/account';
import { myPicture } from '../lib/myProfile';
import { api, peek } from '../lib/api';
import { useProgress } from '../lib/player';
import { useSettings } from '../lib/settings';
import { ink } from '../lib/themes';
import { ago, compact, toggleRepost, useTrackStats, type Person } from '../lib/social';
import { useFresh } from '../lib/fresh';
import { Avatar, Icon, Press, T } from './ui';

type Comment = { id: number; body: string; at: number | null; created: string; mine: boolean; person: Person | null; reply?: string; hearted?: boolean };
const clock = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

export function Comments({ trackId }: { trackId: number }) {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const { position } = useProgress();
  const { stats, setStats } = useTrackStats(trackId, account.token);
  const [comments, setComments] = useState<Comment[]>(peek<{ comments: Comment[] }>(`/api/app/s/comments/${trackId}`, account.token)?.comments || []);
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const load = () => api<{ comments: Comment[] }>(`/api/app/s/comments/${trackId}`, { token: account.token }).then((r) => setComments(r.comments)).catch(() => {});
  useFresh(load, { every: 10 });
  useEffect(() => { setComments(peek<{ comments: Comment[] }>(`/api/app/s/comments/${trackId}`, account.token)?.comments || []); setOpen(false); load(); }, [trackId]); // eslint-disable-line react-hooks/exhaustive-deps

  const repost = async () => {
    if (!account.listener) { router.push('/account'); return; }
    if (!stats) return;
    const on = !stats.reposted;
    setStats({ ...stats, reposted: on, reposts: stats.reposts + (on ? 1 : -1) });
    await toggleRepost(trackId, on, account.token).catch(() => setStats(stats));
  };
  const send = async () => {
    if (!account.listener) { router.push('/account'); return; }
    const body = draft.trim();
    if (!body) return;
    setDraft('');
    try {
      await api(`/api/app/s/comments/${trackId}`, { method: 'POST', body: { body, at: Math.floor(position) }, token: account.token });
      if (stats) setStats({ ...stats, comments: stats.comments + 1 });
      load();
    } catch (e: any) { setDraft(body); Alert.alert(e?.message || t('somethingWrong')); }
  };
  const remove = (c: Comment) => Alert.alert(t('deleteComment'), c.body, [
    { text: t('cancel'), style: 'cancel' },
    { text: t('delete'), style: 'default', onPress: async () => { await api(`/api/app/s/comments/c/${c.id}`, { method: 'DELETE', token: account.token }).catch(() => {}); load(); } },
  ]);
  const shown = open ? comments : comments.slice(0, 3);

  return (
    <View style={{ marginTop: 26, gap: 14 }}>
      {/* Plays · likes · comments · reposts, and the Repost button. */}
      <View style={{ flexDirection: dir, alignItems: 'center', gap: 16 }}>
        {[['play-outline', stats?.plays], ['heart-outline', stats?.likes], ['chatbubble-outline', stats?.comments]].map(([icon, n]) => (
          <View key={icon as string} style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>
            <Icon name={icon as any} size={16} color={colors.muted} /><T muted size={13}>{compact(Number(n) || 0)}</T>
          </View>
        ))}
        <View style={{ flex: 1 }} />
        <Press onPress={repost} scaleTo={0.94} style={{ flexDirection: dir, alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: stats?.reposted ? colors.solid : colors.raised }}>
          <Icon name="repeat" size={16} color={stats?.reposted ? colors.solidText : colors.text} />
          <T weight="bold" size={13} style={{ color: stats?.reposted ? colors.solidText : colors.text }}>{compact(stats?.reposts || 0)}</T>
        </Press>
      </View>

      <View style={{ borderRadius: 16, backgroundColor: colors.raised, padding: 14, gap: 12 }}>
        <T weight="bold" size={16}>{t('comments')}{stats?.comments ? ' · ' + stats.comments : ''}</T>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
          {account.asArtist && account.listener?.artist
            ? <Avatar name={account.listener.artist.name} uri={account.listener.artist.avatar || undefined} size={30} />
            : <Avatar name={account.listener?.name || '?'} uri={myPicture(account.listener)} size={30} />}
          <TextInput value={draft} onChangeText={setDraft} placeholder={t('commentAt', { time: clock(position) })} placeholderTextColor={colors.faint} maxLength={500} returnKeyType="send" onSubmitEditing={send}
            style={{ flex: 1, height: 38, paddingHorizontal: 12, borderRadius: 19, backgroundColor: colors.bg, color: colors.text, ...font.medium, fontSize: 14, writingDirection: 'auto' as any }} />
          {draft.trim() ? <Press onPress={send} hitSlop={8}><Icon name="arrow-up-circle" size={30} /></Press> : null}
        </View>
        {shown.map((c) => (
          <Press key={c.id} onLongPress={() => remove(c)} onPress={() => c.person && router.push({ pathname: '/wave-profile', params: { kind: 'person', id: String(c.person.id) } })} scaleTo={0.99} style={{ flexDirection: dir, gap: 10 }}>
            <Avatar name={c.person?.name || '?'} uri={c.person?.avatar || undefined} size={30} />
            <View style={{ flex: 1, gap: 2 }}>
              <T muted size={12}>{c.person?.username ? '@' + c.person.username : c.person?.name}{c.at != null ? ' · ' + clock(c.at) : ''} · {ago(c.created)}</T>
              <T size={14} style={{ writingDirection: 'auto' as any }}>{c.body}</T>
              {c.hearted ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><Icon name="heart" size={12} color={colors.red} /><T muted size={11}>{t('artistHearted')}</T></View> : null}
              {c.reply ? <View style={{ marginTop: 4, gap: 1, borderRadius: 10, padding: 8, backgroundColor: colors.bg }}><T muted size={11}>{t('artistAnswer')}</T><T size={13} style={{ writingDirection: 'auto' as any }}>{c.reply}</T></View> : null}
            </View>
          </Press>
        ))}
        {comments.length > 3 ? <Press onPress={() => setOpen(!open)}><T muted weight="bold" size={13}>{open ? t('showLess') : t('seeAllShort')}</T></Press> : null}
      </View>
    </View>
  );
}
