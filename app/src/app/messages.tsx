// Messages (like SoundCloud): your conversations, newest first, a filter (all or unread), a search,
// and a button to start a new message. The list shows at once from memory, then refreshes.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Glass, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { GroupFace } from '../components/GroupFace';
import { groupNote, groupTitle, loadGroups, useGroups, type GroupRow } from '../lib/groups';
import { useSettings } from '../lib/settings';
import { ago, loadInbox, refreshUnread, searchChats, useInbox, warmChat } from '../lib/social';
import { arrive, reflow } from '../lib/motion';
import Animated from 'react-native-reanimated';

export default function Messages() {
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
  const [q, setQ] = useState('');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [menu, setMenu] = useState(false);
  useFocusEffect(useCallback(() => { loadInbox().then(refreshUnread); loadGroups(account.token); }, [account.token]));
  const needle = q.trim().toLowerCase();
  const shown = (threads || [])
    .filter((x) => !onlyUnread || x.unread > 0)
    .filter((x) => !needle || (x.person.name + ' ' + x.person.username + ' ' + x.body).toLowerCase().includes(needle));
  // Groups sit among the chats, by time (pinned chats stay on top).
  const crews = (groups || []).filter((g) => (!onlyUnread || g.unread > 0) && (!needle || (g.name + ' ' + g.names.join(' ') + ' ' + (g.last?.body || '')).toLowerCase().includes(needle)));
  const all: ({ x: (typeof shown)[number]; g?: undefined } | { g: GroupRow; x?: undefined })[] = ([...shown.map((x) => ({ x })), ...crews.map((g) => ({ g }))] as ({ x: (typeof shown)[number]; g?: undefined } | { g: GroupRow; x?: undefined })[]).sort((a, b) => Number(Boolean(b.x?.pinned)) - Number(Boolean(a.x?.pinned)) || String((b.x || b.g)!.at).localeCompare(String((a.x || a.g)!.at)));
  const said = (g: GroupRow) => { const l = g.last; if (!l) return ''; const by = l.mine ? t('youWord') : l.by; if (l.note) return groupNote(t, l.note, l.mine, l.by, l.body); return (rtl ? '\u200f' : '') + by + ': ' + (l.media ? (l.media === 'photo' ? '📷' : '🎤') : /\/wave\?id=\d+\s*$/.test(l.body) ? '🎬' : l.body || '🎵'); };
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
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
          <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
          <T weight="bold" size={22} style={{ flex: 1, textAlign: 'center' }}>{t('messages')}</T>
          <GlassIcon icon="options-outline" size={40} iconSize={19} onPress={() => setMenu((m) => !m)} label={t('allMessages')} />
          <GlassIcon icon="create-outline" size={40} iconSize={19} onPress={() => router.push('/new-message')} label={t('newMessage')} />
        </View>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 8, height: 42, paddingHorizontal: 14, borderRadius: 21, backgroundColor: colors.raised }}>
          <Icon name="search" size={17} color={colors.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder={t('searchMessages')} placeholderTextColor={colors.faint}
            style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 15, writingDirection: 'auto' } as any} />
        </View>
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
      <ScrollView keyboardShouldPersistTaps="handled" onScrollBeginDrag={() => setMenu(false)} contentContainerStyle={{ padding: 16, gap: 4, paddingBottom: insets.bottom + 120 }}>
        {!threads ? <ActivityIndicator color={colors.muted} style={{ marginTop: 30 }} /> : !all.length && !lines.length ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('noMessages')}</T> : all.map(({ x, g }, i) => g ? (
          <Animated.View key={'g' + g.id} entering={arrive(i)} layout={reflow}>
          <Press onPress={() => { setMenu(false); router.push({ pathname: '/group' as any, params: { id: String(g.id) } }); }} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 10 }}>
            <GroupFace faces={g.faces} size={52} />
            <View style={{ flex: 1, gap: 3 }}>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}><T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{groupTitle(g)}</T><Icon name="people" size={13} color={colors.muted} />{g.muted ? <Icon name="notifications-off" size={12} color={colors.muted} /> : null}</View>
              <T muted={!g.unread} weight={g.unread ? 'bold' : 'medium'} size={13} numberOfLines={1}>{said(g)} · {ago(g.at)}</T>
            </View>
            {g.unread ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}><T weight="bold" size={11} style={{ color: colors.bg }}>{g.unread > 29 ? '29+' : g.unread}</T></View> : null}
          </Press>
          </Animated.View>
        ) : (
          <Animated.View key={x.person.id} entering={arrive(i)} layout={reflow}>
          <Press onPressIn={() => warmChat(x.person.id)} onPress={() => { setMenu(false); router.push({ pathname: '/chat', params: { id: String(x.person.id) } }); }} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 10 }}>
            <Avatar name={x.person.name} uri={x.person.avatar || undefined} size={52} />
            <View style={{ flex: 1, gap: 3 }}>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>
                <T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{x.person.name}</T>
                {x.person.verified ? <VerifiedBadge size={13} owner={x.person.owner} /> : null}
                {x.pinned ? <Icon name="pin" size={12} color={colors.muted} /> : null}
                {x.muted ? <Icon name="notifications-off" size={12} color={colors.muted} /> : null}
              </View>
              <T muted={!x.unread} weight={x.unread ? 'bold' : 'medium'} size={13} numberOfLines={1}>{x.story ? storyLine(x) : x.media ? (x.media === 'photo' ? '📷 ' + t('photoOne') : '🎤 ' + t('voiceNoteWord')) : /\/wave\?id=\d+\s*$/.test(x.body || '') ? '🎬 ' + t('sentAWave') : x.body || '🎵'} · {ago(x.at)}</T>
            </View>
            {x.unread ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}><T weight="bold" size={11} style={{ color: colors.bg }}>{x.unread}</T></View> : null}
          </Press>
          </Animated.View>
        ))}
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
    </View>
  );
}
