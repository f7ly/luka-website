// Messages (like SoundCloud): your conversations, newest first, a filter (all or unread), a search,
// and a button to start a new message. The list shows at once from memory, then refreshes.
import { saidOf } from '../lib/systemNotes';
import { Streak } from '../components/Streak';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Glass, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { onLive } from '../lib/live';
import { useStories } from '../lib/stories';
import { loadBadge, useBadge } from '../lib/waves';
import { StoryRing, StoryTray } from '../components/StoryTray';
import { loadNotes } from '../lib/notes';
import { useDrafts } from '../lib/drafts';
import { GroupFace } from '../components/GroupFace';
import { groupNote, groupTitle, loadGroups, useGroups, type GroupRow } from '../lib/groups';
import { useSettings } from '../lib/settings';
import { activeLine, ago, loadInbox, refreshUnread, searchChats, setInbox, useInbox, useWriting, warmChat, type Thread } from '../lib/social';
import { MenuSheet, toast } from '../components/WaveSheets';
import { arrive, reflow } from '../lib/motion';
import Animated from 'react-native-reanimated';

/** Over the chats in Waves' Inbox: the stories, then new followers and everything else that happened. */
function InboxTop() {
  const { t, colors, rtl } = useSettings();
  const { token } = useAccount();
  const badge = useBadge();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  type Item = { kind: string; at: string; person: { name: string }; following?: boolean };
  const [a, setA] = useState<{ items: Item[]; seenAt?: string | null; requests?: { count: number } } | null>(() => peek('/api/app/w/activity', token) || null);
  useFocusEffect(useCallback(() => { loadNotes(token); loadBadge(token); api<any>('/api/app/w/activity', { token }).then(setA).catch(() => {}); }, [token]));
  useEffect(() => onLive((n) => { if (n.t === 'alert') { loadBadge(token); api<any>('/api/app/w/activity', { token }).then(setA).catch(() => {}); } }), [token]);
  const items = a?.items || [];
  const said: Record<string, any> = { like: 'likedYourWave', commentLike: 'likedYourComment', repost: 'repostedYourWave', comment: 'commentedOnWave', reply: 'repliedToYou', mention: 'mentionedYou' };
  const row = (icon: any, color: string, title: string, line: string, n: number, go: () => void) => (
    <Press onPress={go} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={27} color="#fff" /></View>
      <View style={{ flex: 1, gap: 3 }}><T weight="bold" size={15}>{title}</T><T muted size={13} numberOfLines={1}>{line}</T></View>
      {n ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={11} style={{ color: '#fff' }}>{n > 99 ? '99+' : n}</T></View> : <Icon name="chevron-forward" flip size={17} color={colors.muted} />}
    </Press>
  );
  return (
    <View>
      <View style={{ marginHorizontal: -16, marginBottom: 10 }}><StoryTray notes /></View>
      {a?.requests?.count ? row('person-add', '#8b5cf6', t('followRequests'), String(a.requests.count), a.requests.count, () => router.push('/wave-requests')) : null}
      {row('flash', '#f0527a', t('activityAndFollowers'), items[0] ? (items[0].kind === 'follow' ? t('startedFollowingLine', { name: items[0].person.name }) : items[0].person.name + ' ' + (said[items[0].kind] ? t(said[items[0].kind]) : '')) : t('newFollowersHint'), badge.activity, () => router.push('/wave-activity'))}
    </View>
  );
}

