// Waves settings and privacy, laid out like TikTok's: sections of rounded groups (Activity, Account,
// Visibility, Interactions, Preferences, Login), each row opening its own page — private account,
// blocked accounts, comments (with the filters), mentions, direct messages, reuse of content,
// downloads and liked waves.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, Share, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { Avatar, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { API_BASE, api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';

type S = { private: boolean; comments: string; mentions: string; messages: string; duets: string; downloads: boolean; show_liked: boolean; filter_words: string[]; filter_spam: boolean };
type Page = 'private' | 'blocked' | 'comments' | 'mentions' | 'messages' | 'reuse' | 'downloads' | 'liked';
type Person = { id: number; name: string; username: string; avatar: string };

export default function WaveSettings() {
  const { page } = useLocalSearchParams<{ page?: Page }>();
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [s, setS] = useState<S | null>(peek<{ settings: S }>('/api/app/w/settings', account.token)?.settings || null);
  const [word, setWord] = useState('');
  const [blocked, setBlocked] = useState<Person[] | null>(null);
  useEffect(() => { api<{ settings: S }>('/api/app/w/settings', { token: account.token }).then((r) => setS(r.settings)).catch(() => {}); }, [account.token]);
  useEffect(() => { if (page === 'blocked') api<{ people: Person[] }>('/api/app/s/blocks', { token: account.token }).then((r) => setBlocked(r.people)).catch(() => setBlocked([])); }, [page]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (patch: Partial<S>) => {
    setS((x) => (x ? { ...x, ...patch } : x));
    api('/api/app/w/settings', { method: 'PATCH', body: patch, token: account.token }).catch(() => {});
  };
  const open = (p: Page) => router.push({ pathname: '/wave-settings', params: { page: p } });

  const titles: Record<Page, string> = {
    private: t('privateAccount'), blocked: t('blockedAccounts'), comments: t('commentsTitle'), mentions: t('mentionsTitle'),
    messages: t('directMessages'), reuse: t('reuseContent'), downloads: t('downloadsTitle'), liked: t('likedWavesTitle'),
  };
  const header = (title: string, big = false) => (
    <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12 }}>
      <View style={{ flexDirection: dir, alignItems: 'center', height: 44 }}>
        <Press onPress={() => router.back()} hitSlop={10} style={{ width: 44 }}><Icon name="chevron-back" size={28} flip /></Press>
        {big ? <View style={{ flex: 1 }} /> : <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }} numberOfLines={1}>{title}</T>}
        <View style={{ width: 44 }} />
      </View>
      {big ? <T weight="bold" size={30} style={{ paddingHorizontal: 12, marginTop: 6, marginBottom: 4 }}>{title}</T> : null}
    </View>
  );
  const group = (title: string, children: React.ReactNode) => (
    <View style={{ marginTop: 22, paddingHorizontal: 12 }}>
      {title ? <T muted size={14} style={{ marginBottom: 8, paddingHorizontal: 12 }}>{title}</T> : null}
      <View style={{ borderRadius: 10, backgroundColor: colors.surface, overflow: 'hidden' }}>{children}</View>
    </View>
  );
  const row = (icon: any, label: string, onPress: () => void, value = '', extra?: React.ReactNode, color?: string) => (
    <Press key={label} onPress={onPress} style={{ flexDirection: dir, alignItems: 'center', gap: 14, paddingHorizontal: 16, height: 54 }}>
      <Icon name={icon} size={20} color={color || colors.muted} />
      <T weight="medium" size={16} style={{ flex: 1, color: color || colors.text }} numberOfLines={1}>{label}</T>
      {value ? <T muted size={14} numberOfLines={1}>{value}</T> : null}
      {extra}
      {color ? null : <Icon name="chevron-forward" flip size={17} color={colors.muted} />}
    </Press>
  );
  const toggleRow = (label: string, hint: string, value: boolean, onChange: (v: boolean) => void) => (
    <View key={label} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 }}>
      <View style={{ flex: 1, gap: 3 }}><T weight="medium" size={16}>{label}</T>{hint ? <T muted size={13}>{hint}</T> : null}</View>
      <Switch value={value} onValueChange={onChange} />
    </View>
  );
  const radios = (key: keyof S, title: string, options: [string, string, string?][]) => (
    group(title, options.map(([k, label, hint]) => (
      <Press key={k} onPress={() => save({ [key]: k } as any)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 }}>
        <View style={{ flex: 1, gap: 3 }}><T weight="medium" size={16}>{label}</T>{hint ? <T muted size={13}>{hint}</T> : null}</View>
        <Icon name={String(s?.[key]) === k ? 'radio-button-on' : 'radio-button-off'} size={24} color={String(s?.[key]) === k ? '#fe2c55' : colors.faint} />
      </Press>
    )))
  );
  const label = (key: keyof S, options: [string, string][]) => options.find(([k]) => k === String(s?.[key]))?.[1] || '';
  const who: [string, string][] = [['everyone', t('everyone')], ['followers', t('followersOnly')], ['none', t('noOne')]];
  const commentWho: [string, string][] = [['everyone', t('everyone')], ['followers', t('followersOnly')], ['off', t('noOne')]];
  const messageWho: [string, string][] = [['everyone', t('everyone')], ['followers', t('peopleYouFollowOnly')], ['none', t('noOne')]];

  if (!s) return <View style={{ flex: 1, backgroundColor: colors.bg }}>{header(page ? titles[page] : t('privacyTitle'), !page)}</View>;

  if (page) {
    const addWord = () => { const w = word.trim(); if (w) { save({ filter_words: [...new Set([...s.filter_words, w.toLowerCase()])] }); setWord(''); } };
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {header(titles[page])}
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 60 }}>
          {page === 'private' ? group('', toggleRow(t('privateAccount'), t('privateAccountLong'), s.private, (v) => save({ private: v }))) : null}
          {page === 'liked' ? group('', toggleRow(t('showLikedWaves'), t('showLikedHint'), s.show_liked, (v) => save({ show_liked: v }))) : null}
          {page === 'downloads' ? group('', toggleRow(t('waveDownloads'), t('allowDownloadsWavesHint'), s.downloads, (v) => save({ downloads: v }))) : null}
          {page === 'mentions' ? radios('mentions', t('whoCanMention'), who) : null}
          {page === 'messages' ? radios('messages', t('whoCanMessage'), messageWho) : null}
          {page === 'reuse' ? radios('duets', t('whoCanDuet'), who) : null}
          {page === 'comments' ? (
            <>
              {radios('comments', t('whoCanComment'), commentWho)}
              {group(t('commentFilters'), toggleRow(t('filterSpam'), t('filterSpamHint'), s.filter_spam, (v) => save({ filter_spam: v })))}
              {group(t('filterWords'), (
                <View style={{ padding: 16, gap: 10 }}>
                  <T muted size={13}>{t('filterWordsHint')}</T>
                  <View style={{ flexDirection: dir, gap: 8 }}>
                    <TextInput value={word} onChangeText={setWord} placeholder={t('addWord')} placeholderTextColor={colors.faint} maxLength={30} onSubmitEditing={addWord}
                      style={{ flex: 1, height: 40, paddingHorizontal: 12, borderRadius: 8, backgroundColor: colors.bg, color: colors.text, fontFamily: font.medium, fontSize: 14, outlineStyle: 'none' } as any} />
                    <Press onPress={addWord} style={{ paddingHorizontal: 14, height: 40, borderRadius: 8, backgroundColor: colors.text, justifyContent: 'center' }}>
                      <T weight="bold" size={13} style={{ color: colors.bg }}>{t('add')}</T>
                    </Press>
                  </View>
                  <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 6 }}>
                    {s.filter_words.map((w) => (
                      <Press key={w} onPress={() => save({ filter_words: s.filter_words.filter((x) => x !== w) })} style={{ flexDirection: dir, alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 30, borderRadius: 15, backgroundColor: colors.bg }}>
                        <T size={13}>{w}</T><Icon name="close" size={13} color={colors.muted} />
                      </Press>
                    ))}
                  </View>
                </View>
              ))}
            </>
          ) : null}
          {page === 'blocked' ? (
            blocked === null ? null : !blocked.length ? <T muted style={{ textAlign: 'center', marginTop: 60 }}>{t('noBlocked')}</T> : group('', blocked.map((p) => (
              <View key={p.id} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
                <Avatar name={p.name} uri={p.avatar || undefined} size={44} />
                <View style={{ flex: 1 }}><T weight="bold" size={15} numberOfLines={1}>{p.name}</T>{p.username ? <T muted size={13}>@{p.username}</T> : null}</View>
                <Press onPress={() => { api(`/api/app/s/messages/${p.id}/block`, { method: 'DELETE', token: account.token }).catch(() => {}); setBlocked((l) => (l || []).filter((x) => x.id !== p.id)); }}
                  style={{ paddingHorizontal: 14, height: 34, borderRadius: 6, backgroundColor: colors.bg, justifyContent: 'center' }}>
                  <T weight="bold" size={13}>{t('unblock')}</T>
                </Press>
              </View>
            )))
          ) : null}
        </ScrollView>
      </View>
    );
  }

  const me = account.listener;
  const shareProfile = () => {
    const link = me?.artist ? `${API_BASE}/a/${me.artist.id}` : `${API_BASE}/u/${me?.id}`;
    Share.share({ message: (me?.name || '') + '\n' + link, url: link }).catch(() => {});
  };
  const signOut = () => Alert.alert(t('signOut'), '', [{ text: t('cancel'), style: 'cancel' }, { text: t('signOut'), style: 'destructive', onPress: () => { account.signOut(); router.back(); } }]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {header(t('privacyTitle'), true)}
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        {group(t('activity'), <>
          {row('albums', t('managePosts'), () => router.push('/wave-profile'))}
          {row('notifications', t('activity'), () => router.push('/wave-activity'))}
          {row('bookmark', t('savedWaves'), () => router.push({ pathname: '/wave', params: { list: 'saved' } }))}
          {row('heart', t('likedWavesTitle'), () => router.push({ pathname: '/wave', params: { list: 'liked' } }))}
        </>)}
        {group(t('account'), <>
          {row('person', t('account'), () => router.push('/account'))}
          {row('create', t('editProfile'), () => router.push('/wave-edit-profile'))}
          {row('arrow-redo', t('shareProfile'), shareProfile)}
        </>)}
        {group(t('visibility'), <>
          {row('lock-closed', t('privateAccount'), () => open('private'), s.private ? t('on') : t('off'))}
          {row('ban', t('blockedAccounts'), () => open('blocked'))}
        </>)}
        {group(t('interactions'), <>
          {row('chatbubble-ellipses', t('commentsTitle'), () => open('comments'), label('comments', commentWho))}
          {row('at', t('mentionsTitle'), () => open('mentions'), label('mentions', who))}
          {row('paper-plane', t('directMessages'), () => open('messages'), label('messages', messageWho))}
          {row('copy', t('reuseContent'), () => open('reuse'), label('duets', who))}
          {row('download', t('downloadsTitle'), () => open('downloads'), s.downloads ? t('on') : t('off'))}
          {row('heart', t('likedWavesTitle'), () => open('liked'), s.show_liked ? t('everyone') : t('onlyMe'))}
        </>)}
        {group(t('preferences'), <>
          {row('chatbubbles', t('messages'), () => router.push('/messages'))}
          {row('settings', t('appSettings'), () => router.push('/settings'))}
        </>)}
        {me ? group(t('login'), <>
          {row('swap-horizontal', t('switchAccount'), () => router.push('/account'), '', <Avatar name={me.name} uri={me.avatar || undefined} size={30} />)}
          {row('log-out', t('signOut'), signOut, '', null, '#fe2c55')}
        </>) : null}
        <T muted size={13} style={{ textAlign: 'center', marginTop: 28 }}>v{Constants.expoConfig?.version || ''}</T>
      </ScrollView>
    </View>
  );
}
