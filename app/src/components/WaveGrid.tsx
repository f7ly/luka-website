// Waves as a grid of tall tiles (three across) with the views on each, like a TikTok profile.
// Tapping one opens the list from that wave.
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useAccount } from '../lib/account';
import { peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import { handWaves, listOf, short, type Wave } from '../lib/waves';
import { Icon, Press, T } from './ui';
import { WavePicture } from './VideoStill';

// A long grid holds only the rows on screen and two screens either side: hundreds of pictures at once made the
// phone heavy. Where it is on the screen is looked at a few times a second, so it works inside any page.
const LONG = 36;
/** How tall a tile is for its width. */ export const SHAPE = 1.364;
function useRows(count: number, row: number, on: boolean) {
  const box = useRef<any>(null); const { height } = useWindowDimensions();
  const some = Math.ceil((height * 3) / row) + 1;
  const [[from, to], setRows] = useState<[number, number]>([0, some]);
  useFocusEffect(useCallback(() => {
    if (!on) return;
    const look = () => box.current?.measureInWindow?.((_x: number, y: number, w: number) => {
      if (!w) return; // not laid out, or its page is behind another
      // By steps of a few rows, so a small move changes nothing.
      const a = Math.max(0, Math.floor((-y - height * 2) / row / 4) * 4); const b = Math.max(some, Math.ceil((-y + height * 3) / row / 4) * 4);
      setRows((was) => (was[0] === a && was[1] === b ? was : [a, b]));
    });
    look(); const timer = setInterval(look, 150);
    return () => clearInterval(timer);
  }, [on, row, height, some]));
  if (!on) return { box, from: 0, to: count };
  const last = Math.min(count, Math.max(to, 0)); return { box, from: Math.min(from, Math.max(0, count - some)), to: last };
}

export function WaveTiles({ waves, list, width, columns = 3, open, gap = 3, first, tag, watched, shape = SHAPE, plain }: { shape?: number; /** Only the pictures: no count on them, and the word on one as it is. */ plain?: boolean; /** The one they've just come from. */ watched?: number; gap?: number; /** A cell before them all. */ first?: React.ReactNode; /** A word on one of them; `onEdit` changes which. */ tag?: { id: number; label: string; onEdit?: () => void }; waves: Wave[]; list: string; width: number; columns?: number; /** Instead of opening the wave. */ open?: (w: Wave) => void }) {
  const { colors, t } = useSettings();
  const pinned = t('pinnedWord');
  const w = (width - gap * (columns - 1)) / columns;
  const row = w * shape + gap; const cells: (Wave | null)[] = first ? [null, ...waves] : waves; const rows = Math.ceil(cells.length / columns); const long = waves.length > LONG;
  const { box, from, to } = useRows(rows, row, long);
  return (
    <View ref={box} collapsable={false} style={{ flexDirection: 'row', flexWrap: 'wrap', gap, ...(long ? { alignContent: 'flex-start', height: rows * row - gap, paddingTop: from * row } : {}) }}>
      {(long ? cells.slice(from * columns, to * columns) : cells).map((x) => (!x ? <Fragment key="first">{first}</Fragment> :
        <Press key={x.id} onPress={() => (open ? open(x) : router.push({ pathname: '/wave', params: { id: String(x.id), list: list || 'hand:' + handWaves(waves) } }))} scaleTo={0.97} style={{ width: w, height: w * shape, backgroundColor: colors.raised }}>
          <WavePicture wave={x} fade={180} />
          {x.kind === 'photo' ? <View style={{ position: 'absolute', right: 7, top: 7 }}><Icon name="w-photos-on" size={19} color="#fff" /></View> : null}
          {/* Pinned to the top of the profile, like TikTok. */}
          {tag?.id === x.id && plain ? <T weight="bold" size={13.5} style={{ position: 'absolute', left: 8, top: 7, color: '#fff', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 3 }}>{tag.label}</T> : tag?.id === x.id ? <View style={{ position: 'absolute', left: 6, top: 6, paddingHorizontal: 6, height: 20, borderRadius: 4, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center' }}><T weight="bold" size={11} style={{ color: '#fff' }}>{tag.label}</T></View> : null}
          {tag?.id === x.id && tag.onEdit ? <Press onPress={tag.onEdit} hitSlop={8} accessibilityLabel={t('edit')} style={{ position: 'absolute', right: 6, bottom: 5, width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}><Icon name="pencil" size={13} color="#fff" /></Press> : null}
          {x.pinned && !tag && !plain ? (
            <View style={{ position: 'absolute', left: 6, top: 6, paddingHorizontal: 6, height: 20, borderRadius: 4, backgroundColor: colors.over, justifyContent: 'center' }}>
              <T weight="bold" size={11} style={{ color: colors.overText }}>{pinned}</T>
            </View>
          ) : null}
          {plain ? null : <>
          <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.45)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '35%' }} />
          <View pointerEvents="none" style={{ position: 'absolute', left: 8, bottom: 7, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="play-outline" size={13} color="#fff" />
            <T weight="semi" size={13} maxFontSizeMultiplier={1.2} style={{ color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>{short(x.views)}</T>
          </View>
          </>}
          {watched === x.id ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', gap: 4 }}><Icon name="play" size={20} color="#fff" /><T weight="bold" size={13} style={{ color: '#fff', textAlign: 'center' }}>{t('justWatched')}</T></View> : null}
          {x.state === 'hidden' || x.state === 'banned' ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}><Icon name={x.state === 'banned' ? 'hand-left-outline' : 'eye-off-outline'} size={26} color="#fff" /></View> : null}
          {x.state === 'blocked' || x.state === 'review' ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
            <Icon name="alert-circle" size={24} color={colors.red} />
            <T weight="bold" size={12} style={{ color: '#fff' }}>{t('waveBlocked')}</T>
          </View> : null}
        </Press>
      ))}
    </View>
  );
}

/** How tall a row of three is, its gap included. */
export const tileRow = (width: number, columns = 3, gap = 3) => ((width - gap * (columns - 1)) / columns) * SHAPE + gap;

/** A profile's Waves section (a person or an artist page). Shows nothing when there are none. */
export function ProfileWaves({ kind, id, title }: { kind: 'person' | 'artist'; id: number; title?: string }) {
  const { t } = useSettings();
  const account = useAccount();
  const { width } = useWindowDimensions();
  const path = `/api/app/w/${kind}/${id}`;
  const [waves, setWaves] = useState<Wave[]>(peek<{ waves: Wave[] }>(path, account.token)?.waves || []);
  useEffect(() => { if (id) listOf(kind, id, account.token).then((r) => setWaves(r.waves)).catch(() => {}); }, [kind, id, account.token]);
  if (!waves.length) return null;
  return (
    <View style={{ gap: 10, marginTop: 8 }}>
      <T weight="bold" size={20} style={{ paddingHorizontal: 16 }}>{title || t('wavesTitle')}</T>
      <WaveTiles waves={waves.slice(0, 9)} list={`${kind}:${id}`} width={width} />
    </View>
  );
}