export default function Messages({ waves }: { /** As the Inbox behind Waves' bar: stories, new followers and activity over the chats. */ waves?: boolean }) {
  const drafts = useDrafts(); const mineIs = useAccount().listener?.id || 0;
  const [searching, setSearching] = useState(false);
  const stories = useStories();
  const ringOf = (id: number) => (waves ? stories.find((g) => !g.mine && g.owner.id === id) : undefined);
  const { t, colors, font, rtl } = useSettings();
  // A reply, reaction or answer to a story reads like Instagram's ("Replied to your story").
  const storyLine = (x: { story?: string | null; mine: boolean; body: string }) =>
    x.story === 'share' ? (x.mine ? t('youSentStory') : t('sentYouStory'))
    : x.story === 'react' ? (x.mine ? t('youReactedStory', { e: x.body }) : t('reactedYourStory', { e: x.body }))
      : x.story === 'answer' ? (x.mine ? t('youAnswered') : t('answeredYourQuestion') + ': ' + x.body)
        : (x.mine ? t('youRepliedStory') : t('repliedYourStory')) + ': ' + x.body;
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const threads = useInbox();
  const account = useAccount();
  const groups = useGroups();
  const { system } = useBadge();
  const writing = useWriting();
  const typingLine = (words: string) => <T weight="bold" size={13} numberOfLines={1} style={{ color: '#30a14e', textAlign: rtl ? 'right' : 'left' }}>{words}</T>;
  const [q, setQ] = useState('');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [menu, setMenu] = useState(false);
  // Held down: what can be done with a chat without opening it.
  const [held, setHeld] = useState<Thread | null>(null);
  const mark = (x: Thread, what: 'pin' | 'mute' | 'unread' | 'archive', on: boolean) => {
    const list = threads || [];
    setInbox(what === 'archive' ? list.filter((y) => y !== x) : list.map((y) => (y === x ? { ...y, ...(what === 'pin' ? { pinned: on } : what === 'mute' ? { muted: on } : { flagged: on, ...(on ? {} : { unread: 0 }) }) } : y)));
    api(`/api/app/s/messages/${x.person.id}/${what}`, { method: on ? 'POST' : 'DELETE', token: account.token }).then(() => { refreshUnread(); loadInbox(); }).catch((e: any) => { toast(e?.message || t('somethingWrong')); loadInbox(); });
  };
  useFocusEffect(useCallback(() => { loadInbox().then(refreshUnread); loadGroups(account.token); }, [account.token]));
  const needle = q.trim().toLowerCase();
  const shown = (threads || [])
    .filter((x) => !onlyUnread || x.unread > 0 || x.flagged)
    .filter((x) => !needle || (x.person.name + ' ' + x.person.username + ' ' + x.body).toLowerCase().includes(needle));
  // Groups sit among the chats, by time (pinned chats stay on top).
  const crews = (groups || []).filter((g) => (!onlyUnread || g.unread > 0) && (!needle || (g.name + ' ' + g.names.join(' ') + ' ' + (g.last?.body || '')).toLowerCase().includes(needle)));
  const all: ({ x: (typeof shown)[number]; g?: undefined } | { g: GroupRow; x?: undefined })[] = ([...shown.map((x) => ({ x })), ...crews.map((g) => ({ g }))] as ({ x: (typeof shown)[number]; g?: undefined } | { g: GroupRow; x?: undefined })[]).sort((a, b) => Number(Boolean(b.x?.pinned)) - Number(Boolean(a.x?.pinned)) || String((b.x || b.g)!.at).localeCompare(String((a.x || a.g)!.at)));
  // LuKaMusic's own notifications sit among them too, by time.
  const sys = waves && system.last && !needle && (!onlyUnread || system.unread) ? system.last : null;
  const sysAt = sys ? ((i) => (i < 0 ? all.length : i))(all.findIndex((r) => !r.x?.pinned && String((r.x || r.g)!.at) < sys.at)) : -1;
  const sysRow = sys ? (
    <Press key="system" onPress={() => { setMenu(false); router.push('/system' as any); }} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 10 }}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: '#33343c', alignItems: 'center', justifyContent: 'center' }}><Icon name="file-tray" size={26} color="#fff" /></View>
      <View style={{ flex: 1, gap: 3 }}><T weight="bold" size={15}>{t('systemNotes')}</T><T muted={!system.unread} weight={system.unread ? 'bold' : 'medium'} size={13} numberOfLines={1}>{saidOf(sys, t).title} · {ago(sys.at)}</T></View>
      {system.unread ? <View style={{ width: 10, height: 10, borderRadius: 5, marginHorizontal: 6, backgroundColor: '#fe2c55' }} /> : null}
    </Press>
  ) : null;
  // Nothing new in it: here now or a while ago, else whether yours was seen (like TikTok's list).
  const statusOf = (x: Thread) => (x.unread ? '' : activeLine(x.active, t, 1) || (x.mine ? (x.seen ? t('seen') : t('sentAgo', { ago: ago(x.at) })) : ''));
  const said = (g: GroupRow) => { const l = g.last; if (!l) return ''; const by = l.mine ? t('youWord') : l.by; if (l.note) return groupNote(t, l.note, l.mine, l.by, l.body); return (rtl ? '\u200f' : '') + by + ': ' + (l.media ? (l.media === 'photo' ? '📷' : l.media === 'video' ? '🎥' : l.media === 'poll' ? '📊' : l.media === 'sticker' ? '🌟' : '🎤') : /\/wave\?id=\d+\s*$/.test(l.body) ? '🎬' : l.body || '🎵'); };
  // The chats most likely to be opened are fetched ahead, so each opens full (and can be searched).
  useEffect(() => { const id = setTimeout(() => (threads || []).slice(0, 8).forEach((x) => warmChat(x.person.id)), 600); return () => clearTimeout(id); }, [Boolean(threads)]); // eslint-disable-line react-hooks/exhaustive-deps
  const who = useMemo(() => new Map((threads || []).map((x) => [x.person.id, x.person])), [threads]);
  const lines = useMemo(() => (needle.length > 1 ? searchChats(needle).filter((l) => who.has(l.person)) : []), [needle, who]);
  // The words found, in bold, with a little of what's around them.
  const marked = (body: string) => {
    const flat = body.replace(/\s+/g, ' '); const i = flat.toLowerCase().indexOf(needle);
    if (i < 0) return flat;
    const from = Math.max(0, i - 24);
    return <>{from ? '…' : ''}{flat.slice(from, i)}<T weight="bold" size={13}>{flat.slice(i, i + needle.length)}</T>{flat.slice(i + needle.length, i + needle.length + 60)}</>;
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, gap: 12, zIndex: 2 }}>
        {waves ? (
          <View style={{ flexDirection: dir, alignItems: 'center', height: 32 }}>
            <Press onPress={() => router.push('/find-people' as any)} hitSlop={10} accessibilityLabel={t('findPeople')} style={{ width: 40, alignItems: rtl ? 'flex-end' : 'flex-start' }}><Icon name="person-add-outline" size={24} /></Press>
            <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('inboxWord')}</T>
            <View style={{ width: 40, alignItems: rtl ? 'flex-start' : 'flex-end' }}><Press onPress={() => { setSearching((x) => !x); setQ(''); }} hitSlop={10} accessibilityLabel={t('searchMessages')}><Icon name={searching ? 'close' : 'search'} size={24} /></Press></View>
          </View>
        ) : <View style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
          <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
          <T weight="bold" size={22} style={{ flex: 1, textAlign: 'center' }}>{t('messages')}</T>
          <GlassIcon icon="options-outline" size={40} iconSize={19} onPress={() => setMenu((m) => !m)} label={t('allMessages')} />
          <GlassIcon icon="create-outline" size={40} iconSize={19} onPress={() => router.push('/new-message')} label={t('newMessage')} />
        </View>}
        {waves && !searching ? null : <View style={{ flexDirection: dir, alignItems: 'center', gap: 8, height: 42, paddingHorizontal: 14, borderRadius: 21, backgroundColor: colors.raised }}>
          <Icon name="search" size={17} color={colors.muted} />
          <TextInput autoFocus={Boolean(waves)} value={q} onChangeText={setQ} placeholder={t('searchMessages')} placeholderTextColor={colors.faint}
            style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 15, writingDirection: 'auto' } as any} />
        </View>}
        {menu ? (
          <View style={{ position: 'absolute', top: insets.top + 56, [rtl ? 'left' : 'right']: 60, zIndex: 5 }}>
            <Glass radius={16} style={{ paddingVertical: 6, minWidth: 200 }}>
              {[false, true].map((u) => (
                <Press key={String(u)} onPress={() => { setOnlyUnread(u); setMenu(false); }} style={{ flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11 }}>
                  <View style={{ width: 18 }}>{onlyUnread === u ? <Icon name="checkmark" size={18} /> : null}</View>
                  <T weight="medium" size={15}>{u ? t('unreadOnly') : t('allMessages')}</T>
                </Press>
              ))}
            </Glass>
          </View>
        ) : null}
      </View>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" onScrollBeginDrag={() => setMenu(false)} contentContainerStyle={{ padding: 16, paddingTop: waves ? 2 : 16, gap: waves ? 0 : 4, paddingBottom: insets.bottom + 120 }}>
        {waves && !needle ? <InboxTop /> : null}
        {!threads ? waves ? null : <ActivityIndicator color={colors.muted} style={{ marginTop: 30 }} /> : !all.length && !lines.length && !sysRow ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('noMessages')}</T> : all.map(({ x, g }, i) => [i === sysAt ? sysRow : null, g ? (
          <Animated.View key={'g' + g.id} entering={arrive(i)} layout={reflow}>
          <Press onPress={() => { setMenu(false); router.push({ pathname: '/group' as any, params: { id: String(g.id) } }); }} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 10 }}>
            <GroupFace faces={g.faces} size={52} />
            <View style={{ flex: 1, gap: 3 }}>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}><T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{groupTitle(g)}</T><Icon name="people" size={13} color={colors.muted} />{g.muted ? <Icon name="notifications-off" size={12} color={colors.muted} /> : null}</View>
              {writing.has('g' + g.id) ? typingLine(t('someoneTyping', { name: writing.get('g' + g.id) || '' })) : <T muted={!g.unread} weight={g.unread ? 'bold' : 'medium'} size={13} numberOfLines={1}>{said(g)} · {ago(g.at)}</T>}
            </View>
            {g.unread ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: waves ? '#fe2c55' : colors.text, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}><T weight="bold" size={11} style={{ color: waves ? '#fff' : colors.bg }}>{g.unread > 29 ? '29+' : g.unread}</T></View> : null}
          </Press>
          </Animated.View>
        ) : (
          <Animated.View key={x.person.id} entering={arrive(i)} layout={reflow}>
          <Press onPressIn={() => warmChat(x.person.id)} onPress={() => { setMenu(false); router.push({ pathname: '/chat', params: { id: String(x.person.id) } }); }} onLongPress={() => setHeld(x)} delayLongPress={320} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 10 }}>
            {ringOf(x.person.id) ? (
              <Press onPress={() => router.push({ pathname: '/story', params: { key: ringOf(x.person.id)!.key } })} accessibilityLabel={t('yourStory') + ' ' + x.person.name}><StoryRing uri={x.person.avatar || undefined} name={x.person.name} size={56} fresh={!ringOf(x.person.id)!.allSeen} close={ringOf(x.person.id)!.closeFriends} /></Press>
            ) : <View><Avatar name={x.person.name} uri={x.person.avatar || undefined} size={waves ? 56 : 52} />{x.active?.now ? <View style={{ position: 'absolute', right: 1, bottom: 1, width: 15, height: 15, borderRadius: 8, backgroundColor: '#30d158', borderWidth: 2.5, borderColor: colors.bg }} /> : null}</View>}
            <View style={{ flex: 1, gap: 3 }}>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>
                <T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{x.person.name}</T>
                {x.person.verified ? <VerifiedBadge size={13} owner={x.person.owner} /> : null}
                <Streak s={x.streak} name={x.person.name} size={13} still />
                {x.pinned ? <Icon name="pin" size={12} color={colors.muted} /> : null}
                {x.muted ? <Icon name="notifications-off" size={12} color={colors.muted} /> : null}
              </View>
              {writing.has('p' + x.person.id) ? typingLine(t('typingWord')) : <T muted={!x.unread} weight={x.unread ? 'bold' : 'medium'} size={13} numberOfLines={1}>{drafts[mineIs + ':p' + x.person.id] ? <><T weight="bold" size={13} style={{ color: '#fe2c55' }}>{t('draft')}: </T>{drafts[mineIs + ':p' + x.person.id]}</> : statusOf(x) || <>{x.story ? storyLine(x) : x.media ? (x.media === 'photo' ? '📷 ' + t('photoOne') : x.media === 'video' ? '🎥 ' + t('videoOne') : x.media === 'poll' ? '📊 ' + t('pollWord') : x.media === 'sticker' ? '🌟 ' + t('stickerWord') : '🎤 ' + t('voiceNoteWord')) : /\/wave\?id=\d+\s*$/.test(x.body || '') ? '🎬 ' + t('sentAWave') : x.body || '🎵'} · {ago(x.at)}</>}</T>}
            </View>
            {x.unread ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: waves ? '#fe2c55' : colors.text, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}><T weight="bold" size={11} style={{ color: waves ? '#fff' : colors.bg }}>{x.unread}</T></View> : x.flagged ? <View style={{ width: 11, height: 11, borderRadius: 6, marginHorizontal: 5, backgroundColor: waves ? '#fe2c55' : colors.text }} /> : null}
            {waves && !x.unread && !x.flagged ? <Press onPress={() => router.push({ pathname: '/chat', params: { id: String(x.person.id), photo: '1' } })} hitSlop={10} accessibilityLabel={t('photoOne')}><Icon name="camera-outline" size={24} color={colors.muted} /></Press> : null}
          </Press>
          </Animated.View>
        )])}
        {sysRow && sysAt === all.length ? sysRow : null}
        {lines.length ? <T weight="bold" size={17} style={{ marginTop: 14, marginBottom: 4 }}>{t('inMessages')}</T> : null}
        {lines.map((l) => {
          const p = who.get(l.person)!;
          return (
            <Press key={'l' + l.id} onPress={() => router.push({ pathname: '/chat', params: { id: String(p.id), at: String(l.id) } })} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
              <Avatar name={p.name} uri={p.avatar || undefined} size={40} />
              <View style={{ flex: 1, gap: 2 }}>
                <T weight="bold" size={14} numberOfLines={1}>{l.mine ? t('youWord') : p.name}<T muted size={12}>{'  ' + ago(l.at)}</T></T>
                <T muted size={13} numberOfLines={2}>{marked(l.body)}</T>
              </View>
            </Press>
          );
        })}
      </ScrollView>
      <MenuSheet open={Boolean(held)} onClose={() => setHeld(null)} title={held?.person.name} items={held ? [
        held.unread || held.flagged ? { icon: 'mail-open-outline', label: t('markRead'), onPress: () => mark(held, 'unread', false) } : { icon: 'mail-unread-outline', label: t('markUnread'), onPress: () => mark(held, 'unread', true) },
        { icon: held.pinned ? 'pin' : 'pin-outline', label: t(held.pinned ? 'unpinChat' : 'pinChat'), onPress: () => mark(held, 'pin', !held.pinned) },
        { icon: held.muted ? 'notifications-outline' : 'notifications-off-outline', label: t(held.muted ? 'unmuteChat' : 'muteChat'), onPress: () => mark(held, 'mute', !held.muted) },
        { icon: 'archive-outline', label: t('archiveChat'), onPress: () => mark(held, 'archive', true) },
      ] : []} />
    </View>
  );
}
