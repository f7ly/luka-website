// The top of someone's page in the music, above the waves: their name, what they are, their numbers and their words beside their picture, then the buttons.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Platform, Share, useWindowDimensions, View } from 'react-native';
import { API_BASE } from '../lib/api';
import { cardWidth } from '../lib/coverSize';
import type { Track } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { PlayButton } from './Moving';
import { BackArrow, SIDE, SmallTitle } from './MusicParts';
import type { WaveTop } from './Page';
import { BannerFade } from './PersonHead';
import { ARABIC, Avatar, Icon, Press, T, tight, useRow, WholeCover } from './ui';

const FACE = 116;

/** Someone's name: on one line when it fits, over more lines when it's long, never cut. */
export function FaceName({ children, room, most = 33, badge }: { children: string; room: number; most?: number; badge?: ReactNode }) {
  const { bigger } = useSettings(); const row = useRow(); const wide = (room - (badge ? 31 : 0)) / bigger; const arabic = ARABIC.test(children);
  const longest = Math.max(1, ...children.split(/\s+/).map((w) => w.length)); const each = 0.55;
  const one = [most, most - 2, most - 4, most - 6].find((n) => children.length * each * n <= wide);
  const size = one ?? [most - 4, 26, 23, 20].find((n) => n <= most && longest * each * n <= wide && Math.ceil((children.length * each * n) / wide) <= 3) ?? 18;
  return (
    <View style={[row, { gap: 7, alignItems: 'center' }]}>
      <T weight="bold" size={size} style={{ flexShrink: 1, lineHeight: Math.round(size * (arabic ? 1.42 : 1.21)), letterSpacing: tight(children, size * -0.05) }}>{children}</T>
      {badge}
    </View>
  );
}

/** What someone's page puts above its waves: `<Page wave={faceTop({...})}>`. */
export function faceTop(p: Top): WaveTop {
  return { crest: 132, side: <BackArrow />, title: <SmallName name={p.name} badge={p.smallBadge} />, top: <FaceTop {...p} />, behind: p.banner ? <Banner uri={p.banner} /> : undefined };
}
/** Their banner, as on their profile. */
function Banner({ uri }: { uri: string }) {
  const { colors } = useSettings();
  return <><Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" cachePolicy="memory-disk" /><BannerFade into={colors.bg} /></>;
}
type Top = { /** Behind it all. */ banner?: string; name: string; picture?: string; badge?: ReactNode; /** The same in the small bar. */ smallBadge?: ReactNode; /** Their @username and what they are. */ handle?: ReactNode; counts?: ReactNode; city?: string; bio?: string; buttons?: ReactNode; onPicture?: () => void };

function SmallName({ name, badge }: { name: string; badge?: ReactNode }) {
  const row = useRow();
  return <View style={[row, { gap: 6, alignItems: 'center', maxWidth: '100%' }]}><View style={{ flexShrink: 1 }}><SmallTitle>{name}</SmallTitle></View>{badge}</View>;
}

function FaceTop({ name, picture, badge, handle, counts, city, bio, buttons, onPicture, banner }: Top) {
  const row = useRow(); const { rtl } = useSettings(); const { width } = useWindowDimensions(); const room = width - SIDE * 2 - FACE - 12;
  const face = name ? <Avatar name={name} uri={picture || undefined} size={FACE} /> : <View style={{ width: FACE, height: FACE }} />;
  return (
    <View style={{ paddingHorizontal: SIDE, paddingBottom: 8 }}>
      <View style={[row, { height: 32, alignItems: 'center' }]}><BackArrow /></View>
      <View style={[row, { marginTop: banner ? 66 : 10, gap: 12, minHeight: FACE, alignItems: 'center', justifyContent: 'space-between' }]}>
        <View style={{ flex: 1, minWidth: 0, alignItems: rtl ? 'flex-end' : 'flex-start' }}>
          {name ? <FaceName room={room} badge={badge}>{name}</FaceName> : null}
          {handle ? <View style={{ marginTop: 3, maxWidth: '100%' }}>{handle}</View> : null}
          {counts ? <View style={{ marginTop: 9, maxWidth: '100%' }}>{counts}</View> : null}
        </View>
        {onPicture ? <Press onPress={onPicture} scaleTo={0.95}>{face}</Press> : face}
      </View>
      <Words bio={bio} city={city} />
      {buttons ? <View style={[row, { gap: 9, marginTop: 14, height: 42 }]}>{buttons}</View> : null}
    </View>
  );
}

