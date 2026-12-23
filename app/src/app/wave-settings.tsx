// Settings and privacy, laid out like TikTok's: rounded groups (Activity, Account, Visibility,
// Interactions, Preferences, Support & About, Login), each row opening its own page. Every page is
// this screen with ?page=…, so the back gesture walks back through them.
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, Share, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { inWaves, useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { forgetTaste } from '../lib/waves';
import { MenuSheet, toast } from '../components/WaveSheets';

type S = { private: boolean; comments: string; mentions: string; messages: string; duets: string; story_replies?: string; downloads: boolean; show_liked: boolean; show_likes?: boolean; show_following: boolean; viewer_history: boolean; read_status: boolean; show_active?: boolean; safe_mode: boolean; two_step: boolean; filter_words: string[]; filter_spam: boolean; feed_words?: string[]; suggest_me?: boolean };
type Page = 'private' | 'blocked' | 'close' | 'story' | 'story-hide' | 'comments' | 'keywords' | 'mentions' | 'messages' | 'reuse' | 'downloads' | 'liked' | 'faces' | 'following' | 'viewers'
  | 'manage' | 'deleted' | 'manage-visibility' | 'manage-comments' | 'manage-reuse'
  | 'content' | 'feed-words' | 'suggest'
  | 'account' | 'info' | 'security' | 'devices' | 'activity' | 'watch' | 'comment-history' | 'account-history' | 'language' | 'display';
type Person = { id: number; name: string; username: string; avatar: string; at?: string };
type Tile = { id: number; kind: string; poster: string; caption: string; visibility: string; allowComments: boolean; allowReuse: boolean; at: string; removedAt?: string };

export default function WaveSettings() {
  const { page } = useLocalSearchParams<{ page?: Page }>();
  const settings = useSettings();
  const { colors, font, rtl, lang } = settings;
  const t = settings.t;
  const tr = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [s, setS] = useState<S | null>(peek<{ settings: S }>('/api/app/w/settings', account.token)?.settings || null);
  const [data, setData] = useState<any>(null);
  const [word, setWord] = useState('');
  const [switcher, setSwitcher] = useState(false);
  const [ask, setAsk] = useState(false);
  // Read again each time the page comes back on screen, so what was changed deeper in shows here.
  const read = () => api<{ settings: S }>('/api/app/w/settings', { token: account.token }).then((r) => setS(r.settings)).catch(() => {});
  useFocusEffect(useCallback(() => { read(); }, [account.token])); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (patch: Partial<S>) => {
    setS((x) => (x ? { ...x, ...patch } : x));
    api('/api/app/w/settings', { method: 'PATCH', body: patch, token: account.token }).catch(() => { toast(t('somethingWrong')); read(); });
  };
  const open = (p: Page) => router.push({ pathname: '/wave-settings', params: { page: p } });

  // What each page loads.
  const sources: Partial<Record<Page, string>> = {
    blocked: '/api/app/s/blocks', close: '/api/app/w/close-friends', viewers: '/api/app/w/viewers', manage: '/api/app/w/manage',
    'manage-visibility': '/api/app/w/manage', 'manage-comments': '/api/app/w/manage', 'manage-reuse': '/api/app/w/manage',
    deleted: '/api/app/w/manage/deleted', watch: '/api/app/w/history/watch', 'comment-history': '/api/app/w/history/comments',
    'account-history': '/api/app/w/history/account', devices: '/api/app/w/history/account',
  };
  const load = () => {
    // Hiding your story: the people it's hidden from, and your followers to pick from.
    if (page === 'story-hide') {
      Promise.all([api<any>('/api/app/w/stories/hidden', { token: account.token }).catch(() => ({ people: [] })), api<any>(`/api/app/people/${account.listener?.id}/followers`, { token: account.token }).catch(() => ({ people: [] }))])
        .then(([h, f]) => setData({ people: h.people || [], found: (f.people || []).slice(0, 60) }));
      return;
    }
    const src = page && sources[page]; if (src) { const old = peek<any>(src, account.token); if (old) setData(old); api(src, { token: account.token }).then(setData).catch(() => { if (!old) setData({}); }); }
  };
  useEffect(load, [page]); // eslint-disable-line react-hooks/exhaustive-deps

  const titles: Record<Page, string> = {
    story: t('storySettings'), 'story-hide': t('hideStoryFrom'),
    private: t('privateAccount'), blocked: t('blockedAccounts'), close: tr('Close friends', 'الأصدقاء المقربين'), comments: t('commentsTitle'),
    keywords: tr('Filter keywords', 'فلترة الكلمات'), mentions: t('mentionsTitle'), messages: t('directMessages'), reuse: t('reuseContent'),
    downloads: t('downloadsTitle'), liked: t('likedWavesTitle'), faces: t('likesShown'), following: tr('Following list', 'قائمة اللي تتابعهم'), viewers: tr('Viewers', 'المشاهدين'),
    manage: t('managePosts'), deleted: tr('Recently deleted', 'المحذوفة مؤخرًا'), 'manage-visibility': tr('Manage post visibility', 'مين يشوف منشوراتك'),
    'manage-comments': tr('Manage comments permission', 'التعليقات على منشوراتك'), 'manage-reuse': tr('Manage post reuse permission', 'إعادة استخدام منشوراتك'),
    account: t('account'), info: tr('Account information', 'معلومات الحساب'), security: tr('Security & permissions', 'الأمان والأذونات'),
    devices: tr('Manage devices', 'إدارة الأجهزة'), activity: tr('Activity center', 'مركز النشاط'), watch: tr('Watch history', 'سجل المشاهدة'),
    'comment-history': tr('Comment history', 'سجل التعليقات'), 'account-history': tr('Account history', 'سجل الحساب'),
    content: t('contentPrefs'), 'feed-words': t('feedWords'), suggest: t('suggestMe'),
    language: t('language'), display: tr('Display', 'العرض'),
  };
  const header = (title: string, big = false, right?: React.ReactNode) => (
    <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12 }}>
      <View style={{ flexDirection: dir, alignItems: 'center', height: 44 }}>
        <Press onPress={() => router.back()} hitSlop={10} style={{ width: 44 }}><Icon name="chevron-back" size={28} flip /></Press>
        {big ? <View style={{ flex: 1 }} /> : <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }} numberOfLines={1}>{title}</T>}
        <View style={{ width: 44, alignItems: 'flex-end' }}>{right}</View>
      </View>
      {big ? <T weight="bold" size={30} style={{ paddingHorizontal: 12, marginTop: 6, marginBottom: 4 }}>{title}</T> : null}
    </View>
  );
  const group = (title: string, children: React.ReactNode, note?: string) => (
    <View style={{ marginTop: 22, paddingHorizontal: 12 }}>
      {title ? <T muted size={14} style={{ marginBottom: 8, paddingHorizontal: 12 }}>{title}</T> : null}
      <View style={{ borderRadius: 10, backgroundColor: colors.surface, overflow: 'hidden' }}>{children}</View>
      {note ? <T muted size={12} style={{ marginTop: 8, paddingHorizontal: 12 }}>{note}</T> : null}
    </View>
  );
  const row = (icon: any, label: string, onPress: () => void, value = '', extra?: React.ReactNode, color?: string, hint?: string) => (
    <Press key={label} onPress={onPress} style={{ flexDirection: dir, alignItems: 'center', gap: 14, paddingHorizontal: 16, minHeight: 54, paddingVertical: hint ? 10 : 0 }}>
      {icon ? <Icon name={icon} size={20} color={color || colors.muted} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <T weight="medium" size={16} style={{ color: color || colors.text }} numberOfLines={1}>{label}</T>
        {hint ? <T muted size={12}>{hint}</T> : null}
      </View>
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
  const radio = (on: boolean) => <Icon name={on ? 'radio-button-on' : 'radio-button-off'} size={24} color={on ? '#fe2c55' : colors.faint} />;
  const choices = (title: string, value: string, options: [string, string, string?][], pick: (k: string) => void) => (
    group(title, options.map(([k, label, hint]) => (
      <Press key={k} onPress={() => pick(k)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 }}>
        <View style={{ flex: 1, gap: 3 }}><T weight="medium" size={16}>{label}</T>{hint ? <T muted size={13}>{hint}</T> : null}</View>
        {radio(value === k)}
      </Press>
    )))
  );
  const radios = (key: keyof S, title: string, options: [string, string, string?][]) => choices(title, String(s?.[key]), options, (k) => save({ [key]: k } as any));
  const label = (key: keyof S, options: [string, string][]) => options.find(([k]) => k === String(s?.[key]))?.[1] || '';
  const who: [string, string][] = [['everyone', t('everyone')], ['followers', t('followersOnly')], ['none', t('noOne')]];
  const commentWho: [string, string][] = [['everyone', t('everyone')], ['followers', t('followersOnly')], ['off', t('noOne')]];
  const messageWho: [string, string][] = [['everyone', t('everyone')], ['followers', t('peopleYouFollowOnly')], ['none', t('noOne')]];
  const visOptions: [string, string][] = [['everyone', t('everyone')], ['followers', t('followersOnly')], ['friends', tr('Close friends', 'المقربين')], ['me', t('onlyMe')]];
  const when = (at: string) => { try { return new Date(at).toLocaleString(lang === 'ar' ? 'ar' : 'en', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return at; } };
  const personRow = (p: Person, right?: React.ReactNode, onPress?: () => void) => (
    <Press key={p.id} onPress={onPress || (() => router.push({ pathname: '/wave-profile', params: { kind: 'person', id: String(p.id) } }))} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
      <Avatar name={p.name} uri={p.avatar || undefined} size={44} />
      <View style={{ flex: 1 }}><T weight="bold" size={15} numberOfLines={1}>{p.name}</T><T muted size={13} numberOfLines={1}>{p.username ? '@' + p.username : ''}{p.at ? (p.username ? ' · ' : '') + when(p.at) : ''}</T></View>
      {right}
    </Press>
  );
  const empty = (text: string) => <T muted style={{ textAlign: 'center', marginTop: 60, paddingHorizontal: 30 }}>{text}</T>;
  const spinner = <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} />;

  if (!s) return <View style={{ flex: 1, backgroundColor: colors.bg }}>{header(page ? titles[page] : t('privacyTitle'), !page)}</View>;

  if (page) {
    const body = (() => {
      switch (page) {
        case 'private': return <>
          {group('', toggleRow(t('privateAccount'), t('privateAccountLong'), s.private, (v) => save({ private: v })))}
          {s.private ? group('', row('person-add-outline', t('followRequests'), () => router.push('/wave-requests'))) : null}
        </>;
        case 'suggest': return group('', toggleRow(t('suggestMe'), t('suggestMeHint'), s.suggest_me !== false, (v) => save({ suggest_me: v })));
        case 'content': return <>
          {group('', row('funnel-outline', t('feedWords'), () => open('feed-words'), s.feed_words?.length ? String(s.feed_words.length) : t('off')), t('feedWordsHint'))}
          {group('', row('remove-circle-outline', t('lessTitle'), () => router.push('/wave-less' as any)))}
          {group('', row('refresh-outline', t('refreshFeed'), () => setAsk(true)), t('refreshFeedHint'))}
        </>;
        case 'liked': return choices(tr('Who can see your liked waves', 'مين يشوف الموجات اللي عجبتك'), s.show_liked ? 'everyone' : 'me', [['everyone', t('everyone')], ['me', t('onlyMe')]], (k) => save({ show_liked: k === 'everyone' }));
        case 'faces': return group('', toggleRow(t('likesShown'), t('likesShownHint'), s.show_likes !== false, (v) => save({ show_likes: v })));
        case 'following': return choices(tr('Who can see your following list', 'مين يشوف قائمة اللي تتابعهم'), s.show_following ? 'everyone' : 'me', [['everyone', t('everyone')], ['me', t('onlyMe')]], (k) => save({ show_following: k === 'everyone' }));
        case 'downloads': return group('', toggleRow(t('waveDownloads'), t('allowDownloadsWavesHint'), s.downloads, (v) => save({ downloads: v })));
        case 'mentions': return radios('mentions', t('whoCanMention'), who);
        case 'reuse': return <>{radios('duets', t('whoCanDuet'), who)}{group('', row('', tr('Manage post reuse permission', 'إعادة استخدام منشوراتك'), () => open('manage-reuse')))}</>;
        case 'messages': return <>
          {radios('messages', t('whoCanMessage'), messageWho)}
          {group(tr('Message preferences', 'تفضيلات الرسائل'), <>{toggleRow(tr('Activity status', 'حالة النشاط'), tr('People you write to can see when you’re active, and you can see them. Only when both of you have it on.', 'اللي تراسلهم يشوفون متى تكون نشط وأنت تشوفهم، بس إذا الاثنين مفعّلينها.'), s.show_active !== false, (v) => save({ show_active: v }))}{toggleRow(tr('Read status', 'حالة القراءة'), tr('People can see when you have read their messages, and you can see theirs. Only when both of you have it on.', 'الناس يعرفون إنك قريت رسايلهم وأنت تعرف إنهم قروا رسايلك، بس إذا الاثنين مفعّلينه.'), s.read_status !== false, (v) => save({ read_status: v }))}</>)}
          {group(tr('Safety tools', 'أدوات الأمان'), toggleRow(tr('Safe mode', 'الوضع الآمن'), tr('Links from people you don\'t follow stay covered until you tap them.', 'الروابط من ناس ما تتابعهم تبقى مخفية لين تضغط عليها.'), s.safe_mode !== false, (v) => save({ safe_mode: v })))}
          {group('', <>{row('chatbubbles', t('messages'), () => router.push('/messages'))}{row('ban', t('blockedAccounts'), () => open('blocked'))}</>)}
        </>;
        case 'comments': return <>
          {radios('comments', tr('Allow comments from', 'مين يقدر يعلّق'), commentWho)}
          {group(t('commentFilters'), <>
            {toggleRow(tr('Filter unwanted comments', 'فلترة التعليقات المزعجة'), t('filterSpamHint'), s.filter_spam, (v) => save({ filter_spam: v }))}
            {row('', tr('Filter specific keywords', 'فلترة كلمات معيّنة'), () => open('keywords'), s.filter_words.length ? String(s.filter_words.length) : t('off'), null, undefined, t('filterWordsHint'))}
          </>)}
          {group('', row('', tr('Manage comments permission', 'التعليقات على منشوراتك'), () => open('manage-comments')))}
        </>;
        case 'keywords': case 'feed-words': {
          // The same page for both lists: words kept out of your comments, and out of your For You.
          const key = page === 'keywords' ? 'filter_words' as const : 'feed_words' as const;
          const words = s[key] || [];
          const addWord = () => { const w = word.trim(); if (w) { save({ [key]: [...new Set([...words, w.toLowerCase()])] } as Partial<S>); setWord(''); } };
          return group('', (
            <View style={{ padding: 16, gap: 10 }}>
              <T muted size={13}>{page === 'keywords' ? t('filterWordsHint') : t('feedWordsHint')}</T>
              <View style={{ flexDirection: dir, gap: 8 }}>
                <TextInput value={word} onChangeText={setWord} placeholder={t('addWord')} placeholderTextColor={colors.faint} maxLength={30} onSubmitEditing={addWord}
                  style={{ flex: 1, height: 40, paddingHorizontal: 12, borderRadius: 8, backgroundColor: colors.bg, color: colors.text, fontFamily: font.medium, fontSize: 14, outlineStyle: 'none' } as any} />
                <Press onPress={addWord} style={{ paddingHorizontal: 14, height: 40, borderRadius: 8, backgroundColor: colors.text, justifyContent: 'center' }}><T weight="bold" size={13} style={{ color: colors.bg }}>{t('add')}</T></Press>
              </View>
              <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 6 }}>
                {words.map((w) => (
                  <Press key={w} onPress={() => save({ [key]: words.filter((x) => x !== w) } as Partial<S>)} style={{ flexDirection: dir, alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 30, borderRadius: 15, backgroundColor: colors.bg }}>
                    <T size={13}>{w}</T><Icon name="close" size={13} color={colors.muted} />
                  </Press>
                ))}
              </View>
            </View>
          ));
        }
        case 'blocked':
          if (!data) return spinner;
          if (!data.people?.length) return empty(t('noBlocked'));
          return group('', data.people.map((p: Person) => personRow(p, (
            <Press onPress={() => { api(`/api/app/s/messages/${p.id}/block`, { method: 'DELETE', token: account.token }).catch(() => {}); setData({ people: data.people.filter((x: Person) => x.id !== p.id) }); }}
              style={{ paddingHorizontal: 14, height: 34, borderRadius: 6, backgroundColor: colors.bg, justifyContent: 'center' }}><T weight="bold" size={13}>{t('unblock')}</T></Press>
          ))));
        case 'close': {
          if (!data) return spinner;
          const set = async (p: Person, on: boolean) => {
            setData({ friends: on ? [p, ...data.friends] : data.friends.filter((x: Person) => x.id !== p.id), suggested: on ? data.suggested.filter((x: Person) => x.id !== p.id) : [p, ...data.suggested] });
            api('/api/app/w/close-friends', { method: on ? 'PUT' : 'DELETE', body: { id: p.id }, token: account.token }).catch(() => {});
          };
          const tick = (on: boolean, p: Person) => <Press onPress={() => set(p, !on)} hitSlop={8}><Icon name={on ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={on ? '#20d56b' : colors.faint} /></Press>;
          return <>
            <T muted size={13} style={{ paddingHorizontal: 24, marginTop: 12 }}>{tr('Waves and stories set to Close friends show only to the people here.', 'الموجات والقصص اللي تخليها للمقربين تطلع بس للناس اللي هنا.')}</T>
            {group(`${data.friends.length} ${tr('selected', 'مختارين')}`, data.friends.length ? data.friends.map((p: Person) => personRow(p, tick(true, p))) : <T muted style={{ padding: 16 }}>{tr('No one yet', 'ما فيه أحد للحين')}</T>)}
            {data.suggested.length ? group(tr('Suggested', 'مقترحين'), data.suggested.map((p: Person) => personRow(p, tick(false, p)))) : null}
          </>;
        }
        // Stories: who doesn't see them, and who can reply.
        case 'story': return <>
          {group(t('viewingWord'), <>
            {row('eye-off', t('hideStoryFrom'), () => open('story-hide'))}
            {row('star', tr('Close friends', 'الأصدقاء المقربين'), () => open('close'))}
          </>, t('hideStoryFromHint'))}
          {choices(t('allowRepliesFrom'), s.story_replies || 'everyone', [['everyone', t('everyone')], ['followers', t('peopleYouFollowOnly')], ['off', t('noOne')]], (k) => save({ story_replies: k }))}
        </>;
        case 'story-hide': {
          if (!data) return spinner;
          const hidden: Person[] = data.people || [];
          const set = (p: Person, on: boolean) => {
            setData({ ...data, people: on ? [p, ...hidden] : hidden.filter((x) => x.id !== p.id) });
            api(`/api/app/w/stories/hidden/${p.id}`, { method: on ? 'POST' : 'DELETE', token: account.token }).catch(() => {});
          };
          const tick = (on: boolean, p: Person) => <Press onPress={() => set(p, !on)} hitSlop={8}><Icon name={on ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={on ? '#fe2c55' : colors.faint} /></Press>;
          const found: Person[] = (data.found || []).filter((p: Person) => !hidden.some((h) => h.id === p.id));
          const search = (q: string) => {
            setWord(q);
            const term = q.trim().replace(/^@/, '');
            (term ? api<any>('/api/app/w/search?q=' + encodeURIComponent('@' + term), { token: account.token }) : api<any>(`/api/app/people/${account.listener?.id}/followers`, { token: account.token }))
              .then((r) => setData((d: any) => ({ ...d, found: (r.people || []).filter((p: Person) => p.id !== account.listener?.id).slice(0, 30) }))).catch(() => {});
          };
          return <>
            <T muted size={13} style={{ paddingHorizontal: 24, marginTop: 12 }}>{t('hideStoryFromHint')}</T>
            <View style={{ marginHorizontal: 12, marginTop: 14, height: 40, borderRadius: 10, backgroundColor: colors.surface, flexDirection: dir, alignItems: 'center', gap: 8, paddingHorizontal: 12 }}>
              <Icon name="search" size={17} color={colors.muted} />
              <TextInput value={word} onChangeText={search} placeholder={t('search')} placeholderTextColor={colors.muted} autoCapitalize="none" style={{ flex: 1, color: colors.text, fontFamily: font.regular, fontSize: 15, textAlign: rtl ? 'right' : 'left' }} />
            </View>
            {group(`${hidden.length} ${tr('hidden', 'مخفي عنهم')}`, hidden.length ? hidden.map((p) => personRow(p, tick(true, p))) : <T muted style={{ padding: 16 }}>{tr('No one yet', 'ما فيه أحد للحين')}</T>)}
            {found.length ? group(word.trim() ? t('search') : tr('Your followers', 'متابعينك'), found.map((p) => personRow(p, tick(false, p)))) : null}
          </>;
        }
        case 'viewers': return <>
          {group('', toggleRow(tr('Viewer history', 'سجل المشاهدين'), tr('See who viewed your profile in the past 30 days. They see you too, if they have it on.', 'تشوف مين زار بروفايلك آخر 30 يوم، وهم يشوفونك إذا كانوا مفعّلينه.'), s.viewer_history, (v) => { save({ viewer_history: v }); setTimeout(load, 400); }))}
          {s.viewer_history ? (!data ? spinner : data.people?.length ? group('', data.people.map((p: Person) => personRow(p))) : empty(tr('No viewers yet', 'ما فيه زوار للحين'))) : null}
        </>;
        case 'manage': return group('', <>
          {row('trash-outline', tr('Recently deleted', 'المحذوفة مؤخرًا'), () => open('deleted'))}
          {row('eye-outline', tr('Manage post visibility', 'مين يشوف منشوراتك'), () => open('manage-visibility'))}
          {row('chatbubble-outline', tr('Manage comments permission', 'التعليقات على منشوراتك'), () => open('manage-comments'))}
          {row('copy-outline', tr('Manage post reuse permission', 'إعادة استخدام منشوراتك'), () => open('manage-reuse'))}
        </>);
        case 'deleted':
          if (!data) return spinner;
          if (!data.waves?.length) return empty(tr('Waves you delete stay here for 30 days before they are gone for good.', 'الموجات اللي تحذفها تبقى هنا 30 يوم قبل ما تنحذف نهائي.'));
          return <>
            <T muted size={13} style={{ paddingHorizontal: 24, marginTop: 12 }}>{tr('Tap a wave to put it back.', 'اضغط على الموجة عشان ترجّعها.')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 }}>
              {data.waves.map((w: Tile) => {
                const left = Math.max(0, 30 - Math.floor((Date.now() - new Date(w.removedAt || w.at).getTime()) / 864e5));
                return (
                  <Press key={w.id} onPress={() => Alert.alert(tr('Restore this wave?', 'ترجّع الموجة؟'), '', [{ text: t('cancel'), style: 'cancel' }, { text: tr('Restore', 'رجّعها'), onPress: async () => { await api(`/api/app/w/waves/${w.id}/restore`, { method: 'POST', token: account.token }).catch(() => {}); load(); } }])}
                    style={{ width: '33.33%', aspectRatio: 3 / 4, padding: 1 }}>
                    <Image source={{ uri: w.poster }} style={{ flex: 1, backgroundColor: colors.surface }} contentFit="cover" />
                    <T weight="bold" size={12} style={{ position: 'absolute', left: 6, bottom: 6, color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{tr(`${left} days left`, `باقي ${left} يوم`)}</T>
                  </Press>
                );
              })}
            </View>
          </>;
        case 'manage-visibility': case 'manage-comments': case 'manage-reuse':
          return <ManagePosts kind={page} data={data} reload={load} visOptions={visOptions} tr={tr} />;
        case 'account': return <>
          {group('', <>
            {row('', tr('Account information', 'معلومات الحساب'), () => open('info'))}
            {row('', t('password'), () => router.push('/password'))}
            {row('', tr('Verification', 'التوثيق'), () => Alert.alert(tr('Verification', 'التوثيق'), account.listener?.verified ? t('verifiedByLuka') : tr('Your account is not verified yet. Ask through Help Center.', 'حسابك مو موثّق للحين. اطلبه من مركز المساعدة.')), account.listener?.verified ? '✓' : '')}
          </>)}
          {group('', <>
            {row('', tr('Download your data', 'تحميل بياناتك'), async () => {
              try {
                const r = await api('/api/app/w/export', { token: account.token });
                await Share.share({ message: JSON.stringify(r, null, 2), title: 'LuKa data' });
              } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
            }, '', null, undefined, tr('Get a copy of your profile, waves, comments and settings.', 'نسخة من بروفايلك وموجاتك وتعليقاتك وإعداداتك.'))}
            {row('', t('deleteAccount'), () => Alert.alert(t('deleteAccount'), t('deleteAccountAsk'), [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'destructive', onPress: async () => { await account.deleteAccount(); router.replace('/'); } }]), '', null, '#fe2c55')}
          </>)}
        </>;
        case 'info': return group('', <>
          {row('', t('usernameLabel'), () => router.push('/wave-edit-profile'), ((u) => (u ? '@' + u : ''))(account.listener?.artist ? inWaves(account.listener.artist).username : account.listener?.username))}
          {row('', t('emailLabel'), () => {}, account.listener?.email || '', null)}
        </>);
        case 'security': return <>
          {group(tr('Security', 'الأمان'), <>
            {row('', tr('Manage devices', 'إدارة الأجهزة'), () => open('devices'))}
            {row('', t('password'), () => router.push('/password'))}
          </>)}
          {group('', toggleRow(tr('2-step verification', 'التحقق بخطوتين'), tr('When you log in with your password, we also email you a code. Logging in with a code alone stops working.', 'لما تسجل دخول بكلمة المرور، نرسل لك كمان كود على إيميلك. والدخول بالكود لحاله يوقف.'), s.two_step === true, (v) => save({ two_step: v })))}
        </>;
        case 'devices': case 'account-history': {
          if (!data) return spinner;
          const list = (data.sessions || []).filter((x: any) => page === 'account-history' || x.active);
          return <>
            {group('', list.map((x: any) => (
              <View key={x.id} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 }}>
                <Icon name={page === 'devices' ? 'phone-portrait-outline' : 'log-in-outline'} size={22} />
                <View style={{ flex: 1 }}>
                  <T weight="medium" size={15}>{page === 'devices' ? (x.current ? tr('This device', 'هالجهاز') : (x.phone === 'Browser' ? tr('Browser', 'متصفح') : x.phone || tr('Signed-in device', 'جهاز مسجّل دخول'))) : tr('Account logged in', 'تسجيل دخول للحساب')}</T>
                  <T muted size={12}>{[x.place, when(x.at), x.by === 'code' ? tr('with a code', 'برمز') : x.by === 'password' ? tr('with the password', 'بكلمة السر') : ''].filter(Boolean).join(' · ')}</T>
                </View>
                {page === 'devices' && !x.current ? <Press onPress={() => { setData({ sessions: data.sessions.filter((y: any) => y.id !== x.id) }); api('/api/app/w/history/account/' + x.id, { method: 'DELETE', token: account.token }).catch((e: any) => { toast(e?.message || t('somethingWrong')); load(); }); }} style={{ paddingHorizontal: 14, height: 34, borderRadius: 8, backgroundColor: colors.bg, justifyContent: 'center' }}><T weight="bold" size={13} style={{ color: '#fe2c55' }}>{t('signOut')}</T></Press> : null}
              </View>
            )))}
            {page === 'devices' && list.length > 1 ? group('', row('', tr('Log out of other devices', 'اطلع من الأجهزة الثانية'), () => Alert.alert(tr('Log out of other devices?', 'تطلع من الأجهزة الثانية؟'), '', [{ text: t('cancel'), style: 'cancel' }, { text: t('signOut'), style: 'destructive', onPress: async () => { await api('/api/app/w/history/account', { method: 'DELETE', token: account.token }).catch(() => {}); load(); } }]), '', null, '#fe2c55')) : null}
          </>;
        }
        case 'activity': return group('', <>
          {row('play-circle-outline', tr('Watch history', 'سجل المشاهدة'), () => open('watch'))}
          {row('chatbubble-outline', tr('Comment history', 'سجل التعليقات'), () => open('comment-history'))}
          {row('person-circle-outline', tr('Account history', 'سجل الحساب'), () => open('account-history'))}
        </>);
        case 'watch':
          if (!data) return spinner;
          if (!data.waves?.length) return empty(t('nothingYet'));
          return (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 }}>
              {data.waves.map((w: any) => (
                <Press key={w.id} onPress={() => router.push({ pathname: '/wave', params: { id: String(w.id) } })} style={{ width: '33.33%', aspectRatio: 3 / 4, padding: 1 }}>
                  <Image source={{ uri: w.poster || (w.kind === 'photo' ? w.video : '') }} style={{ flex: 1, backgroundColor: colors.surface }} contentFit="cover" />
                </Press>
              ))}
            </View>
          );
        case 'comment-history':
          if (!data) return spinner;
          if (!data.comments?.length) return empty(t('nothingYet'));
          return group('', data.comments.map((c: any) => (
            <Press key={c.id} onPress={() => router.push({ pathname: '/wave', params: { id: String(c.waveId) } })} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
              <View style={{ flex: 1, gap: 3 }}><T size={15} numberOfLines={3}>{c.body}</T><T muted size={12}>{when(c.at)}</T></View>
              <Image source={{ uri: c.poster }} style={{ width: 44, height: 58, borderRadius: 4, backgroundColor: colors.bg }} contentFit="cover" />
            </Press>
          )));
        case 'language': return choices(tr('App language', 'لغة التطبيق'), lang, [['ar', 'العربية'], ['en', 'English']], (k) => settings.setLang(k as any));
        case 'display': return choices(tr('Appearance', 'الشكل'), settings.appearance, [['dark', t('darkMode')], ['light', t('lightMode')], ['system', t('system')]], (k) => settings.setAppearance(k as any));
      }
      return null;
    })();
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {header(titles[page])}
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 60 }}>{body}</ScrollView>
        <MenuSheet open={ask} onClose={() => setAsk(false)} title={t('refreshFeedHint')} items={[{ icon: 'refresh-outline', label: t('refreshFeed'), danger: true, onPress: () => { api('/api/app/w/settings', { method: 'PATCH', body: { feed_reset: true }, token: account.token }).then(() => { forgetTaste(); toast(t('refreshFeedDone')); }).catch(() => toast(t('somethingWrong'))); } }]} />
      </View>
    );
  }

  const me = account.listener;
  const shareProfile = () => {
    router.push({ pathname: '/wave-qr' as any, params: me?.artist ? { kind: 'artist', id: String(me.artist.id), name: inWaves(me.artist).name, username: inWaves(me.artist).username || me.username || '', avatar: inWaves(me.artist).avatar || '', verified: '1' } : { id: String(me?.id), name: me?.name || '', username: me?.username || '', avatar: me?.avatar || '' } });
  };
  const signOut = () => Alert.alert(t('signOut'), '', [{ text: t('cancel'), style: 'cancel' }, { text: t('signOut'), style: 'destructive', onPress: () => { account.signOut(); router.back(); } }]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {header(t('privacyTitle'), true)}
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        {group(t('activity'), <>
          {row('albums', t('managePosts'), () => open('manage'))}
          {row('stats-chart', t('wavesInsights'), () => router.push('/wave-insights'))}
          {row('time', tr('Activity center', 'مركز النشاط'), () => open('activity'))}
          {row('pulse', t('activity'), () => router.push('/wave-activity'))}
          {row('notifications', tr('Notifications', 'الإشعارات'), () => router.push({ pathname: '/settings', params: { part: 'notifications' } }))}
          {row('calendar', t('scheduledWaves'), () => router.push('/wave-scheduled'))}
          {row('bookmark', t('savedWaves'), () => router.push({ pathname: '/wave', params: { list: 'saved' } }))}
        </>)}
        {group(t('account'), <>
          {row('person', t('account'), () => open('account'))}
          {row('shield-checkmark', tr('Security & permissions', 'الأمان والأذونات'), () => open('security'))}
          {row('arrow-redo', t('shareProfile'), shareProfile)}
        </>)}
        {group(t('visibility'), <>
          {row('lock-closed', t('privateAccount'), () => open('private'), s.private ? t('on') : t('off'))}
          {s.private ? row('person-add', t('followRequests'), () => router.push('/wave-requests')) : null}
          {row('people-circle', t('suggestMe'), () => open('suggest'), s.suggest_me !== false ? t('on') : t('off'))}
          {row('star', tr('Close friends', 'الأصدقاء المقربين'), () => open('close'))}
          {row('aperture', t('storySettings'), () => open('story'))}
          {row('ban', t('blockedAccounts'), () => open('blocked'))}
        </>)}
        {group(t('interactions'), <>
          {row('chatbubble-ellipses', t('commentsTitle'), () => open('comments'), label('comments', commentWho))}
          {row('at', t('mentionsTitle'), () => open('mentions'), label('mentions', who))}
          {row('paper-plane', t('directMessages'), () => open('messages'), label('messages', messageWho))}
          {row('copy', t('reuseContent'), () => open('reuse'), label('duets', who))}
          {row('download', t('downloadsTitle'), () => open('downloads'), s.downloads ? t('on') : t('off'))}
          {row('people', tr('Following list', 'قائمة اللي تتابعهم'), () => open('following'), s.show_following ? t('everyone') : t('onlyMe'))}
          {row('heart', t('likedWavesTitle'), () => open('liked'), s.show_liked ? t('everyone') : t('onlyMe'))}
          {row('happy', t('likesShown'), () => open('faces'), s.show_likes !== false ? t('on') : t('off'))}
          {row('footsteps', tr('Viewers', 'المشاهدين'), () => open('viewers'), s.viewer_history ? t('on') : t('off'))}
        </>)}
        {group(t('preferences'), <>
          {row('options', t('contentPrefs'), () => open('content'))}
          {row('cloud-download-outline', t('offlineWaves'), () => router.push('/wave-offline' as any))}
          {row('language', t('language'), () => open('language'), lang === 'ar' ? 'العربية' : 'English')}
          {row('hourglass', t('screenTime'), () => router.push('/wave-time' as any))}
          {row('moon', tr('Display', 'العرض'), () => open('display'), settings.appearance === 'dark' ? t('darkMode') : settings.appearance === 'light' ? t('lightMode') : t('system'))}
        </>)}
        {group(tr('Support & About', 'الدعم ومعلومات'), <>
          {row('help-buoy', tr('Help Center', 'مركز المساعدة'), () => router.push('/support'))}
          {row('lock-closed', tr('Privacy Policy', 'سياسة الخصوصية'), () => router.push({ pathname: '/legal', params: { doc: 'privacy' } }))}
          {row('information-circle', tr('Terms of Service', 'شروط الاستخدام'), () => router.push({ pathname: '/legal', params: { doc: 'terms' } }))}
        </>)}
        {me ? group(t('login'), <>
          {row('swap-horizontal', t('switchAccount'), () => setSwitcher(true), '', <Avatar name={(me.artist && inWaves(me.artist))?.name || me.name} uri={(me.artist ? inWaves(me.artist).avatar : me.avatar) || undefined} size={30} />)}
          {row('log-out', t('signOut'), signOut, '', null, '#fe2c55')}
        </>) : null}
        <T muted size={13} style={{ textAlign: 'center', marginTop: 28 }}>v{Constants.expoConfig?.version || ''}</T>
      </ScrollView>
      <SwitchAccount open={switcher} onClose={() => setSwitcher(false)} tr={tr} />
    </View>
  );
}

