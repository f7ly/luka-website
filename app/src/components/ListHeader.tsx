// Top of a list page: its name and how many are in it beside its picture, then play, shuffle and download, all above the waves.
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Alert, useWindowDimensions, View } from 'react-native';
import { useCatalog, type Track } from '../lib/catalog';
import { smartMix } from '../lib/extras';
import { downloadProblem, downloadSongs, downloadsSupported, downloadsVersion, isDownloaded, removeDownloads, subscribeDownloads } from '../lib/songCache';
import { useCoverSize } from '../lib/coverSize';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { PlayButton } from './Moving';
import { BackArrow, Big, SIDE, SmallTitle } from './MusicParts';
import type { WaveTop } from './Page';
import { Icon, Press, T, useRow, WholeCover } from './ui';

type Top = { title: string; subtitle?: ReactNode; cover?: string; ratio?: number | null; list: Track[]; art?: ReactNode; actions?: ReactNode; end?: ReactNode };

/** What a list's page puts above its waves: `<Page wave={listTop({...})}>`. */
export function listTop(p: Top): WaveTop {
  return { crest: 140, side: <BackArrow />, title: <SmallTitle>{p.title}</SmallTitle>, end: p.end, top: <ListTop {...p} /> };
}

function ListTop({ title, subtitle, cover, ratio, list, art, actions, end }: Top) {
  const row = useRow(); const { width } = useWindowDimensions(); const inner = width - SIDE * 2;
  // A wide picture is wider and lower, so the name keeps its room.
  const place = { width: Math.min(188, inner * 0.52), height: 128 }; const own = useCoverSize({ cover, coverRatio: ratio }, place).width;
  const picture = art === undefined ? (cover ? <WholeCover track={{ cover, coverRatio: ratio }} room={place} radius={24} /> : null) : art;
  return (
    <View style={{ paddingHorizontal: SIDE, paddingBottom: 6 }}>
      <View style={[row, { height: 38, alignItems: 'center', justifyContent: 'space-between' }]}><BackArrow />{end}</View>
      <View style={[row, { marginTop: 12, gap: 16, minHeight: 128, alignItems: 'center' }]}>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Big room={picture ? inner - 16 - (art === undefined ? own : 128) : undefined}>{title}</Big>
          {typeof subtitle === 'string' ? <T muted size={15}>{subtitle}</T> : subtitle}
        </View>
        {picture}
      </View>
      <ListButtons list={list} actions={actions} />
    </View>
  );
}

/** Play, shuffle, download and the smart shuffle of a list; `actions` are its own. */
export function ListButtons({ list, actions, inset }: { list: Track[]; actions?: ReactNode; /** In a page's own rows. */ inset?: boolean }) {
  const { colors, t } = useSettings(); const player = usePlayer(); const catalog = useCatalog(); const row = useRow();
  useSyncExternalStore(subscribeDownloads, downloadsVersion, downloadsVersion);
  const [saving, setSaving] = useState('');
  const urls = list.map((x) => x.audioUrl).filter(Boolean);
  const allSaved = urls.length > 0 && urls.every(isDownloaded);
  const toggleDownload = async () => {
    if (saving) return;
    if (allSaved) { await removeDownloads(urls); return; }
    setSaving('0/' + urls.length);
    await downloadSongs(urls, (done, total) => setSaving(done + '/' + total));
    setSaving('');
    if (downloadProblem() === 'space') Alert.alert(t('noSpaceTitle'), t('noSpaceBody'));
  };
  const playingHere = player.current && list.some((item) => item.id === player.current?.id);
  if (!list.length && !actions) return null;
  return (
    <View style={[row, { alignItems: 'center', justifyContent: 'space-between', marginTop: inset ? 0 : 14, minHeight: 52, paddingHorizontal: inset ? SIDE : 0, marginBottom: inset ? 8 : 0 }]}>
      <View style={[row, { gap: 22, alignItems: 'center' }]}>
        {list.length > 1 ? <Press song onPress={() => player.playList(list, undefined, { shuffle: true })} hitSlop={10} accessibilityLabel={t('shuffle')}><Icon name="w-t-shuffle" size={26} /></Press> : null}
        {/* Download: the whole list plays with no network. */}
        {downloadsSupported && list.length > 0 ? (
          <Press song onPress={toggleDownload} hitSlop={10} accessibilityLabel={t('download')} style={[row, { gap: 4, alignItems: 'center' }]}>
            <Icon name={allSaved ? 'arrow-down-circle' : 'arrow-down-circle-outline'} size={26} />
            {saving ? <T muted size={11}>{saving}</T> : null}
          </Press>
        ) : null}
        {/* Smart shuffle: the list mixed with a song you might like after every third. */}
        {list.length > 1 ? <Press song onPress={() => player.playList(smartMix(list, catalog.tracks), undefined, { shuffle: false })} hitSlop={10} accessibilityLabel={t('smartShuffle')}><Icon name="w-t-spark" size={25} /></Press> : null}
        {actions}
      </View>
      {list.length ? (
        <PlayButton playing={Boolean(playingHere && player.playing)} size={24} color={colors.solidText} onPress={() => (playingHere ? player.toggle() : player.playList(list))}
          style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }} />
      ) : null}
    </View>
  );
}
