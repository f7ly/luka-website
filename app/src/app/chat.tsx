// One conversation: what was said, who it's with, and how it can be answered (see ChatView). It shows at once from memory and
// reads itself again when something happens.
import { smallPicture } from '../lib/coverSize';
import { FaceRinged } from '../components/StoryTray';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, View } from 'react-native';
import { ChatHead, ChatView } from '../components/ChatView';
import { waveIn } from '../components/ChatMessage';
import { isMade } from '../components/ChatMoment';
import { RequestBar } from '../components/RequestBar';
import { STORY_GRADIENT } from '../components/StoryLayers';
import { Streak } from '../components/Streak';
import { Avatar, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { sayWords } from '../lib/chatSend';
import { liveOn, onLive, subscribeLive } from '../lib/live';
import { bringAhead } from '../lib/momentAhead';
import { setOpenLink } from '../lib/notifications';
import { handing } from '../lib/sending';
import { useSettings } from '../lib/settings';
import { activeLine, chatNow, inboxNow, loadInbox, refreshUnread, setChat, setInbox, withWaiting, type Conversation, type Msg, type StoryRef } from '../lib/social';
import { handStories, oneStory, storiesOf } from '../lib/stories';
import { toast } from '../components/WaveSheets';

export default function Chat() {
  const { id, track, at: foundAt, photo } = useLocalSearchParams<{ id: string; /** Opened from the camera beside a chat: straight to choosing a photo. */ photo?: string; track?: string; /** A line found by searching: the chat opens there. */ at?: string }>();
  // No banner for this chat's own new messages while it's open.
  useFocusEffect(useCallback(() => { setOpenLink(`/chat?id=${id}`); return () => setOpenLink(''); }, [id]));
  const other = Number(id); const { t, colors } = useSettings(); const account = useAccount(); const place = useMemo(() => ({ id: other, group: false }), [other]);
  // What the list already knows about this person, so the header is right from the first frame.
  const [convo, setConvo] = useState<Conversation>(() => chatNow(other) || { person: inboxNow()?.find((x) => x.person.id === other)?.person || null, messages: [], blocked: false, blockedBy: false });
  const [loaded, setLoaded] = useState(Boolean(chatNow(other)));
  const convoRef = useRef(convo); convoRef.current = convo;
  const update = (next: Conversation) => { convoRef.current = next; setChat(other, next); setConvo(next); };
  // How many messages back are read (more when you reach the top, or open one that's older).
  const far = useRef(200); const [deeper, setDeeper] = useState(false);
  const load = useCallback((sure?: boolean): Promise<void> => api<Conversation>(`/api/app/s/messages/${other}` + (far.current > 200 ? '?n=' + far.current : ''), { token: account.token }).then((r) => {
    setDeeper(r.messages.length >= far.current * 0.9 && far.current < 1000);
    // A line found by searching that's further back than this page.
    if (foundAt && far.current < 1000 && r.messages.length > 150 && !r.messages.some((m) => String(m.id) === foundAt)) { far.current = 1000; setTimeout(() => load(), 0); }
    if (!sure && handing(place)) return; // one is being handed over: it reads again once it's there
    update(withWaiting(other, r)); setLoaded(true); refreshUnread();
    // The camera's photos and videos of this chat come onto the phone before they're touched.
    if (!r.request) bringAhead(other, r.messages.filter((m) => !m.mine && (m.media?.once ? !m.media.opened : isMade(m.media) && ['photo', 'video'].includes(m.media!.kind))).slice(-5).reverse(), account.token).catch(() => {});
  }).catch(() => { setLoaded(true); if (sure) update(withWaiting(other, { ...convoRef.current, messages: convoRef.current.messages.filter((m) => m.id > 0) })); }), [other, account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  // New messages, "Seen" and typing come live the moment they happen; the chat also checks every
  // 2 seconds when the live connection is down (every 20 when it is up, just in case).
  const live = useSyncExternalStore(subscribeLive, liveOn, liveOn);
  const [typing, setTyping] = useState(false); const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { load(); const timer = setInterval(load, live ? 20000 : 2000); return () => clearInterval(timer); }, [load, live]);
  // Plain words are in the note itself: on screen at once, and the server's answer settles them a moment later.
  const arrived = (m?: { id: number; body: string; at: string }) => { const c = convoRef.current; if (!m || !loadedOnce.current || c.blocked || c.messages.some((x) => x.id === m.id)) return; update({ ...c, messages: [...c.messages, { id: m.id, mine: false, body: m.body, trackId: null, at: m.at }] }); };
  const loadedOnce = useRef(loaded); loadedOnce.current = loaded;
  useEffect(() => onLive((note) => {
    if (note.t === 'typing' && note.from === other) { setTyping(true); if (typingTimer.current) clearTimeout(typingTimer.current); typingTimer.current = setTimeout(() => setTyping(false), 4500); return; }
    if (note.t === 'message' && (note.from === other || note.to === other)) { if (note.from === other) { setTyping(false); arrived(note.said); } load(); }
    if (note.t === 'seen' && note.by === other) load();
  }), [other, load]);
  useEffect(() => () => { if (typingTimer.current) clearTimeout(typingTimer.current); }, []);

  const person = convo.person; const shut = convo.blocked || convo.blockedBy;
  const patch = (mid: number, x: Partial<Msg> | null) => update({ ...convoRef.current, messages: x ? convoRef.current.messages.map((m) => (m.id === mid ? { ...m, ...x } : m)) : convoRef.current.messages.filter((m) => m.id !== mid) });
  // The conversation goes to the top of the Inbox straight away.
  const said = (body: string, trackId: number | null) => { const list = inboxNow(); const p = convoRef.current.person; if (list && p) { const had = list.find((x) => x.person.id === other); setInbox([{ ...(had?.pinned ? { pinned: true } : {}), ...(had?.muted ? { muted: true } : {}), person: p, body: body || '🎵', trackId, at: new Date().toISOString(), mine: true, unread: 0 }, ...list.filter((x) => x.person.id !== other)]); } };
  const unblock = () => { update({ ...convo, blocked: false }); api(`/api/app/s/messages/${other}/block`, { method: 'DELETE', token: account.token }).catch(() => {}); };
  const hi = () => { sayWords({ place, token: account.token, me: Number(account.listener?.id), onFail: (w) => { if (w) toast(w); } }, t('hiWord')); said(t('hiWord'), null); };
  const lastMine = [...convo.messages].reverse().find((m) => m.mine && m.id > 0); const seen = convo.seen || (convo.seenAt && lastMine ? { id: lastMine.id, at: convo.seenAt } : null);
  const active = convo.active; const delivered = useCallback((m: Msg) => Boolean(active && (active.now || active.at > m.at)), [active?.now, active?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <ChatView place={place} me={Number(account.listener?.id)} messages={convo.messages} loaded={loaded} draftKey={(account.listener?.id || 0) + ':p' + other} person={person} name={person?.name || ''} foundAt={foundAt} track={track ? Number(track) : null} photo={Boolean(photo)} quiet={convo.request}
      reload={() => load(true)} patch={patch} onSaid={said} onLeft={loadInbox} onTyping={() => { if (account.token) api(`/api/app/s/messages/${other}/typing`, { method: 'POST', token: account.token }).catch(() => {}); }}
      typing={typing && !shut ? true : null} seen={seen && person ? { ...seen, faces: [person] } : null} delivered={delivered} older={deeper ? () => { far.current = Math.min(1000, far.current + 400); load(); } : undefined}
      // Safe mode: a link from someone you don't follow stays covered until you tap it. A wave is shown as itself, never covered.
      covered={(m) => !waveIn(m.body) && !m.mine && convo.safeMode !== false && !convo.trusted && /(https?:\/\/|www\.)/i.test(m.body || '')}
      over={(m) => (m.story ? <StoryAbout s={m.story} mine={m.mine} emoji={m.story.kind === 'react' ? m.body : ''} /> : null)}
      head={<ChatHead onBack={() => (router.canGoBack() ? router.back() : router.replace('/messages'))} name={person?.name || ''} line={typing && !shut ? t('typingWord') : activeLine(active, t)} face={<FaceRinged id={other} name={person?.name || ''} uri={person?.avatar || undefined} size={44} here={Boolean(active?.now) && !shut} />}
        marks={<>{person?.verified ? <VerifiedBadge of={person} tone={person.verified} size={17} owner={person.owner} /> : null}<Streak s={convo.streak} name={person?.name || ''} size={15} /></>}
        onPress={() => person && router.push({ pathname: '/wave-profile', params: person.artistId ? { kind: 'artist', id: String(person.artistId) } : { kind: 'person', id: String(person.id) } })}
        end={<GlassIcon icon="ellipsis-horizontal" onPress={() => router.push({ pathname: '/chat-info', params: { id: String(other) } })} label={t('moreOptions')} />} />}
      empty={shut ? null : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, paddingBottom: 40 }}>
          <Avatar name={person?.name || ''} uri={person?.avatar || undefined} size={92} /><T weight="bold" size={20} numberOfLines={1} style={{ marginTop: 8 }}>{person?.name}</T><T muted size={14.5} style={{ textAlign: 'center', paddingHorizontal: 30 }}>{t('startHistory')}</T>
          <Press onPress={hi} scaleTo={0.94} style={{ marginTop: 12, paddingHorizontal: 20, height: 44, borderRadius: 22, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><T weight="semi" size={15.5}>{t('sayHi')}</T></Press>
        </View>
      )}
      foot={shut ? (
        <View style={{ gap: 10, paddingVertical: 6 }}>
          <T muted size={13.5} style={{ textAlign: 'center' }}>{convo.blocked ? t('youBlocked') : t('accountGone')}</T>
          {convo.blocked ? <Press onPress={unblock} style={{ height: 52, borderRadius: 26, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={16}>{t('unblockChat')}</T></Press> : null}
        </View>
      ) : convo.request ? <RequestBar id={other} name={person?.name || ''} token={account.token} onTaken={() => { update({ ...convoRef.current, request: undefined }); setTimeout(load, 500); }} /> : undefined} />
  );
}

/** Which story a message was about: who it was to, the story itself (tap to watch it, while it's
 *  there), or the question that was answered. */
function StoryAbout({ s, mine, emoji }: { s: StoryRef; mine: boolean; emoji: string }) {
  const { t, colors } = useSettings();
  const account = useAccount();
  const [opening, setOpening] = useState(false);
  const label = s.kind === 'share' ? (mine ? t('youSentStory') : t('sentYouStory'))
    : s.kind === 'react' ? (mine ? t('youReactedStory', { e: emoji }) : t('reactedYourStory', { e: emoji }))
    : s.kind === 'answer' ? (mine ? t('youAnswered') : t('answeredYourQuestion'))
      : mine ? t('youRepliedStory') : t('repliedYourStory');
  const watch = async () => {
    if (!s.id || !s.owner || opening) return;
    setOpening(true);
    // Just that story (it may be one sent to you only, not on their tray).
    const g = await oneStory(s.id, account.token).catch(() => null) || (await storiesOf(s.owner.kind, s.owner.id, account.token)).find((x) => x.stories.some((y) => y.id === s.id));
    setOpening(false);
    if (!g) { Alert.alert(t('storyUnavailable')); return; }
    handStories([g]);
    router.push({ pathname: '/story', params: { key: g.key, from: 'profile', start: String(s.id) } });
  };
  return (
    <View style={{ gap: 6, alignItems: mine ? 'flex-end' : 'flex-start' }}>
      <T muted size={12}>{label}</T>
      {s.kind === 'answer' && s.prompt ? (
        <LinearGradient colors={[...STORY_GRADIENT]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ maxWidth: 220, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 }}>
          <T weight="bold" size={14} style={{ color: '#fff', textAlign: 'center' }}>{s.prompt}</T>
        </LinearGradient>
      ) : null}
      {s.kind !== 'answer' ? (s.id ? (
        <View style={{ flexDirection: mine ? 'row' : 'row-reverse', gap: 8, alignItems: 'stretch' }}>
          <Press onPress={watch} scaleTo={0.96} accessibilityLabel={t('watchStory')} style={{ width: 112, height: 199, borderRadius: 20, overflow: 'hidden', backgroundColor: colors.raised }}>
            {s.poster ? <Image source={smallPicture(s.poster)} style={{ width: '100%', height: '100%' }} contentFit="cover" cachePolicy="memory-disk" /> : (
              // A video story without a cover: a tile to tap and watch it.
              <LinearGradient colors={['#2a2a2e', '#121214']} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={s.video ? 'play' : 'image-outline'} size={30} color="#fff" />
              </LinearGradient>
            )}
            {opening ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.3)' }} /> : null}
          </Press>
          <View style={{ width: 3, borderRadius: 2, backgroundColor: colors.line }} />
        </View>
      ) : (
        <View style={{ paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, borderWidth: 1, borderColor: colors.line }}>
          <T muted size={12}>{t('storyUnavailable')}</T>
        </View>
      )) : null}
    </View>
  );
}
