// Messages (like SoundCloud): your conversations, newest first, a filter (all or unread), a search,
// and a button to start a new message. The list shows at once from memory, then refreshes.
import { saidOf } from '../lib/systemNotes';
import { says } from '../lib/searchIndex';
import { Streak } from '../components/Streak';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Glass, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { onLive } from '../lib/live';
import { useStories } from '../lib/stories';
import { loadBadge, useBadge } from '../lib/waves';
import { StoryRing, StoryTray } from '../components/StoryTray';
import { loadNotes } from '../lib/notes';
import { Empty } from '../components/Empty';
import { MomentView, type Made, type Run } from '../components/ChatMoment';
import { Count, FACE, InboxRow, InboxShapes, RoundIcon } from '../components/InboxRow';
import { useDrafts } from '../lib/drafts';
import { GroupFace } from '../components/GroupFace';
import { groupNote, groupTitle, loadGroups, patchGroup, useGroups, type GroupRow } from '../lib/groups';
import { useSettings } from '../lib/settings';
import { activeLine, ago, loadInbox, refreshUnread, searchChats, setInbox, useAsking, useInbox, useInboxLost, useWriting, warmChat, type Person, type Thread } from '../lib/social';
import { MenuSheet, toast } from '../components/WaveSheets';
import { apart } from '../lib/words';
import { arrive, reflow } from '../lib/motion';
import Animated from 'react-native-reanimated';
import { ink } from '../lib/themes';

