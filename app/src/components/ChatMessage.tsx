// One message as it's drawn in a chat, of two or a group: its words, its picture, its song or whatever it carries, how it's
// doing while it goes, and what's under it.
import { useRef, type ReactNode } from 'react';
import { ActivityIndicator, useWindowDimensions, View } from 'react-native';
import { useSettings } from '../lib/settings';
import { letGo, sendAgain, wasHere, type Place } from '../lib/sending';
import type { Msg } from '../lib/social';
import { waveOf } from '../lib/answered';
import { ChatSong } from './ChatSong';
import { WaveLink } from './ChatParts';
import { OnceBubble, PollBubble } from './ChatMore';
import type { Made } from './ChatMoment';
import { LinkCard, linkIn } from './LinkCard';
import { AnsweredBox, PassOn, PhotoBubble, Reactions, VideoBubble, VoiceBubble } from './MessageParts';
import { Ring } from './Ring';
import { StickerBubble } from './Stickers';
import { Translated } from './Translated';
import { Avatar, Icon, Press, T } from './ui';

export type Box = { x: number; y: number; w: number; h: number };
export type Acts = { /** Held: where it is on the screen. */ hold: (m: Msg, box: Box) => void; photo: (m: Msg) => void; film: (m: Msg) => void; once: (m: Msg, made: Made) => void; goTo: (id: number) => void; /** A covered link, shown. */ uncover?: (id: number) => void; /** A picture or a wave, sent on. */ pass?: (m: Msg) => void };
export const waveIn = waveOf;
export const ROUND = 20, CLOSE = 6;
/** 2:41 PM. */
export const timeOf = (at: string, lang: string) => new Date(at).toLocaleTimeString(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-US', { hour: 'numeric', minute: '2-digit' });
/** Made to be looked at once, and it was. */
export const spent = (m: Msg) => Boolean(m.media?.once && m.media.opened && !m.out);

/** What a message is, without its time or its sender. `up`, `down`: it stands close to the one over or under it. */
export function MessageBody({ m, place, up, down, covered, found, acts, from, name }: { /** What it answers, and whose that was. */ from?: Msg; name?: string; m: Msg; place: Place; up?: boolean; down?: boolean; covered?: boolean; found?: boolean; acts?: Acts }) {
  const { t, colors } = useSettings(); const { width } = useWindowDimensions(); const at = useRef<any>(null); const mine = m.mine;
  const hold = () => { if (acts) at.current?.measureInWindow((x: number, y: number, w: number, h: number) => acts.hold(m, { x, y, w, h })); };
  const wave = waveIn(m.body); const right = /^[^A-Za-z\u0590-\u08ff]*[\u0590-\u08ff]/.test(m.body || ''); const kind = m.media?.kind; const kept = wasHere(m.id); const ink = mine ? colors.mineText : colors.text; const going = m.out === 'up' && m.part !== undefined;
  const quote = m.replyTo ? <AnsweredBox to={m.replyTo} from={from} name={name} mine={mine} onPress={acts ? () => acts.goTo(m.replyTo!.id) : undefined} /> : null; const side = mine ? 'flex-end' as const : 'flex-start' as const;
  const corner = { borderRadius: ROUND, ...(up ? { [mine ? 'borderTopRightRadius' : 'borderTopLeftRadius']: CLOSE } : {}), ...(down ? { [mine ? 'borderBottomRightRadius' : 'borderBottomLeftRadius']: CLOSE } : {}) };
  const said = m.body && !wave ? <><T size={16.5} style={{ color: ink, lineHeight: 22, writingDirection: right ? 'rtl' : 'ltr', textAlign: right ? 'right' : 'left' }}>{m.body}</T><Translated text={m.body} link={false} size={16.5} color={ink} faint={mine ? colors.mineText : colors.muted} /></> : null;
  const bubble = (inside: ReactNode) => <Press onLongPress={hold} delayLongPress={350} scaleTo={0.98} style={{ gap: 6, paddingTop: 9, paddingBottom: 10, paddingHorizontal: 14, ...corner, backgroundColor: mine ? colors.mine : colors.raised, ...(found ? { borderWidth: 2, borderColor: colors.solidInk } : {}) }}>{inside}</Press>;
  /** Over a picture while it goes up: how much, and a way to stop it. */
  const over = (inside: ReactNode) => (
    <View>{inside}{m.out && m.out !== 'failed' ? (
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: ROUND, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' }}>
        {going || m.out === 'waiting' ? <Press onPress={() => letGo(place, m.id)} hitSlop={14} accessibilityLabel={t('cancel')}><Ring part={m.part || 0} size={54} line={4}><Icon name="close" size={19} color="#fff" /></Ring></Press> : <ActivityIndicator color="#fff" />}
      </View>) : null}</View>
  );
  /** A picture or a wave with its way on to someone else beside it, toward the middle. */
  const beside = (inside: ReactNode) => (acts?.pass && m.id > 0 && !m.out && !m.story ? <View style={{ flexDirection: mine ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>{inside}<PassOn onPress={() => acts.pass!(m)} /></View> : inside);
  const what = () => {
    if (m.media?.once) return <OnceBubble id={place.id} m={m} onShow={(x) => acts?.once(m, x)} onLong={hold} />;
    if (kind === 'poll') return <PollBubble kind={place.group ? 'group' : 'chat'} id={place.id} m={m} onLong={hold} />;
    if (kind === 'sticker') return <>{quote}<StickerBubble url={m.media!.url} w={m.media!.w} h={m.media!.h} onLong={hold} /></>;
    if (kind === 'photo' || kind === 'video') return <>{quote}{beside(over(kind === 'photo'
      ? <PhotoBubble url={kept?.url || m.media!.url} w={m.media!.w} h={m.media!.h} onOpen={() => acts?.photo(m)} onLong={hold} />
      : <VideoBubble m={{ ...m.media!, poster: kept?.poster || m.media!.poster }} going={Boolean(m.out)} onOpen={() => acts?.film(m)} onLong={hold} />))}{said ? bubble(said) : null}</>;
    if (wave && !covered) return <>{quote}{beside(<WaveLink id={wave} onLong={hold} />)}</>;
    return <>
      {quote}
      {m.trackId ? <ChatSong id={m.trackId} onLong={hold} /> : null}
      {m.body || kind === 'voice' ? bubble(<>
        {kind === 'voice' ? <VoiceBubble url={kept?.url || m.media!.url} seconds={m.media!.seconds} seed={Math.abs(Math.round(m.id)) % 23} mine={mine} /> : null}
        {covered ? <Press onPress={() => acts?.uncover?.(m.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="eye-off-outline" size={16} /><T size={14} muted>{t('safeModeHidden')}</T></Press> : said}
      </>) : null}
      {!m.out && !covered && linkIn(m.body) ? <LinkCard url={linkIn(m.body)} onLong={hold} /> : null}
    </>;
  };
  return <View ref={at} collapsable={false} style={{ gap: 5, maxWidth: Math.min(width * 0.725, 420), alignItems: side, opacity: m.out === 'waiting' && kind !== 'photo' && kind !== 'video' ? 0.55 : 1 }}>{what()}</View>;
}

/** What stands under a message: how it's doing, or that it was seen. */
export function Under({ m, seen, state, faces, onPress }: { m: Msg; /** When they read it. */ seen?: string; state?: 'sent' | 'delivered'; /** Who read it. */ faces?: { name: string; avatar?: string | null }[]; onPress?: () => void }) {
  const { t, colors, lang } = useSettings(); const bad = m.out === 'failed';
  const word = m.out === 'up' ? t('sendingWord') + (m.part !== undefined ? ` ${Math.round(m.part * 100)}%` : '') : m.out === 'waiting' ? t('waitingNet') : bad ? t('notSentRetry') : faces ? t('seen') + (seen ? ' ' + timeOf(seen, lang) : '') : state === 'delivered' ? t('deliveredWord') : state === 'sent' ? t('sentState') : '';
  if (!word) return null;
  return (
    <Press onPress={onPress} disabled={!onPress} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 17, marginTop: 5 }}>
      {m.out === 'up' && m.part === undefined ? <ActivityIndicator size="small" color={colors.muted} style={{ transform: [{ scale: 0.65 }], width: 14, height: 14 }} /> : m.out === 'waiting' ? <Icon name="time-outline" size={14} color={colors.muted} /> : null}
      {faces ? <View style={{ flexDirection: 'row' }}>{faces.slice(0, 3).map((f, i) => <View key={i} style={{ marginLeft: i ? -5 : 0 }}><Avatar name={f.name} uri={f.avatar || undefined} size={15} /></View>)}</View> : null}
      <T weight="medium" muted={!bad} size={12.5} maxFontSizeMultiplier={1.3} style={bad ? { color: colors.red } : undefined}>{word}</T>
    </Press>
  );
}

/** The message with what goes beside it: try again, its marks and the emoji left on it. */
export function MessageLine({ place, children, m }: { place: Place; m: Msg; children: ReactNode }) {
  const { t, colors } = useSettings(); const mine = m.mine;
  return (
    <>
      {m.out === 'failed' ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}><Press onPress={() => sendAgain(place, m.id)} hitSlop={8} accessibilityLabel={t('tryAgain')} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' }}><Icon name="refresh" size={20} color={colors.bg} /></Press><View style={{ flexShrink: 1 }}>{children}</View></View> : children}
      {m.reactions?.length ? <Reactions list={m.reactions} mine={mine} /> : null}
      {m.edited || m.starred ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3, alignSelf: mine ? 'flex-end' : 'flex-start', paddingHorizontal: 4 }}>{m.starred ? <Icon name="star" size={12} color={colors.muted} /> : null}{m.edited ? <T muted size={11.5}>{t('editedWord')}</T> : null}</View> : null}
    </>
  );
}

/** Several that opened once and are over: one quiet line. */
export function Spent({ n, onLong }: { n: number; onLong?: () => void }) {
  const { t, colors } = useSettings();
  return <Press onLongPress={onLong} disabled={!onLong} style={{ flexDirection: 'row', alignItems: 'center', gap: 7, height: 30 }}><Icon name="eye-off-outline" size={18} color={colors.muted} /><T weight="medium" muted size={14}>{n > 1 ? t('nOpened', { n }) : t('onceOpened')}</T></Press>;
}
