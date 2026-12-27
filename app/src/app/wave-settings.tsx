// Settings: one open list with a wide line between its groups, each row opening its own page. Every page is this screen with
// ?page=…, so the back gesture walks back through them.
import { goBack, goHome } from '../lib/goBack';
import { askHere } from '../lib/social';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Share, View } from 'react-native';
import type { WordKey } from '../lib/i18n';
import { findSettings } from '../lib/settingsIndex';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Icon, Press, T } from '../components/ui';
import { SwitchAccount } from '../components/SwitchAccount';
import { inWaves, useAccount } from '../lib/account';
import { api, making, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { forgetTaste } from '../lib/waves';
import { MenuSheet, toast } from '../components/WaveSheets';
import { ProveSheet } from '../components/ProveSheet';
import { SecurityPage } from '../components/SecurityPage';
import { ContentPrefs, WordChips } from '../components/ContentPrefs';
import { Band, Count, MainButton, MenuRow, Named, PageHead, Pills, SearchBox, SeekScroll } from '../components/kit';
import { GlassIcon } from '../components/ui';
import { SECURITY, type Security } from '../components/ProveSheet';
import { lockAvailable, useAppLockSetting } from '../components/AppLock';
import { dayKey, useScreenTime } from '../lib/screenTime';
import { useBadge } from '../lib/waves';

type S = { private: boolean; comments: string; mentions: string; messages: string; group_adds?: string; hide_unwanted?: boolean; duets: string; story_replies?: string; downloads: boolean; show_liked: boolean; show_likes?: boolean; show_following: boolean; viewer_history: boolean; read_status: boolean; show_active?: boolean; safe_mode: boolean; two_step: boolean; filter_words: string[]; filter_spam: boolean; feed_words?: string[]; suggest_me?: boolean; hide_likes?: boolean; tags?: string; tag_approval?: boolean };
type Page = 'private' | 'restricted' | 'blocked' | 'close' | 'story' | 'story-hide' | 'comments' | 'keywords' | 'mentions' | 'tags' | 'muted' | 'messages' | 'requests' | 'reuse' | 'downloads' | 'liked' | 'faces' | 'following' | 'viewers'
  | 'manage' | 'deleted' | 'manage-visibility' | 'manage-comments' | 'manage-reuse'
  | 'content' | 'feed-words' | 'suggest'
  | 'account' | 'info' | 'interactions' | 'help' | 'security' | 'devices' | 'activity' | 'watch' | 'comment-history' | 'security-log';
type Person = { id: number; name: string; username: string; avatar: string; at?: string };
type Tile = { id: number; kind: string; poster: string; caption: string; visibility: string; allowComments: boolean; allowReuse: boolean; at: string; removedAt?: string };

// One after another, in the order they were pressed: two quick changes never land the wrong way round.
let line: Promise<unknown> = Promise.resolve();
export default function WaveSettings() {
  const { page, at } = useLocalSearchParams<{ page?: Page; /** The row it was opened for, from a search. */ at?: WordKey }>();
  const settings = useSettings();
  const { colors, rtl, lang } = settings;
  const t = settings.t;
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const more = useEnds(!page);
  const [s, setS] = useState<S | null>(peek<{ settings: S }>('/api/app/w/settings', account.token)?.settings || null);
  const [data, setData] = useState<any>(null);
  const [word, setWord] = useState('');
  const newest = useRef('');
  const [switcher, setSwitcher] = useState(false);
  const [ask, setAsk] = useState(false);
  const [isPublic, setPublic] = useState(false); const [tongue, setTongue] = useState(false); const [looking, setLooking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [stuck, setStuck] = useState(false);
  // Read again each time the page comes back on screen, so what was changed deeper in shows here.
  const read = () => api<{ settings: S }>('/api/app/w/settings', { token: account.token }).then((r) => { setStuck(false); if (!making()) { kept.current = r.settings; setS(r.settings); } }).catch(() => setStuck(true));
  useFocusEffect(useCallback(() => { read(); }, [account.token])); // eslint-disable-line react-hooks/exhaustive-deps
  // Opened with no internet and nothing kept from before: asked again by itself until it answers.
  useEffect(() => { if (s) return; const id = setInterval(read, 4000); return () => clearInterval(id); }, [!s, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  // As the server has it, and which change to each choice is the last: one that isn't saved goes back to what it was.
  const kept = useRef<S | null>(s); const turns = useRef<Record<string, number>>({});
  const save = (patch: Partial<S>) => {
    setS((x) => (x ? { ...x, ...patch } : x));
    const turn = Object.fromEntries(Object.keys(patch).map((k) => [k, (turns.current[k] = (turns.current[k] || 0) + 1)]));
    line = line.then(() => api('/api/app/w/settings', { method: 'PATCH', body: patch, token: account.token })).then(() => { if (kept.current) kept.current = { ...kept.current, ...patch }; if (patch.show_active !== undefined) askHere(); }).catch(() => {
      toast(t('somethingWrong')); const back: any = {}; for (const k of Object.keys(turn)) if (turns.current[k] === turn[k] && kept.current) back[k] = (kept.current as any)[k];
      setS((x) => (x ? { ...x, ...back } : x)); read();
    });
  };
  const open = (p: Page) => router.push({ pathname: '/wave-settings', params: { page: p } });

  // What each page loads.
  const sources: Partial<Record<Page, string>> = {
    muted: '/api/app/w/muted', blocked: '/api/app/s/blocks', restricted: '/api/app/w/restrict', close: '/api/app/w/close-friends', manage: '/api/app/w/manage',
    'manage-visibility': '/api/app/w/manage', 'manage-comments': '/api/app/w/manage', 'manage-reuse': '/api/app/w/manage',
    deleted: '/api/app/w/manage/deleted', watch: '/api/app/w/history/watch', 'comment-history': '/api/app/w/history/comments',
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
  // A change to one of these lists that didn't get through: said, and the list goes back to what it really is.
  const send = (path: string, method: string, body?: unknown) => { const before = data; return api(path, { method, body, token: account.token }).catch((e: any) => { toast(e?.message || t('somethingWrong')); setData(before); load(); }); };
  useEffect(load, [page]); // eslint-disable-line react-hooks/exhaustive-deps

  const titles: Record<Page, string> = {
    story: t('storySettings'), 'story-hide': t('hideStoryFrom'),
    private: t('privateAccount'), blocked: t('blockedWord'), restricted: t('restrictedAccounts'), close: t('closeFriends'), comments: t('commentsTitle'),
    keywords: t('filterKeywords'), mentions: t('mentionsTitle'), tags: t('tagsTitle'), muted: t('mutedList'), messages: t('directMessages'), requests: t('messageRequests'), reuse: t('reuseContent'),
    downloads: t('downloadsTitle'), liked: t('likedWavesTitle'), faces: t('likesShown'), following: t('followingList2'), viewers: t('viewers'),
    manage: t('managePosts'), deleted: t('recentlyDeleted'), 'manage-visibility': t('managePostVisibility'),
    'manage-comments': t('manageCommentsPermission'), 'manage-reuse': t('managePostReusePermission'),
    account: t('account'), info: t('account'), security: t('securityTitle'),
    devices: t('manageDevices'), activity: t('activityCenter'), watch: t('watchHistory'),
    'comment-history': t('commentHistory'), 'security-log': t('securityLog'),
    content: t('contentPrefs'), interactions: t('interactions'), help: t('helpWord'), 'feed-words': t('feedWords'), suggest: t('suggestMe'),
  };
  const header = (title: string, right?: React.ReactNode) => <PageHead title={title} onBack={() => goBack()} end={right} />;
  const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  // The wide line stands between two groups, so the first one has none over it.
  let made = 0;
  const group = (title: string, children: React.ReactNode, note?: string) => (
    <View>
      {made++ ? <Band /> : null}
      {title ? <Named label={title}><T weight="semi" size={17.5} style={{ paddingHorizontal: 20, paddingTop: 5, paddingBottom: 6, ...side }}>{title}</T></Named> : null}
      {children}
      {note ? <T muted size={13.5} style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 10, ...side }}>{note}</T> : null}
    </View>
  );
  const row = (icon: any, label: string, onPress: () => void, value = '', extra?: React.ReactNode, color?: string, hint?: string) => <MenuRow key={label} tall={page ? 64 : 56} icon={icon || undefined} label={label} hint={hint} value={value} end={extra ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>{value ? <T muted size={15}>{value}</T> : null}{extra}</View> : undefined} danger={Boolean(color)} onPress={onPress} />;
  const toggleRow = (label: string, hint: string, value: boolean, onChange: (v: boolean) => void, icon?: any) => <MenuRow key={label} tall={page ? 64 : 56} icon={icon} label={label} hint={hint || undefined} on={value} onSwitch={onChange} />;
  const radio = (on: boolean) => <View style={{ width: 25, height: 25, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 2, borderColor: colors.faint, backgroundColor: on ? colors.solid : 'transparent' }}>{on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.solidText }} /> : null}</View>;
  const choices = (title: string, value: string, options: [string, string, string?][], pick: (k: string) => void) => (
    group(title, options.map(([k, label, hint]) => (
      <MenuRow key={k} tall={58} arrow={false} label={label} hint={hint} end={radio(value === k)} onPress={() => pick(k)} />
    )))
  );
  const radios = (key: keyof S, title: string, options: [string, string, string?][]) => choices(title, String(s?.[key]), options, (k) => save({ [key]: k } as any));
  const label = (key: keyof S, options: [string, string][]) => options.find(([k]) => k === String(s?.[key]))?.[1] || '';
  const who: [string, string][] = [['everyone', t('everyone')], ['followers', t('followersOnly')], ['none', t('noOne')]];
  const commentWho: [string, string][] = [['everyone', t('everyone')], ['followers', t('followersOnly')], ['off', t('noOne')]];
  const messageWho: [string, string][] = [['everyone', t('everyone')], ['fans', t('yourFollowers')], ['followers', t('noOne')], ['none', t('noOne')]];
  const visOptions: [string, string][] = [['everyone', t('everyone')], ['followers', t('followersOnly')], ['friends', t('closeFriendsWord')], ['me', t('onlyMe')]];
  const when = (at: string) => { try { return new Date(at).toLocaleString(lang === 'ar' ? 'ar' : 'en', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return at; } };
  const personRow = (p: Person, right?: React.ReactNode, onPress?: () => void) => (
    <Press key={p.id} onPress={onPress || (() => router.push({ pathname: '/wave-profile', params: { kind: 'person', id: String(p.id) } }))} style={{ flexDirection: dir, alignItems: 'center', gap: 13, paddingHorizontal: 14, minHeight: 73, paddingVertical: 6 }}>
      <Avatar name={p.name} uri={p.avatar || undefined} size={54} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}><T weight="semi" size={16.5} numberOfLines={1} style={side}>{p.name}</T><T muted size={14} numberOfLines={1} style={side}>{p.username ? '@' + p.username : ''}{p.at ? (p.username ? ' · ' : '') + when(p.at) : ''}</T></View>
      {right}
    </Press>
  );
  const searchBox = (value: string, onChange: (q: string) => void, hint: string) => <SearchBox value={value} onChange={onChange} placeholder={hint} style={{ marginHorizontal: 14, marginTop: 10, marginBottom: 6 }} />;
  const tickMark = (on: boolean) => <Tick on={on} />;
  const empty = (text: string) => <T muted style={{ textAlign: 'center', marginTop: 60, paddingHorizontal: 30 }}>{text}</T>;
  const spinner = <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} />;

  if (!s) return <View style={{ flex: 1, backgroundColor: colors.page }}>{header(page ? titles[page] : t('settingsTitle'))}{spinner}{stuck ? empty(t('retrying')) : null}</View>;

  // Links from before: it has a page of its own.
  if (page === 'info') return <Redirect href={{ pathname: '/wave-settings', params: { page: 'account' } }} />;
  if (page === 'devices') return <Redirect href={{ pathname: '/wave-settings', params: { page: 'security' } }} />;
  if (page === 'viewers') return <Redirect href={'/wave-viewers' as any} />;
  const offSheet = <MenuSheet open={isPublic} onClose={() => setPublic(false)} title={t('privateOffAsk')} items={[{ icon: 'w-unlock', label: t('makePublic'), onPress: () => save({ private: false }) }]} />;
  const rowsOf = {
    first: [
      row('w-inbox', t('commentsTitle'), () => open('comments'), label('comments', commentWho)),
      row('w-at', t('mentionsTitle'), () => open('mentions'), label('mentions', who)),
      row('w-person', t('tagsTitle'), () => open('tags'), who.find(([k]) => k === (s.tags || 'everyone'))?.[1]),
      row('w-plane', t('directMessages'), () => open('messages'), label('messages', messageWho)),
      row('w-copy', t('reuseContent'), () => open('reuse'), label('duets', who)),
      toggleRow(t('downloadsTitle'), '', s.downloads, (v) => save({ downloads: v }), 'w-download'),
      row('w-add-story', t('storySettings'), () => open('story')),
    ],
    second: [
      row('w-people', t('followingListWord'), () => open('following'), s.show_following ? t('everyone') : t('onlyMe')),
      row('w-heart', t('likedWavesTitle'), () => open('liked'), s.show_liked ? t('everyone') : t('onlyMe')),
      toggleRow(t('hideLikes'), t('hideLikesHint'), Boolean(s.hide_likes), (v) => save({ hide_likes: v }), 'w-heart'),
      toggleRow(t('faceOnLikes'), '', s.show_likes !== false, (v) => save({ show_likes: v }), 'w-smile'),
      toggleRow(t('viewers'), '', Boolean(s.viewer_history), (v) => save({ viewer_history: v }), 'w-steps'),
      toggleRow(t('suggestMe'), '', s.suggest_me !== false, (v) => save({ suggest_me: v }), 'w-add-person'),
    ],
  };
  const interactions = () => <>{group('', rowsOf.first)}{group('', rowsOf.second)}</>;
  if (page) {
    const body = (() => {
      switch (page) {
        case 'private': return <>
          {group('', toggleRow(t('privateAccount'), t('privateAccountLong'), s.private, (v) => (v ? save({ private: true }) : setPublic(true))))}
        </>;
        case 'suggest': return group('', toggleRow(t('suggestMe'), t('suggestMeHint'), s.suggest_me !== false, (v) => save({ suggest_me: v })));
        case 'content': return <>{toggleRow(t('wavesAutoplay'), '', settings.flags.wavesAutoplay, (v) => settings.setFlag('wavesAutoplay', v))}<Band /><ContentPrefs words={s.feed_words || []} onWords={(w) => save({ feed_words: w })} onRestart={() => setAsk(true)} /></>;
        case 'interactions': return interactions();
        case 'help': return <>
          {group('', <>
            {row('w-help', t('helpCenter'), () => router.push('/support'))}
            {row('w-lock', t('privacyPolicy'), () => router.push({ pathname: '/legal', params: { doc: 'privacy' } }))}
            {row('w-doc', t('termsOfService'), () => router.push({ pathname: '/legal', params: { doc: 'terms' } }))}
          </>)}
        </>;
        case 'liked': return choices(t('whoCanSeeYourLiked'), s.show_liked ? 'everyone' : 'me', [['everyone', t('everyone')], ['me', t('onlyMe')]], (k) => save({ show_liked: k === 'everyone' }));
        case 'faces': return group('', toggleRow(t('likesShown'), t('likesShownHint'), s.show_likes !== false, (v) => save({ show_likes: v })));
        case 'following': return choices(t('whoCanSeeYourFollowing'), s.show_following ? 'everyone' : 'me', [['everyone', t('everyone')], ['me', t('onlyMe')]], (k) => save({ show_following: k === 'everyone' }));
        case 'downloads': return group('', toggleRow(t('waveDownloads'), t('allowDownloadsWavesHint'), s.downloads, (v) => save({ downloads: v })));
        case 'mentions': return radios('mentions', t('whoCanMention'), who);
        case 'tags': return <>{choices(t('whoCanTag'), s.tags || 'everyone', who, (k) => save({ tags: k }))}{group('', toggleRow(t('tagApproval'), '', Boolean(s.tag_approval), (v) => save({ tag_approval: v })))}</>;
        case 'reuse': return <>{radios('duets', t('stitchWho'), who)}{group('', row('', t('managePostReusePermission'), () => open('manage-reuse')))}</>;
        case 'messages': return <>
          {group('', row('', t('messageRequests'), () => open('requests'), label('messages', messageWho)))}
          {group(t('messagePreferences'), <>{toggleRow(t('activityStatus'), t('peopleYouWriteToCan'), s.show_active !== false, (v) => save({ show_active: v }))}{toggleRow(t('readStatus'), t('peopleCanSeeWhenYou'), s.read_status !== false, (v) => save({ read_status: v }))}</>)}
          {group(t('safetyTools'), toggleRow(t('safeMode'), t('linksFromPeopleYouDont'), s.safe_mode !== false, (v) => save({ safe_mode: v })))}
        </>;
        case 'requests': {
          const words = (say: string) => <T muted size={13.5} style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 8, ...side }}>{say}</T>;
          const name = (say: string) => <Named label={say}><T weight="semi" size={17.5} style={{ paddingHorizontal: 20, paddingTop: 5, paddingBottom: 6, ...side }}>{say}</T></Named>;
          const line = <Band />;
          const pick = (on: boolean, say: string, press: () => void) => <MenuRow key={say} arrow={false} tall={54} label={say} end={radio(on)} onPress={press} />;
          const from = s.messages === 'none' ? 'followers' : s.messages; const adds = s.group_adds || 'everyone';
          return <View>
            {words(t('requestsAbout'))}
            {row('', t('messageRequests'), () => router.push('/message-requests' as any))}
            {line}
            {name(t('whoCanRequest'))}
            {messageWho.slice(0, 3).map(([k, say]) => pick(from === k, say, () => save({ messages: k })))}
            {words(t('whoCanRequestNote'))}
            {line}
            {name(t('whoCanAddGroup'))}
            {pick(adds === 'everyone', t('everyone'), () => save({ group_adds: 'everyone' }))}
            {pick(adds === 'known', t('peopleKnown'), () => save({ group_adds: 'known' }))}
            {words(t('whoCanAddNote'))}
            {line}
            {name(t('typesOfRequests'))}
            {toggleRow(t('hideUnwanted'), '', s.hide_unwanted !== false, (v) => save({ hide_unwanted: v }))}
            {words(t('hideUnwantedNote'))}
          </View>;
        }
        case 'comments': return <>
          {radios('comments', t('allowCommentsFrom'), commentWho)}
          {group(t('commentFilters'), <>
            {toggleRow(t('filterUnwantedComments'), t('filterSpamHint'), s.filter_spam, (v) => save({ filter_spam: v }))}
            {row('', t('filterSpecificKeywords'), () => open('keywords'), s.filter_words.length ? String(s.filter_words.length) : t('off'), null, undefined, t('filterWordsHint'))}
          </>)}
          {group('', row('', t('manageCommentsPermission'), () => open('manage-comments')))}
        </>;
        case 'keywords': return <WordChips hint={t('filterWordsHint')} words={s.filter_words || []} onChange={(w) => save({ filter_words: w })} />;
        case 'feed-words': return <WordChips hint={t('feedWordsHint')} words={s.feed_words || []} onChange={(w) => save({ feed_words: w })} />;
        case 'blocked':
          if (!data) return spinner;
          if (!data.people?.length) return empty(t('noBlocked'));
          return group('', data.people.map((p: Person) => personRow(p, (
            <Press onPress={() => { send(`/api/app/s/messages/${p.id}/block`, 'DELETE'); setData({ people: data.people.filter((x: Person) => x.id !== p.id) }); }}
              style={{ paddingHorizontal: 17, height: 38, borderRadius: 19, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="bold" size={14.5} maxFontSizeMultiplier={1.15}>{t('unblock')}</T></Press>
          ))));
        case 'muted': {
          if (!data) return spinner;
          const parts = [['stories', 'storiesWord'], ['chats', 'messages'], ['groups', 'groupsWord']] as const;
          if (!parts.some(([k]) => data[k]?.length)) return empty(t('noMuted'));
          const undo = (k: string, p: any) => {
            setData({ ...data, [k]: data[k].filter((x: any) => x !== p) });
            send(k === 'stories' ? `/api/app/w/stories/mute/${p.key}` : k === 'chats' ? `/api/app/s/messages/${p.id}/mute` : `/api/app/s/groups/${p.id}/mute`, 'DELETE');
          };
          return <>{parts.filter(([k]) => data[k]?.length).map(([k, title]) => <View key={k}>{group(t(title), data[k].map((p: any) => personRow({ username: '', avatar: '', ...p }, (
            <Press onPress={() => undo(k, p)} style={{ paddingHorizontal: 17, height: 38, borderRadius: 19, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="bold" size={14.5} maxFontSizeMultiplier={1.15}>{t('unmuteOne')}</T></Press>
          ), () => router.push(k === 'groups' ? { pathname: '/group', params: { id: String(p.id) } } : { pathname: '/wave-profile', params: { kind: p.artistId ? 'artist' : 'person', id: String(p.artistId || p.id) } }))))}</View>)}</>;
        }
        case 'restricted':
          if (!data) return spinner;
          if (!data.people?.length) return empty(t('noRestricted'));
          return group('', data.people.map((p: Person) => personRow(p, (
            <Press onPress={() => { send(`/api/app/w/restrict/${p.id}`, 'DELETE'); setData({ people: data.people.filter((x: Person) => x.id !== p.id) }); }}
              style={{ paddingHorizontal: 17, height: 38, borderRadius: 19, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="bold" size={14.5} maxFontSizeMultiplier={1.15}>{t('unrestrictWord')}</T></Press>
          ))));
        case 'close': {
          if (!data) return spinner;
          const set = async (p: Person, on: boolean) => {
            setData({ friends: on ? [p, ...data.friends] : data.friends.filter((x: Person) => x.id !== p.id), suggested: on ? data.suggested.filter((x: Person) => x.id !== p.id) : [p, ...data.suggested], found: data.found });
            send('/api/app/w/close-friends', on ? 'PUT' : 'DELETE', { id: p.id });
          };
          const tick = (on: boolean, p: Person) => <Press onPress={() => set(p, !on)} hitSlop={8}>{tickMark(on)}</Press>;
          const term = word.trim().replace(/^@/, '');
          const found: Person[] = term ? (data.found || []).filter((p: Person) => !data.friends.some((x: Person) => x.id === p.id)) : [];
          const search = (q: string) => {
            setWord(q); const asked = q.trim().replace(/^@/, ''); newest.current = asked;
            if (!asked) { setData((d: any) => ({ ...d, found: [] })); return; }
            api<any>('/api/app/w/search?q=' + encodeURIComponent('@' + asked), { token: account.token }).then((r) => { if (newest.current === asked) setData((d: any) => ({ ...d, found: (r.people || []).filter((p: Person) => p.id !== account.listener?.id).slice(0, 30) })); }).catch(() => {});
          };
          return <>
            <T muted size={13.5} style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4, ...side }}>{t('wavesAndStoriesSetTo')}</T>
            {searchBox(word, search, t('search'))}
            {term ? (found.length ? group(t('search'), found.map((p) => personRow(p, tick(false, p)))) : null) : null}
            {group(`${data.friends.length} ${t('selected')}`, data.friends.length ? data.friends.map((p: Person) => personRow(p, tick(true, p))) : <T muted style={{ paddingHorizontal: 20, paddingVertical: 12, ...side }}>{t('noOneYet')}</T>)}
            {!term && data.suggested.length ? group(t('suggestedWord'), data.suggested.map((p: Person) => personRow(p, tick(false, p)))) : null}
          </>;
        }
        // Stories: who doesn't see them, and who can reply.
        case 'story': return <>
          {group(t('viewingWord'), <>
            {row('w-eye-off', t('hideStoryFrom'), () => open('story-hide'))}
            {row('w-star', t('closeFriends'), () => open('close'))}
          </>, t('hideStoryFromHint'))}
          {choices(t('allowRepliesFrom'), s.story_replies || 'everyone', [['everyone', t('everyone')], ['followers', t('peopleYouFollowOnly')], ['off', t('noOne')]], (k) => save({ story_replies: k }))}
        </>;
        case 'story-hide': {
          if (!data) return spinner;
          const hidden: Person[] = data.people || [];
          const set = (p: Person, on: boolean) => {
            setData({ ...data, people: on ? [p, ...hidden] : hidden.filter((x) => x.id !== p.id) });
            send(`/api/app/w/stories/hidden/${p.id}`, on ? 'POST' : 'DELETE');
          };
          const tick = (on: boolean, p: Person) => <Press onPress={() => set(p, !on)} hitSlop={8}>{tickMark(on)}</Press>;
          const found: Person[] = (data.found || []).filter((p: Person) => !hidden.some((h) => h.id === p.id));
          const search = (q: string) => {
            setWord(q);
            const term = q.trim().replace(/^@/, '');
            (term ? api<any>('/api/app/w/search?q=' + encodeURIComponent('@' + term), { token: account.token }) : api<any>(`/api/app/people/${account.listener?.id}/followers`, { token: account.token }))
              .then((r) => setData((d: any) => ({ ...d, found: (r.people || []).filter((p: Person) => p.id !== account.listener?.id).slice(0, 30) }))).catch(() => {});
          };
          return <>
            <T muted size={13.5} style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4, ...side }}>{t('hideStoryFromHint')}</T>
            {searchBox(word, search, t('search'))}
            {group(`${hidden.length} ${t('hidden')}`, hidden.length ? hidden.map((p) => personRow(p, tick(true, p))) : <T muted style={{ paddingHorizontal: 20, paddingVertical: 12, ...side }}>{t('noOneYet')}</T>)}
            {found.length ? group(word.trim() ? t('search') : t('yourFollowers'), found.map((p) => personRow(p, tick(false, p)))) : null}
          </>;
        }
        case 'manage': return group('', <>
          {row('w-trash', t('recentlyDeleted'), () => open('deleted'))}
          {row('w-eye', t('managePostVisibility'), () => open('manage-visibility'))}
          {row('w-inbox', t('manageCommentsPermission'), () => open('manage-comments'))}
          {row('w-copy', t('managePostReusePermission'), () => open('manage-reuse'))}
        </>);
        case 'deleted':
          if (!data) return spinner;
          if (!data.waves?.length) return empty(t('wavesYouDeleteStayHere'));
          return <>
            <T muted size={13.5} style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4, ...side }}>{t('tapAWaveToPut')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 }}>
              {data.waves.map((w: Tile) => {
                const left = Math.max(0, 30 - Math.floor((Date.now() - new Date(w.removedAt || w.at).getTime()) / 864e5));
                return (
                  <Press key={w.id} onPress={() => Alert.alert(t('restoreThisWave'), '', [{ text: t('cancel'), style: 'cancel' }, { text: t('restore'), onPress: async () => { await send(`/api/app/w/waves/${w.id}/restore`, 'POST'); load(); } }])}
                    style={{ width: '33.33%', aspectRatio: 3 / 4, padding: 1 }}>
                    <Image source={{ uri: w.poster }} style={{ flex: 1, backgroundColor: colors.surface }} contentFit="cover" />
                    <T weight="bold" size={12} style={{ position: 'absolute', left: 6, bottom: 6, color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{t('daysLeft', { n: left })}</T>
                  </Press>
                );
              })}
            </View>
          </>;
        case 'manage-visibility': case 'manage-comments': case 'manage-reuse':
          return <ManagePosts kind={page} data={data} reload={load} visOptions={visOptions} />;
        case 'account': { const mine = account.listener?.artist ? inWaves(account.listener.artist) : account.listener; return <>
          {group('', <>
            {row('w-person', t('name'), () => router.push({ pathname: '/wave-edit-profile', params: { what: 'name' } }), mine?.name || '')}
            {row('w-at', t('usernameLabel'), () => router.push({ pathname: '/wave-edit-profile', params: { what: 'username' } }), mine?.username ? '@' + mine.username : '')}
            {row('w-mail', t('emailLabel'), () => router.push('/change-email' as any), account.listener?.email || '')}
            {row('w-check', t('verification'), () => Alert.alert(t('verification'), account.listener?.verified ? t('verifiedByLuka') : t('yourAccountIsNotVerified')), t(account.listener?.verified ? 'verifiedWord' : 'notVerified'))}
            {row('w-globe', t('language'), () => setTongue(true), lang === 'ar' ? 'العربية' : 'English')}
            {row('w-swap', t('switchAccount'), () => setSwitcher(true))}
          </>)}
          {group('', <>
            {row('w-download', t('downloadYourData'), async () => {
              try {
                const r = await api('/api/app/w/export', { token: account.token });
                await Share.share({ message: JSON.stringify(r, null, 2), title: t('lukaData') });
              } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); }
            })}
            {row('w-pause', t('pauseAccount'), () => Alert.alert(t('pauseAccount'), t('pauseAccountAsk') + '\n' + t('pauseAccountHint'), [{ text: t('cancel'), style: 'cancel' }, { text: t('pauseWord'), style: 'default', onPress: async () => { try { await api('/api/app/w/pause', { method: 'POST', token: account.token }); await account.signOut(); goHome(); } catch (problem: any) { Alert.alert(problem?.message || t('somethingWrong')); } } }]))}
          </>)}
          {group('', row('w-trash', t('deleteAccount'), () => setLeaving(true), '', null, colors.red))}
        </>; }
        case 'security': case 'security-log': return <SecurityPage part={page} when={when} />;
        case 'activity': return group('', <>
          {row('w-play-line', t('watchHistory'), () => open('watch'))}
          {row('w-inbox', t('commentHistory'), () => open('comment-history'))}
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
            <Press key={c.id} onPress={() => router.push({ pathname: '/wave', params: { id: String(c.waveId) } })} style={{ flexDirection: dir, alignItems: 'center', gap: 13, paddingHorizontal: 20, paddingVertical: 9 }}>
              <View style={{ flex: 1, gap: 3 }}><T size={16} numberOfLines={3} style={side}>{c.body}</T><T muted size={13.5} style={side}>{when(c.at)}</T></View>
              <Image source={{ uri: c.poster }} style={{ width: 50, height: 62, borderRadius: 14, backgroundColor: colors.raised }} contentFit="cover" />
            </Press>
          )));
      }
      return null;
    })();
    return (
      <View style={{ flex: 1, backgroundColor: colors.page }}>
        {header(titles[page])}
        <SeekScroll label={at ? t(at) : undefined} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 10, paddingBottom: insets.bottom + 60 }}>{body}</SeekScroll>
        <SwitchAccount open={switcher} onClose={() => setSwitcher(false)} />
        <MenuSheet open={tongue} radio onClose={() => setTongue(false)} items={[{ label: 'العربية', on: lang === 'ar', onPress: () => settings.setLang('ar') }, { label: 'English', on: lang !== 'ar', onPress: () => settings.setLang('en') }]} />
        {offSheet}
        <ProveSheet open={leaving} danger title={t('deleteAccount')} note={t('deleteAccountAsk')} action={t('deleteAccount')} onClose={() => setLeaving(false)} onProof={async (proof) => { await account.deleteAccount(proof); setLeaving(false); goHome(); }} />
        <MenuSheet open={ask} onClose={() => setAsk(false)} title={t('refreshFeedHint')} items={[{ icon: 'w-reload', label: t('refreshFeed'), danger: true, onPress: () => { api('/api/app/w/settings', { method: 'PATCH', body: { feed_reset: true }, token: account.token }).then(() => { forgetTaste(); toast(t('refreshFeedDone')); }).catch(() => toast(t('somethingWrong'))); } }]} />
      </View>
    );
  }

  const me = account.listener; const mine = me?.artist ? inWaves(me.artist) : me;
  const signOut = () => Alert.alert(t('signOut'), '', [{ text: t('cancel'), style: 'cancel' }, { text: t('signOut'), style: 'default', onPress: () => { account.signOut(); goBack(); } }]);
  const shut = [row('w-block', t('blockedWord'), () => open('blocked'), more.blocked ? String(more.blocked) : ''), row('w-eye-off', t('restrictedAccounts'), () => open('restricted'), more.limited ? String(more.limited) : ''), row('w-mute', t('mutedList'), () => open('muted'))];
  const parts = [
    [
      row('w-person', t('account'), () => open('account'), mine?.username ? '@' + mine.username : ''),
      row('w-shield', t('securityTitle'), () => open('security'), more.safe),
      row('w-bell', t('notifications2'), () => router.push({ pathname: '/settings', params: { part: 'notifications', of: 'waves' } })),
      row('w-heart', t('activity'), () => router.push({ pathname: '/wave-activity', params: { time: '1' } }), '', more.news ? <Count n={more.news} size={25} /> : undefined),
    ],
    [
      toggleRow(t('privateAccount'), '', s.private, (v) => (v ? save({ private: true }) : setPublic(true)), 'w-lock'),
      row('w-star', t('closeFriends'), () => open('close'), '', more.close.length ? <Faces people={more.close} /> : undefined),
      row('w-inbox', t('interactions'), () => open('interactions'), label('comments', commentWho)),
      ...shut,
    ],
    [
      row('w-sliders', t('contentPrefs'), () => open('content')),
      row('w-timer', t('screenTime'), () => router.push('/wave-time' as any), more.minutes ? t('minutesN', { n: more.minutes }) : ''),
      row('w-help', t('helpWord'), () => open('help')),
      <MenuRow key={t('signOut')} tall={page ? 64 : 56} icon="w-sign-out" label={t('signOut')} arrow={false} onPress={signOut} />,
    ],
  ];
  // Looked for by name: every setting, wherever it is.
  const q = word.trim(); const found = findSettings(q, true);
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      {header(t('settingsTitle'), <GlassIcon icon={looking ? 'close' : 'w-search'} onPress={() => { setLooking(!looking); setWord(''); }} label={t(looking ? 'closeWord' : 'searchSettings')} />)}
      {looking ? <SearchBox autoFocus value={word} onChange={setWord} placeholder={t('searchSettings')} style={{ marginHorizontal: 14, marginTop: 10 }} /> : null}
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingTop: 10, paddingBottom: insets.bottom + 40 }}>
        {q ? (found.length ? found.map((e) => <MenuRow key={e.word + e.path + e.on} tall={56} icon={e.icon} label={t(e.word)} value={e.on ? t(e.on) : undefined} onPress={() => router.push({ pathname: e.path, params: e.params } as any)} />) : empty(t('noSettingFound'))) : parts.map((rows, i) => <View key={i}>{i ? <Band /> : null}{rows}</View>)}
        {q ? null : <T muted size={13} style={{ textAlign: 'center', marginTop: 18 }}>v{Constants.expoConfig?.version || ''}</T>}
      </ScrollView>
      <SwitchAccount open={switcher} onClose={() => setSwitcher(false)} />
      {offSheet}
    </View>
  );
}

