// "Playlists on your profile", like Spotify: tick playlists to take them off the profile, add hidden ones back.
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Page } from '../components/Page';
import { PlaylistArt } from '../components/PlaylistArt';
import { Glass, Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';

export default function ProfilePlaylists() {
  const { t, colors } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const [picked, setPicked] = useState<number[]>([]);
  const me = account.listener;
  const own = account.playlists.filter((x) => x.mine !== false);
  const shown = own.filter((x) => x.on_profile !== 0);
  const hidden = own.filter((x) => x.on_profile === 0);
  const allPicked = shown.length > 0 && picked.length === shown.length;
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const remove = async () => { const ids = picked; setPicked([]); await account.showOnProfile(ids, false); };

  const line = (name: string) => (
    <View style={[row, { gap: 5 }]}>
      <Icon name="globe-outline" size={14} color={colors.muted} />
      <T muted size={13} numberOfLines={1} style={{ flexShrink: 1 }}>{t('publicBy', { name })}</T>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <Page inTabs={false} top={false}>
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16 }}>
          <Press onPress={() => router.back()} hitSlop={10} style={{ alignSelf: 'flex-start' }}>
            <Glass radius={22} interactive style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="chevron-back" size={24} flip /></Glass>
          </Press>
          <T weight="bold" size={26} style={{ marginTop: 22 }}>{t('playlistsOnProfile')}</T>
          <T muted size={14} style={{ marginTop: 6, lineHeight: 20 }}>{t('playlistsOnProfileHint')}</T>
          {shown.length ? (
            <Press onPress={() => setPicked(allPicked ? [] : shown.map((x) => x.id))} scaleTo={0.96}
              style={[row, { alignSelf: 'flex-start', gap: 8, marginTop: 18, paddingHorizontal: 14, height: 38, borderRadius: 19, backgroundColor: colors.raised }]}>
              <Icon name={allPicked ? 'checkmark-circle' : 'checkmark-circle-outline'} size={20} />
              <T weight="bold" size={14}>{t('selectAll')}</T>
            </Press>
          ) : null}
        </View>

        <View style={{ marginTop: 12 }}>
          {shown.map((list) => {
            const on = picked.includes(list.id);
            return (
              <Press key={list.id} onPress={() => toggle(list.id)} scaleTo={0.98} style={[row, { gap: 12, paddingHorizontal: 16, paddingVertical: 8 }]}>
                <Icon name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? colors.text : colors.muted} />
                <PlaylistArt items={list.items} size={52} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T weight="medium" size={15} numberOfLines={1}>{list.name}</T>
                  {line(me?.name ?? '')}
                </View>
              </Press>
            );
          })}
          {!shown.length ? <T muted style={{ paddingHorizontal: 16, paddingVertical: 10 }}>{t('noProfilePlaylists')}</T> : null}
        </View>

        {hidden.length ? (
          <View style={{ margin: 16, marginTop: 22, padding: 16, borderRadius: 18, backgroundColor: colors.raised, gap: 12 }}>
            <View style={[row, { justifyContent: 'space-between', gap: 10 }]}>
              <View style={{ flex: 1 }}>
                <T weight="bold" size={19}>{t('addPlaylists')}</T>
                <T muted size={13}>{t('addPlaylistsHint')}</T>
              </View>
              <Press onPress={() => account.showOnProfile(hidden.map((x) => x.id), true)} scaleTo={0.95}
                style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, borderWidth: 1, borderColor: colors.muted, justifyContent: 'center' }}>
                <T weight="bold" size={13}>{t('addAll')}</T>
              </Press>
            </View>
            {hidden.map((list) => (
              <View key={list.id} style={[row, { gap: 12 }]}>
                <PlaylistArt items={list.items} size={52} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T weight="medium" size={15} numberOfLines={1}>{list.name}</T>
                  {line(me?.name ?? '')}
                </View>
                <Press onPress={() => account.showOnProfile([list.id], true)} scaleTo={0.94}
                  style={{ paddingHorizontal: 16, height: 34, borderRadius: 17, backgroundColor: colors.accent, justifyContent: 'center' }}>
                  <T weight="bold" size={13} style={{ color: colors.accentText }}>{t('addOne')}</T>
                </Press>
              </View>
            ))}
          </View>
        ) : null}
      </Page>

      {picked.length ? (
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 12 }}>
          <Press onPress={remove} scaleTo={0.97} style={{ height: 50, borderRadius: 25, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <T weight="bold" size={15} style={{ color: colors.accentText }}>{t('removeFromProfile', { n: picked.length })}</T>
          </Press>
        </View>
      ) : null}
    </View>
  );
}