/** Switch account, like TikTok: your accounts in a sheet, a tick on this one, then Add account. */
function SwitchAccount({ open, onClose, tr }: { open: boolean; onClose: () => void; tr: (en: string, ar: string) => string }) {
  const { colors, t, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} />
      <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 14, paddingBottom: insets.bottom + 14 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 16, marginBottom: 8 }}>
          <View style={{ width: 28 }} />
          <T weight="bold" size={16} style={{ flex: 1, textAlign: 'center' }}>{t('switchAccount')}</T>
          <Press onPress={onClose} hitSlop={10} style={{ width: 28, alignItems: 'flex-end' }}><Icon name="close" size={24} /></Press>
        </View>
        <ScrollView style={{ maxHeight: 420 }}>
          {account.saved.map((x) => {
            const here = x.listener.id === account.listener?.id;
            return (
              <Press key={x.listener.id} onPress={async () => { if (here) { onClose(); return; } onClose(); if (await account.switchTo(x.token, Boolean(x.listener.artist))) router.replace('/'); else router.push('/welcome'); }}
                style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
                {/* An account that runs an artist page shows as the artist (picture, name, @, badge). */}
                <Avatar name={(x.listener.artist && inWaves(x.listener.artist))?.name || x.listener.name} uri={(x.listener.artist ? inWaves(x.listener.artist).avatar : x.listener.avatar) || undefined} size={48} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}>
                    <T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{(x.listener.artist && inWaves(x.listener.artist))?.name || x.listener.name}</T>
                    {(x.listener.artist ? x.listener.artist.verified : x.listener.verified) ? <VerifiedBadge size={14} owner={x.listener.artist?.owner} /> : null}
                  </View>
                  {((x.listener.artist && inWaves(x.listener.artist))?.username || x.listener.username) ? <T muted size={13}>@{(x.listener.artist && inWaves(x.listener.artist))?.username || x.listener.username}</T> : null}
                </View>
                {here ? <Icon name="checkmark" size={22} color="#fe2c55" /> : null}
              </Press>
            );
          })}
          <Press onPress={() => { onClose(); router.push('/welcome'); }} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
            <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={26} /></View>
            <T weight="bold" size={15}>{t('addAccount')}</T>
          </Press>
        </ScrollView>
      </View>
    </Modal>
  );
}

