// Messages (like SoundCloud): your conversations, newest first, a filter (all or unread), a search,
// and a button to start a new message. The list shows at once from memory, then refreshes.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Glass, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { useSettings } from '../lib/settings';
import { ago, loadInbox, refreshUnread, useInbox, warmChat } from '../lib/social';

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
  const [q, setQ] = useState('');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [menu, setMenu] = useState(false);
  useFocusEffect(useCallback(() => { loadInbox().then(refreshUnread); }, []));
  const needle = q.trim().toLowerCase();
  const shown = (threads || [])
    .filter((x) => !onlyUnread || x.unread > 0)
    .filter((x) => !needle || (x.person.name + ' ' + x.person.username + ' ' + x.body).toLowerCase().includes(needle));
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
        {!threads ? <ActivityIndicator color={colors.muted} style={{ marginTop: 30 }} /> : !shown.length ? <T muted style={{ textAlign: 'center', marginTop: 30 }}>{t('noMessages')}</T> : shown.map((x) => (
          <Press key={x.person.id} onPressIn={() => warmChat(x.person.id)} onPress={() => { setMenu(false); router.push({ pathname: '/chat', params: { id: String(x.person.id) } }); }} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 10 }}>
            <Avatar name={x.person.name} uri={x.person.avatar || undefined} size={52} />
            <View style={{ flex: 1, gap: 3 }}>
              <View style={{ flexDirection: dir, alignItems: 'center', gap: 5 }}>
                <T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{x.person.name}</T>
                {x.person.verified ? <VerifiedBadge size={13} owner={x.person.owner} /> : null}
              </View>
              <T muted={!x.unread} weight={x.unread ? 'bold' : 'medium'} size={13} numberOfLines={1}>{x.story ? storyLine(x) : /\/wave\?id=\d+\s*$/.test(x.body || '') ? '🎬 ' + t('sentAWave') : x.body || '🎵'} · {ago(x.at)}</T>
            </View>
            {x.unread ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}><T weight="bold" size={11} style={{ color: colors.bg }}>{x.unread}</T></View> : null}
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}