const Tick = ({ on }: { on: boolean }) => { const { colors } = useSettings(); return <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 2, borderColor: colors.faint, backgroundColor: on ? colors.solid : 'transparent' }}>{on ? <Icon name="w-check-b" size={17} color={colors.solidText} /> : null}</View>; };
const Faces = ({ people }: { people: { name: string; avatar: string }[] }) => { const { colors } = useSettings(); return <View style={{ flexDirection: 'row' }}>{people.slice(0, 3).map((p, i) => <View key={i} style={{ marginLeft: i ? -11 : 0, padding: 2.5, borderRadius: 16, backgroundColor: colors.page }}><Avatar name={p.name} uri={p.avatar || undefined} size={25} /></View>)}</View>; };
/** What the rows of the first page say at their ends. */
function useEnds(front: boolean) {
  const { token } = useAccount(); const [lock] = useAppLockSetting(); const { days } = useScreenTime(); const news = useBadge().activity;
  const [got, setGot] = useState(() => ({ close: peek<any>('/api/app/w/close-friends', token)?.friends || [], blocked: peek<any>('/api/app/s/blocks', token)?.people?.length || 0, limited: peek<any>('/api/app/w/restrict', token)?.people?.length || 0, sec: peek<Security>(SECURITY, token) as Security | undefined }));
  useFocusEffect(useCallback(() => {
    if (!front || !token) return; const put = (x: Partial<typeof got>) => setGot((g) => ({ ...g, ...x }));
    api<any>('/api/app/w/close-friends', { token }).then((r) => put({ close: r.friends || [] })).catch(() => {});
    api<any>('/api/app/s/blocks', { token }).then((r) => put({ blocked: r.people?.length || 0 })).catch(() => {});
    api<any>('/api/app/w/restrict', { token }).then((r) => put({ limited: r.people?.length || 0 })).catch(() => {});
    api<Security>(SECURITY, { token }).then((sec) => put({ sec })).catch(() => {});
  }, [front, token]));
  const { sec, ...rest } = got; const of = lockAvailable() ? 4 : 3;
  return { ...rest, news, minutes: Math.floor((days[dayKey()] || 0) / 60), safe: sec ? [sec.hasPassword, sec.email, sec.twoStep, of === 4 && lock].filter(Boolean).length + '/' + of : '' };
}