/** Their bio, right under their name: three lines of it, all of it when touched. */
function Words({ bio, city }: { bio?: string; city?: string }) {
  const { t } = useSettings(); const row = useRow(); const [more, setMore] = useState(false);
  if (!bio && !city) return null;
  return (
    <View style={{ marginTop: 10, gap: 4 }}>
      {bio ? (
        <Press onPress={() => setMore(!more)} scaleTo={0.99}>
          <T size={15} numberOfLines={more ? undefined : 3} style={{ lineHeight: 22, writingDirection: 'auto' as any }}>{bio}</T>
          {!more && (bio.length > 120 || bio.split('\n').length > 3) ? <T muted weight="semi" size={13}>{t('showMore')}</T> : null}
        </Press>
      ) : null}
      {city ? <View style={[row, { gap: 4 }]}><Icon name="location-outline" size={15} /><T muted size={14} style={{ flexShrink: 1 }}>{city}</T></View> : null}
    </View>
  );
}

/** A button of theirs: the wide ones have words, the small ones an icon. */
export function Pill({ words, icon, full, onPress }: { words: string; icon?: string; /** In the ground's opposite. */ full?: boolean; onPress: () => void }) {
  const { colors } = useSettings(); const ink = full ? colors.solidText : colors.text;
  return (
    <Press haptic onPress={onPress} scaleTo={0.95} accessibilityLabel={words} style={{ ...(icon ? { width: 52 } : { flex: 1, paddingHorizontal: 10 }), height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: full ? colors.solid : colors.raised }}>
      {icon ? <Icon name={icon as any} size={21} color={ink} /> : <T weight="semi" size={15.5} numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color: ink, letterSpacing: tight(words, -0.31) }}>{words}</T>}
    </Press>
  );
}

/** What the page's owner has there: edit, share, settings and their numbers. */
export function MyButtons({ onEdit, onShare, children }: { onEdit: () => void; onShare: () => void; children?: ReactNode }) {
  const { t } = useSettings();
  return (
    <>
      <Pill full words={t('edit')} onPress={onEdit} />
      <Pill icon="share-outline" words={t('share')} onPress={onShare} />
      <Pill icon="w-t-gear" words={t('settings')} onPress={() => router.push('/settings')} />
      <Pill icon="w-t-bars" words={t('yourInsights')} onPress={() => router.push('/insights')} />
      {children}
    </>
  );
}
export function sharePerson(id: number, name: string) {
  const link = `${API_BASE}/u/${id}`;
  Share.share(Platform.OS === 'ios' ? { message: `${name} — LuKaWaves`, url: link } : { message: `${name} — LuKaWaves ${link}` }).catch(() => {});
}

/** Followers and following; each opens its own list. */
export function FaceCounts({ id, followers, following }: { id: number; followers: number; following: number }) {
  const row = useRow(); const { t } = useSettings();
  const one = (kind: 'followers' | 'following', n: number, words: string) => (
    <Press onPress={() => router.push({ pathname: '/people-list', params: { id: String(id), kind } })} hitSlop={6} style={[row, { gap: 4, alignItems: 'center' }]}><T weight="bold" size={15}>{n}</T><T muted size={15}>{words}</T></Press>
  );
  return <View style={[row, { flexWrap: 'wrap', columnGap: 12, rowGap: 2 }]}>{one('followers', followers, t('followers'))}{one('following', following, t('followingList'))}</View>;
}

/** Their songs' heading, with the ways to play them all. */
export function TracksHead({ title, onRadio, onShuffle, onPlay, playing }: { title: string; onRadio?: () => void; onShuffle?: () => void; onPlay: () => void; playing: boolean }) {
  const row = useRow(); const { t, colors } = useSettings();
  return (
    <View style={[row, { paddingHorizontal: SIDE, minHeight: 56, marginBottom: 5, gap: 20, alignItems: 'center' }]}>
      <T weight="bold" size={26} style={{ flex: 1, letterSpacing: tight(title, -1.17) }}>{title}</T>
      {onRadio ? <Press haptic song onPress={onRadio} hitSlop={10} accessibilityLabel={t('radio')}><Icon name="radio-outline" size={26} /></Press> : null}
      {onShuffle ? <Press haptic song onPress={onShuffle} hitSlop={10} accessibilityLabel={t('shuffle')}><Icon name="w-t-shuffle" size={27} /></Press> : null}
      <PlayButton playing={playing} size={26} color={colors.solidText} onPress={onPlay} style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }} />
    </View>
  );
}

/** A song in their rows of covers. */
export function SongCard({ track, under, onPress, onHold, high = 116 }: { track: Track; under?: string; onPress: () => void; onHold?: () => void; high?: number }) {
  return (
    <Press onPress={onPress} onLongPress={onHold} scaleTo={0.95} style={{ width: cardWidth(track, high) }}>
      <WholeCover track={track} room={{ width: high * 2, height: high }} radius={20} />
      <T weight="semi" size={15} numberOfLines={1} style={{ marginTop: 10, letterSpacing: tight(track.title, -0.375) }}>{track.title}</T>
      {under ? <T muted size={12.5} numberOfLines={1} style={{ marginTop: 1 }}>{under}</T> : null}
    </Press>
  );
}