/** Over the chats in Waves' Inbox: the stories, then new followers and everything else that happened. */
function InboxTop() {
  const { t } = useSettings();
  const { token } = useAccount();
  const badge = useBadge();
  type Item = { kind: string; at: string; person: { name: string }; following?: boolean };
  const [a, setA] = useState<{ items: Item[]; seenAt?: string | null; requests?: { count: number } } | null>(() => peek('/api/app/w/activity', token) || null);
  useFocusEffect(useCallback(() => { loadNotes(token); loadBadge(token); api<any>('/api/app/w/activity', { token }).then(setA).catch(() => {}); }, [token]));
  useEffect(() => onLive((n) => { if (n.t === 'alert') { loadBadge(token); api<any>('/api/app/w/activity', { token }).then(setA).catch(() => {}); } }), [token]);
  const items = a?.items || [];
  const said: Record<string, any> = { like: 'likedYourWave', save: 'savedYourWave', likeRepost: 'likedYourRepost', commentLike: 'likedYourComment', repost: 'repostedYourWave', comment: 'commentedOnWave', reply: 'repliedToYou', mention: 'mentionedYou' };
  const first = items[0];
  const what = !first ? t('newFollowersHint') : (first.kind === 'follow' ? t('startedFollowingLine', { name: apart(first.person.name) }) : apart(first.person.name) + ' ' + (said[first.kind] ? t(said[first.kind]) : '')).replace(/[.\s]+$/, '') + ' · ' + ago(first.at);
  const asks = badge.requests || a?.requests?.count || 0;
  return (
    <View>
      <View style={{ marginHorizontal: -16, marginBottom: 8 }}><StoryTray notes /></View>
      {asks ? <InboxRow face={<RoundIcon icon="person-add" color="#4b4d58" />} title={t('followRequests')} line={t(asks === 1 ? 'oneAsksFollow' : 'someAskFollow', { n: asks })} bold end={<Count n={asks} />} onPress={() => router.push('/wave-requests')} /> : null}
      <InboxRow face={<RoundIcon icon="flash" color="#4b4d58" />} title={t('activityAndFollowers')} line={what} bold={badge.activity > 0} end={badge.activity ? <Count n={badge.activity} /> : null} onPress={() => router.push('/wave-activity')} />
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
  const threads = useInbox(); const asks = useAsking();
  const account = useAccount();
  const groups = useGroups();
  const { system } = useBadge();
  const writing = useWriting();
  const typingLine = (words: string) => <T weight="bold" size={14} numberOfLines={1} style={{ color: ink(colors, '#30a14e'), textAlign: rtl ? 'right' : 'left' }}>{words}</T>;
  // What you'd begun writing there.
  const draftLine = (key: string) => (drafts[key] ? <T muted size={14} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}><T weight="bold" size={14} style={{ color: colors.solidInk }}>{t('draft')}: </T>{drafts[key]}</T> : null);
  const [q, setQ] = useState('');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [menu, setMenu] = useState(false);
  // Held down: what can be done with a chat without opening it.
  const [held, setHeld] = useState<Thread | null>(null); const [heldGroup, setHeldGroup] = useState<GroupRow | null>(null);
  const [watching, setWatching] = useState<Run | null>(null);
  const lost = useInboxLost();
  const onGroup = (g: GroupRow, what: 'mute' | 'read' | 'leave', on = true) => {
    patchGroup(g.id, what === 'leave' ? null : what === 'mute' ? { muted: on } : { unread: 0 });
    api(`/api/app/s/groups/${g.id}/${what}`, { method: on ? 'POST' : 'DELETE', token: account.token }).then(() => { refreshUnread(); loadGroups(account.token); }).catch((e: any) => { toast(e?.message || t('somethingWrong')); loadGroups(account.token); });
  };
  const mark = (x: Thread, what: 'pin' | 'mute' | 'unread' | 'archive', on: boolean) => {
    const list = threads || [];
    setInbox(what === 'archive' ? list.filter((y) => y !== x) : list.map((y) => (y === x ? { ...y, ...(what === 'pin' ? { pinned: on } : what === 'mute' ? { muted: on } : { flagged: on, ...(on ? {} : { unread: 0 }) }) } : y)));
    api(`/api/app/s/messages/${x.person.id}/${what}`, { method: on ? 'POST' : 'DELETE', token: account.token }).then(() => { refreshUnread(); loadInbox(); }).catch((e: any) => { toast(e?.message || t('somethingWrong')); loadInbox(); });
  };
  useFocusEffect(useCallback(() => { loadInbox().then(refreshUnread); loadGroups(account.token); }, [account.token]));
  const needle = q.trim().toLowerCase();
  const shown = (threads || [])
    .filter((x) => !onlyUnread || x.unread > 0 || x.flagged)
    .filter((x) => !needle || says(x.person.name + ' ' + x.person.username + ' ' + x.body, needle));
  // Groups sit among the chats, by time (pinned chats stay on top).
  const crews = (groups || []).filter((g) => (!onlyUnread || g.unread > 0) && (!needle || says(g.name + ' ' + g.names.join(' ') + ' ' + (g.last?.body || ''), needle)));
  const all: ({ x: (typeof shown)[number]; g?: undefined } | { g: GroupRow; x?: undefined })[] = ([...shown.map((x) => ({ x })), ...crews.map((g) => ({ g }))] as ({ x: (typeof shown)[number]; g?: undefined } | { g: GroupRow; x?: undefined })[]).sort((a, b) => Number(Boolean(b.x?.pinned)) - Number(Boolean(a.x?.pinned)) || String((b.x || b.g)!.at).localeCompare(String((a.x || a.g)!.at)));
  // LuKaWaves's own notifications have their place right under Activity.
  const sys = waves && system.last && !needle && (!onlyUnread || system.unread) ? system.last : null;
  const sysRow = sys ? (
    <InboxRow key="system" face={<RoundIcon icon="file-tray" color="#4b4d58" />} title={t('systemNotes')} line={saidOf(sys, t).title + ' · ' + ago(sys.at)} bold={system.unread > 0} end={system.unread ? <Count n={system.unread} /> : null} onPress={() => { setMenu(false); router.push('/system' as any); }} />
  ) : null;
  // Nothing new in it: here now or a while ago, else whether yours was seen (like TikTok's list).
  const statusOf = (x: Thread) => (x.unread ? '' : activeLine(x.active, t, 1) || (x.mine ? (x.seen ? t('seen') : t('sentAgo', { ago: ago(x.at) })) : ''));
  const said = (g: GroupRow) => { const l = g.last; if (!l) return ''; const by = l.mine ? t('youWord') : l.by; if (l.note) return groupNote(t, l.note, l.mine, l.by, l.body); return apart(by) + ': ' + apart( (l.media ? (l.media === 'photo' ? '📷' : l.media === 'video' ? '🎥' : l.media === 'poll' ? '📊' : l.media === 'sticker' ? '🌟' : '🎤') : /\/wave\?id=\d+\s*$/.test(l.body) ? '🎬' : l.body || '🎵')); };
  // The chats most likely to be opened are fetched ahead, so each opens full (and can be searched).
  useEffect(() => { const id = setTimeout(() => (threads || []).slice(0, 8).forEach((x) => warmChat(x.person.id)), 600); return () => clearTimeout(id); }, [Boolean(threads)]); // eslint-disable-line react-hooks/exhaustive-deps
  const who = useMemo(() => new Map((threads || []).map((x) => [x.person.id, x.person])), [threads]);
  // Searching: people you have no chat with yet, too.
  const [found, setFound] = useState<Person[]>([]);
  useEffect(() => {
    if (needle.length < 2) { setFound([]); return; }
    const id = setTimeout(() => { api<{ people: Person[] }>('/api/app/people?q=' + encodeURIComponent(needle), { token: account.token }).then((r) => setFound((r.people || []).filter((p) => p.id && p.id !== mineIs && !who.has(p.id)).slice(0, 8))).catch(() => {}); }, 260);
    return () => clearTimeout(id);
  }, [needle, who]); // eslint-disable-line react-hooks/exhaustive-deps
  const lines = useMemo(() => (needle.length > 1 ? searchChats(needle).filter((l) => who.has(l.person)) : []), [needle, who]);
  // The words found, in bold, with a little of what's around them.
  const marked = (body: string) => {
    const flat = body.replace(/\s+/g, ' '); const i = flat.toLowerCase().indexOf(needle);
    if (i < 0) return flat;
    const from = Math.max(0, i - 24);
    return <>{from ? '…' : ''}{flat.slice(from, i)}<T weight="bold" size={13}>{flat.slice(i, i + needle.length)}</T>{flat.slice(i + needle.length, i + needle.length + 60)}</>;
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, gap: 12, zIndex: 2 }}>
        {waves ? (
          <View style={{ flexDirection: dir, alignItems: 'center', height: 40 }}>
            <Press onPress={() => router.push({ pathname: '/new-message', params: { many: '1' } })} hitSlop={8} accessibilityLabel={t('createGroupChat')} style={{ width: 44, height: 40, justifyContent: 'center', alignItems: rtl ? 'flex-end' : 'flex-start' }}><View style={{ width: 31, height: 28, justifyContent: 'center' }}><Icon name="people-outline" size={27} /><View style={{ position: 'absolute', right: -1, bottom: -1, width: 15, height: 15, borderRadius: 8, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}><View style={{ position: 'absolute', width: 11, height: 2.2, borderRadius: 1, backgroundColor: colors.solid }} /><View style={{ position: 'absolute', width: 2.2, height: 11, borderRadius: 1, backgroundColor: colors.solid }} /></View></View></Press>
            <T weight="bold" size={18} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{t('inboxWord')}</T>
            <View style={{ width: 44, flexDirection: dir, justifyContent: 'flex-end' }}>
              <Press onPress={() => { setSearching((x) => !x); setQ(''); }} hitSlop={8} accessibilityLabel={t(searching ? 'cancel' : 'searchMessages')} style={{ height: 40, justifyContent: 'center' }}><Icon name={searching ? 'close' : 'search'} size={24} /></Press>
            </View>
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
            style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 15, writingDirection: 'auto', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
          {q ? <Press onPress={() => setQ('')} hitSlop={10} accessibilityLabel={t('removeWord')}><Icon name="close-circle" size={18} color={colors.muted} /></Press> : null}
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
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" onScrollBeginDrag={() => setMenu(false)} contentContainerStyle={{ padding: 16, paddingTop: waves ? 0 : 8, paddingBottom: insets.bottom + 120 }}>
        {waves && !needle ? <InboxTop /> : null}
        {!needle ? (
          <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', height: 40 }}>
            <T weight="bold" size={16}>{t('messages')}</T>
            <Press onPress={() => router.push('/message-requests' as any)} hitSlop={10}><T weight="bold" size={14.5} style={{ color: asks ? colors.solidInk : colors.muted }}>{t('requestsWord')}{asks ? ` (${asks})` : ''}</T></Press>
          </View>
        ) : null}
        {sysRow}
        {!threads && !lost ? <InboxShapes /> : !threads ? (
          <Empty icon="cloud-offline-outline" title={t('inboxLost')} action={t('tryAgain')} onPress={() => { loadInbox(); loadGroups(account.token); }} />
        ) : !all.length && !lines.length && !found.length && !sysRow ? (
          needle ? <Empty icon="search-outline" title={t('noResultsFor', { q: q.trim() })} said={t('noResultsHint')} />
          : onlyUnread ? <Empty icon="checkmark-done-outline" title={t('allRead')} action={t('allMessages')} onPress={() => setOnlyUnread(false)} />
          : <Empty icon="chatbubbles-outline" title={t('noChatsYet')} said={t('noChatsSaid')} action={t('newMessage')} onPress={() => router.push('/new-message')} />
        ) : all.map(({ x, g }, i) => (g ? (
          <Animated.View key={'g' + g.id} entering={arrive(i)} layout={reflow}>
          <InboxRow face={<GroupFace faces={g.faces} size={FACE} />} title={groupTitle(g)} bold={g.unread > 0 && !g.muted} onPress={() => { setMenu(false); router.push({ pathname: '/group' as any, params: { id: String(g.id) } }); }} onLongPress={() => setHeldGroup(g)}
            marks={<><Icon name="people" size={13} color={colors.muted} />{g.muted ? <Icon name="notifications-off" size={13} color={colors.muted} /> : null}</>}
            line={writing.has('g' + g.id) ? typingLine(t('someoneTyping', { name: writing.get('g' + g.id) || '' })) : draftLine(mineIs + ':g' + g.id) || said(g) + ' · ' + ago(g.at)} end={g.unread ? <Count n={g.unread} quiet={g.muted} /> : null} />
          </Animated.View>
        ) : (
          <Animated.View key={x.person.id} entering={arrive(i)} layout={reflow}>
          <InboxRow title={x.person.name} bold={x.unread > 0 && !x.muted} onPressIn={() => warmChat(x.person.id)} onPress={() => { setMenu(false); router.push({ pathname: '/chat', params: { id: String(x.person.id) } }); }} onLongPress={() => setHeld(x)}
            face={ringOf(x.person.id) ? (
              <Press onPress={() => router.push({ pathname: '/story', params: { key: ringOf(x.person.id)!.key } })} accessibilityLabel={t('yourStory') + ' ' + x.person.name}><StoryRing uri={x.person.avatar || undefined} name={x.person.name} size={FACE + 8} fresh={!ringOf(x.person.id)!.allSeen} close={ringOf(x.person.id)!.closeFriends} /></Press>
            ) : <View><Avatar name={x.person.name} uri={x.person.avatar || undefined} size={FACE} />{x.active?.now ? <View style={{ position: 'absolute', right: 0, bottom: 0, width: 15, height: 15, borderRadius: 8, backgroundColor: '#30d158', borderWidth: 2.5, borderColor: colors.bg }} /> : null}</View>}
            marks={<>{x.person.verified ? <VerifiedBadge of={x.person} tone={x.person.verified} size={14} owner={x.person.owner} /> : null}<Streak s={x.streak} name={x.person.name} size={13} still />{x.pinned ? <View style={{ transform: [{ rotate: '40deg' }] }}><Icon name="pin" size={16} color={colors.muted} /></View> : null}{x.muted ? <Icon name="notifications-off" size={13} color={colors.muted} /> : null}</>}
            line={writing.has('p' + x.person.id) ? typingLine(t('typingWord')) : draftLine(mineIs + ':p' + x.person.id) || <T muted={!x.unread || x.muted} weight={x.unread && !x.muted ? 'bold' : 'regular'} size={14} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}>{statusOf(x) || <>{x.moments?.length && x.unread > 1 ? (x.unread === 2 ? t('twoNewMessages') : t('nNewMessages', { n: x.unread > 4 ? '4+' : x.unread })) : x.story ? storyLine(x) : x.media ? (x.media === 'photo' ? '📷 ' + t('photoOne') : x.media === 'video' ? '🎥 ' + t('videoOne') : x.media === 'poll' ? '📊 ' + t('pollWord') : x.media === 'sticker' ? '🌟 ' + t('stickerWord') : '🎤 ' + t('voiceNoteWord')) : /\/wave\?id=\d+\s*$/.test(x.body || '') ? '🎬 ' + t('sentAWave') : apart(x.body || '🎵')} · {ago(x.at)}</>}</T>}
            end={x.moments?.length ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 12 }}>{x.unread ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: x.muted ? colors.faint : colors.solid }} /> : null}<Press onPress={() => { setMenu(false); setWatching({ person: x.person, shots: x.moments!.map((m) => ({ id: m.id, at: m.at, once: m.media?.once, ...(m.media?.once ? {} : { made: m.media as Made }) })) }); }} hitSlop={12} scaleTo={0.88} accessibilityLabel={t('watchThem') + ' ' + x.person.name} style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center', paddingLeft: 2 }}><Icon name="play" size={15} color={colors.solidText} /></Press></View> : x.unread ? <Count n={x.unread} quiet={x.muted} /> : x.flagged ? <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: colors.solid }} /> : waves ? <Press onPress={() => router.push({ pathname: '/chat', params: { id: String(x.person.id), photo: '1' } })} hitSlop={12} accessibilityLabel={t('photoOne')}><Icon name="camera-outline" size={24} color={colors.muted} /></Press> : null} />
          </Animated.View>
        )))}
        {found.length ? <T weight="bold" size={16} style={{ marginTop: 14, marginBottom: 2 }}>{t('accountsWord')}</T> : null}
        {found.map((p) => <InboxRow key={'f' + p.id} face={<Avatar name={p.name} uri={p.avatar || undefined} size={FACE} />} title={p.name} marks={p.verified ? <VerifiedBadge of={p} tone={p.verified} size={14} owner={p.owner} /> : null} line={p.username ? '@' + p.username : ''} onPress={() => router.push({ pathname: '/chat', params: { id: String(p.id) } })} />)}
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
      <MomentView run={watching} onClose={() => { setWatching(null); loadInbox().then(refreshUnread); }} onCamera={(p) => router.push({ pathname: '/story-create', params: { chat: String(p.id), name: p.name, face: p.avatar || '' } })} />
      <MenuSheet open={Boolean(held)} onClose={() => setHeld(null)} title={held?.person.name} items={held ? [
        held.unread || held.flagged ? { icon: 'mail-open-outline', label: t('markRead'), onPress: () => mark(held, 'unread', false) } : { icon: 'mail-unread-outline', label: t('markUnread'), onPress: () => mark(held, 'unread', true) },
        { icon: held.pinned ? 'pin' : 'pin-outline', label: t(held.pinned ? 'unpinChat' : 'pinChat'), onPress: () => mark(held, 'pin', !held.pinned) },
        { icon: held.muted ? 'notifications-outline' : 'notifications-off-outline', label: t(held.muted ? 'unmuteChat' : 'muteChat'), onPress: () => mark(held, 'mute', !held.muted) },
        { icon: 'archive-outline', label: t('archiveChat'), onPress: () => mark(held, 'archive', true) },
      ] : []} />
      <MenuSheet open={Boolean(heldGroup)} onClose={() => setHeldGroup(null)} title={heldGroup ? groupTitle(heldGroup) : ''} items={heldGroup ? [
        ...(heldGroup.unread ? [{ icon: 'mail-open-outline', label: t('markRead'), onPress: () => onGroup(heldGroup, 'read') }] : []),
        { icon: heldGroup.muted ? 'notifications-outline' : 'notifications-off-outline', label: t(heldGroup.muted ? 'unmuteChat' : 'muteChat'), onPress: () => onGroup(heldGroup, 'mute', !heldGroup.muted) },
        { icon: 'exit-outline', label: t('leaveGroup'), onPress: () => { const g = heldGroup; setTimeout(() => Alert.alert(t('leaveGroup'), groupTitle(g), [{ text: t('cancel'), style: 'cancel' }, { text: t('leaveGroup'), style: 'destructive', onPress: () => onGroup(g, 'leave') }]), 350); } },
      ] as any : []} />
    </View>
  );
}