/** Manage posts in bulk, like TikTok: filter, tick waves, then change who sees them, comments or reuse. */
function ManagePosts({ kind, data, reload, visOptions }: { kind: 'manage-visibility' | 'manage-comments' | 'manage-reuse'; data: any; reload: () => void; visOptions: [string, string][] }) {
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
    await api('/api/app/w/manage', { method: 'PATCH', body: { ids: picked, ...patch }, token: account.token }).then(() => setPicked([])).catch((e: any) => toast(e?.message || t('somethingWrong')));
    setBusy(false); reload();
  };
  const ask = () => {
    if (kind === 'manage-visibility') Alert.alert(t('whoCanWatch'), '', [...visOptions.map(([k, l]) => ({ text: l, onPress: () => apply({ visibility: k }) })), { text: t('cancel'), style: 'cancel' as const }]);
    else if (kind === 'manage-comments') Alert.alert(t('commentsTitle'), '', [{ text: t('allowComments2'), onPress: () => apply({ allowComments: true }) }, { text: t('turnOffComments2'), onPress: () => apply({ allowComments: false }) }, { text: t('cancel'), style: 'cancel' }]);
    else Alert.alert(t('reuseContent'), '', [{ text: t('allowReuse'), onPress: () => apply({ allowReuse: true }) }, { text: t('turnOffReuse'), onPress: () => apply({ allowReuse: false }) }, { text: t('cancel'), style: 'cancel' }]);
  };
  const status = (w: Tile) => kind === 'manage-visibility' ? visOptions.find(([k]) => k === w.visibility)?.[1] || ''
    : kind === 'manage-comments' ? (w.allowComments ? t('commentsOn') : t('commentsNotAllowed'))
    : (w.allowReuse ? t('reuseOn') : t('reuseOff'));
  return (
    <View>
      {kind === 'manage-visibility' ? (
        <Pills<string> style={{ marginBottom: 8 }} value={filter} onPick={setFilter} items={[['all', t('all')], ...visOptions].map(([key, label]) => ({ key, label }))} />
      ) : null}
      {!shown.length ? <T muted style={{ textAlign: 'center', marginTop: 40 }}>{t('nothingYet')}</T> : shown.map((w) => {
        const on = picked.includes(w.id);
        return (
          <Press key={w.id} onPress={() => setPicked((p) => (on ? p.filter((x) => x !== w.id) : [...p, w.id]))} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
            <Image source={{ uri: w.poster }} style={{ width: 56, height: 74, borderRadius: 14, backgroundColor: colors.surface }} contentFit="cover" />
            <View style={{ flex: 1, gap: 4 }}>
              <T weight="medium" size={16} numberOfLines={2}>{w.caption || '—'}</T>
              <T muted size={13.5}>{status(w)} · {new Date(w.at).toLocaleDateString()}</T>
            </View>
            <Tick on={on} />
          </Press>
        );
      })}
      {picked.length ? (
        <View style={{ marginTop: 16, paddingHorizontal: 16, paddingBottom: insets.bottom }}>
          <MainButton label={t('changeN', { n: picked.length })} busy={busy} onPress={ask} />
        </View>
      ) : null}
    </View>
  );
}
