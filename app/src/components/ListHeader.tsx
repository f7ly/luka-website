// Top of a list page: cover, title, count, and the big play / shuffle buttons.
import { PlayIcon } from './Moving';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Alert, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCatalog, type Track } from '../lib/catalog';
import { smartMix } from '../lib/extras';
import { downloadProblem, downloadSongs, downloadsSupported, downloadsVersion, isDownloaded, removeDownloads, subscribeDownloads } from '../lib/songCache';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { Cover, GlassIcon, Icon, Press, T, useRow } from './ui';
import { ground } from '../lib/themes';

export function ListHeader({ title, subtitle, cover, list, art, actions }: { title: string; subtitle?: string; cover?: string; list: Track[]; art?: ReactNode; actions?: ReactNode }) {
  const { colors, t, rtl } = useSettings();
  const player = usePlayer();
  const catalog = useCatalog();
  useSyncExternalStore(subscribeDownloads, downloadsVersion, downloadsVersion);
  const [saving, setSaving] = useState<string>('');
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
  const insets = useSafeAreaInsets();
  const row = useRow();
  const playingHere = player.current && list.some((item) => item.id === player.current?.id);
  return (
    <LinearGradient colors={[ground(colors, '#2a2c31', '#dcdde1'), colors.bg]} style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10 }}>
      <View style={{ alignSelf: rtl ? 'flex-end' : 'flex-start' }}><GlassIcon icon="chevron-back" flip onPress={() => router.back()} /></View>
      <View style={{ alignItems: 'center', marginVertical: 18 }}>
        {art ?? <Cover uri={cover} size={220} radius={8} />}
      </View>
      <T weight="bold" size={26} numberOfLines={2}>{title}</T>
      {subtitle ? <T muted size={14} style={{ marginTop: 4 }}>{subtitle}</T> : null}
      <View style={[row, { justifyContent: 'space-between', marginTop: 12 }]}>
        <View style={[row, { gap: 20 }]}>
          {actions}
          {list.length > 1 && (
            <Press onPress={() => player.playList(list, undefined, { shuffle: true })} hitSlop={10}><Icon name="shuffle" size={26} color={player.shuffle ? colors.text : colors.muted} /></Press>
          )}
          {/* Download: the whole list plays with no network. */}
          {downloadsSupported && list.length > 0 && (
            <Press onPress={toggleDownload} hitSlop={10} accessibilityLabel={t('download')} style={[row, { gap: 4, alignItems: 'center' }]}>
              <Icon name={allSaved ? 'arrow-down-circle' : 'arrow-down-circle-outline'} size={26} color={allSaved ? colors.text : colors.muted} />
              {saving ? <T muted size={11}>{saving}</T> : null}
            </Press>
          )}
          {/* Smart shuffle: the list mixed with a song you might like after every third. */}
          {list.length > 1 && (
            <Press onPress={() => player.playList(smartMix(list, catalog.tracks), undefined, { shuffle: false })} hitSlop={10} accessibilityLabel={t('smartShuffle')}><Icon name="sparkles-outline" size={24} color={colors.muted} /></Press>
          )}
        </View>
        {list.length > 0 && (
          <Press onPress={() => (playingHere ? player.toggle() : player.playList(list))} scaleTo={0.9}
            style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <PlayIcon playing={Boolean(playingHere && player.playing)} size={26} color={colors.accentText} />
          </Press>
        )}
      </View>
    </LinearGradient>
  );
}