/** Manage posts in bulk, like TikTok: filter, tick waves, then change who sees them, comments or reuse. */
function ManagePosts({ kind, data, reload, visOptions, tr }: { kind: 'manage-visibility' | 'manage-comments' | 'manage-reuse'; data: any; reload: () => void; visOptions: [string, string][]; tr: (en: string, ar: string) => string }) {
  const { colors, t, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [filter, setFilter] = useState('all');
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const waves: Tile[] = data?.waves || [];
  const shown = useMemo(() => (kind === 'manage-visibility' && filter !== 'all' ? waves.filter((w) => w.visibility === filter) : waves), [waves, filter, kind]);
  if (!data) return <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} />;
  const apply = async (patch: any) => {
    if (!picked.length) return;
    setBusy(true);
    await api('/api/app/w/manage', { method: 'PATCH', body: { ids: picked, ...patch }, token: account.token }).catch(() => {});
    setPicked([]); setBusy(false); reload();
  };
  const ask = () => {
    if (kind === 'manage-visibility') Alert.alert(tr('Who can watch', 'مين يقدر يشوف'), '', [...visOptions.map(([k, l]) => ({ text: l, onPress: () => apply({ visibility: k }) })), { text: t('cancel'), style: 'cancel' as const }]);
    else if (kind === 'manage-comments') Alert.alert(t('commentsTitle'), '', [{ text: tr('Allow comments', 'اسمح بالتعليقات'), onPress: () => apply({ allowComments: true }) }, { text: tr('Turn off comments', 'وقّف التعليقات'), onPress: () => apply({ allowComments: false }) }, { text: t('cancel'), style: 'cancel' }]);
    else Alert.alert(t('reuseContent'), '', [{ text: tr('Allow reuse', 'اسمح'), onPress: () => apply({ allowReuse: true }) }, { text: tr('Turn off reuse', 'وقّف'), onPress: () => apply({ allowReuse: false }) }, { text: t('cancel'), style: 'cancel' }]);
  };
  const status = (w: Tile) => kind === 'manage-visibility' ? visOptions.find(([k]) => k === w.visibility)?.[1] || ''
    : kind === 'manage-comments' ? (w.allowComments ? tr('Comments on', 'التعليقات شغالة') : tr('Comments not allowed', 'التعليقات موقّفة'))
    : (w.allowReuse ? tr('Reuse on', 'إعادة الاستخدام شغالة') : tr('Reuse off', 'إعادة الاستخدام موقّفة'));
  return (
    <View>
      {kind === 'manage-visibility' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 12 }}>
          {[['all', t('all')], ...visOptions].map(([k, l]) => (
            <Press key={k} onPress={() => setFilter(k)} style={{ paddingHorizontal: 14, height: 32, borderRadius: 16, backgroundColor: filter === k ? colors.text : colors.surface, justifyContent: 'center' }}>
              <T weight="bold" size={13} style={{ color: filter === k ? colors.bg : colors.text }}>{l}</T>
            </Press>
          ))}
        </ScrollView>
      ) : <View style={{ height: 12 }} />}
      {!shown.length ? <T muted style={{ textAlign: 'center', marginTop: 40 }}>{t('nothingYet')}</T> : shown.map((w) => {
        const on = picked.includes(w.id);
        return (
          <Press key={w.id} onPress={() => setPicked((p) => (on ? p.filter((x) => x !== w.id) : [...p, w.id]))} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
            <Image source={{ uri: w.poster }} style={{ width: 56, height: 74, borderRadius: 4, backgroundColor: colors.surface }} contentFit="cover" />
            <View style={{ flex: 1, gap: 4 }}>
              <T weight="medium" size={14} numberOfLines={2}>{w.caption || '—'}</T>
              <T muted size={12}>{status(w)} · {new Date(w.at).toLocaleDateString()}</T>
            </View>
            <Icon name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? '#fe2c55' : colors.faint} />
          </Press>
        );
      })}
      {picked.length ? (
        <View style={{ marginTop: 16, paddingHorizontal: 16, paddingBottom: insets.bottom }}>
          <Press onPress={ask} disabled={busy} style={{ height: 48, borderRadius: 8, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}>
            {busy ? <ActivityIndicator color="#fff" /> : <T weight="bold" style={{ color: '#fff' }}>{tr(`Change ${picked.length}`, `غيّر ${picked.length}`)}</T>}
          </Press>
        </View>
      ) : null}
    </View>
  );
}
