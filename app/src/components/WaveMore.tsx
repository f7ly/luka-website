// The "…" sheet on a wave (also on a long press), like TikTok's: share options on top (copy link,
// send in a message, share), then actions: save, not interested, report; on your own wave edit the
// caption, turn comments on or off, hide it from others, or delete it.
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Share, Switch, TextInput, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { API_BASE, api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { patchWave, reportShare, stashWave, toggle, type Wave } from '../lib/waves';
import { VisibilityChoices } from './WaveSheets';
import { Icon, Press, T } from './ui';

export function WaveMore({ wave, onClose, onRemoved }: { wave: Wave | null; onClose: () => void; onRemoved?: (id: number) => void }) {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const [shown, setShown] = useState(false);
  const [editing, setEditing] = useState(false);
  const [caption, setCaption] = useState('');
  const [reporting, setReporting] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [pv, setPv] = useState<{ visibility: 'everyone' | 'followers' | 'friends' | 'me'; allowComments: boolean; allowDownload: boolean }>({ visibility: 'everyone', allowComments: true, allowDownload: true });
  const y = useSharedValue(400);
  useEffect(() => {
    if (wave) { setShown(true); setEditing(false); setReporting(false); setPrivacy(false); setCaption(wave.caption); y.value = 400; y.value = withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) }); }
  }, [wave?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const finish = () => { setShown(false); onClose(); };
  const close = () => { y.value = withTiming(400, { duration: 200 }, (d) => { if (d) runOnJS(finish)(); }); };
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  if (!wave) return null;
  const link = `${API_BASE}/wave?id=${wave.id}`;
  const need = (fn: () => void) => () => { if (!account.token) { close(); router.push('/account'); return; } fn(); };
  const dir = rtl ? 'row-reverse' as const : 'row' as const;

  const shareRow: [any, string, () => void, string?][] = [
    ['link-outline', t('copyLink'), () => { Clipboard.setStringAsync(link).catch(() => {}); close(); Alert.alert(t('copied')); }],
    ['paper-plane-outline', t('sendMessage'), need(() => { close(); router.push('/new-message'); Clipboard.setStringAsync(link).catch(() => {}); })],
    ['share-outline', t('moreOptions'), () => { close(); Share.share({ message: (wave.caption ? wave.caption + '\n' : '') + link, url: link }).then((r) => { if ((r as any)?.action !== 'dismissedAction') { patchWave(wave.id, { shares: wave.shares + 1 }); reportShare(wave.id, account.token); } }).catch(() => {}); }],
  ];
  const actions: [any, string, () => void, string?][] = wave.mine ? [
    ['pencil', t('editPost'), () => { stashWave(wave); close(); router.push({ pathname: '/wave-edit', params: { id: String(wave.id) } }); }],
    ['lock-closed', t('privacySettings'), () => { setPv({ visibility: wave.visibility || 'everyone', allowComments: wave.allowComments, allowDownload: wave.allowDownload !== false }); setPrivacy(true); }],
    ['trash-outline', t('deleteWave'), () => {
      Alert.alert(t('deleteWave'), t('deleteWaveConfirm'), [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'destructive', onPress: () => {
        api(`/api/app/w/waves/${wave.id}`, { method: 'DELETE', token: account.token }).catch(() => {}); close(); onRemoved?.(wave.id);
      } }]);
    }, '#fe2c55'],
  ] : [
    ['repeat-outline', (wave as any).reposted ? t('removeRepost') : t('repostWave'), need(() => { const on = !(wave as any).reposted; patchWave(wave.id, { reposted: on } as any); toggle(wave.id, 'repost' as any, on, account.token); close(); })],
    [wave.saved ? 'bookmark' : 'bookmark-outline', wave.saved ? t('removeFromSaved') : t('saveWave'), need(() => { const on = !wave.saved; patchWave(wave.id, { saved: on, saves: Math.max(0, wave.saves + (on ? 1 : -1)) }); toggle(wave.id, 'save', on, account.token); close(); })],
    ['heart-dislike-outline', t('notInterested'), need(() => { toggle(wave.id, 'not-interested', true, account.token); close(); onRemoved?.(wave.id); })],
    ['flag-outline', t('reportWave'), need(() => setReporting(true)), '#fe2c55'],
  ];
  const set = (body: any) => { api(`/api/app/w/waves/${wave.id}`, { method: 'PATCH', body, token: account.token }).catch(() => {}); };
  const report = (reason: string) => {
    api(`/api/app/w/waves/${wave.id}/report`, { method: 'POST', body: { reason }, token: account.token }).catch(() => {});
    close(); onRemoved?.(wave.id); setTimeout(() => Alert.alert(t('reportSent')), 300);
  };
  const tile = ([icon, label, go, color]: [any, string, () => void, string?]) => (
    <Press key={label} onPress={go} scaleTo={0.92} style={{ width: 78, alignItems: 'center', gap: 6 }}>
      <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={23} color={color || colors.text} />
      </View>
      <T size={11} numberOfLines={2} style={{ textAlign: 'center', color: color || colors.text }}>{label}</T>
    </Press>
  );
  return (
    <Modal visible={shown} transparent animationType="none" onRequestClose={close}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={close} />
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 14, paddingBottom: insets.bottom + 10 }, style]}>
        {editing ? (
          <View style={{ paddingHorizontal: 16, gap: 12 }}>
            <T weight="bold" size={15} style={{ textAlign: 'center' }}>{t('editCaption')}</T>
            <TextInput value={caption} onChangeText={setCaption} multiline maxLength={300} autoFocus
              style={{ minHeight: 90, padding: 12, borderRadius: 10, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 15, textAlignVertical: 'top', writingDirection: 'auto', outlineStyle: 'none' } as any} />
            <Press onPress={() => { patchWave(wave.id, { caption: caption.trim() }); api(`/api/app/w/waves/${wave.id}`, { method: 'PATCH', body: { caption: caption.trim() }, token: account.token }).catch(() => {}); close(); }}
              style={{ height: 46, borderRadius: 8, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}>
              <T weight="bold" style={{ color: '#fff' }}>{t('save')}</T>
            </Press>
          </View>
        ) : privacy ? (
          <View style={{ paddingHorizontal: 16, gap: 12 }}>
            <View style={{ flexDirection: dir, alignItems: 'center' }}>
              <View style={{ width: 28 }} />
              <T weight="bold" size={16} style={{ flex: 1, textAlign: 'center' }}>{t('privacySettings')}</T>
              <Press onPress={close} hitSlop={10} style={{ width: 28, alignItems: 'flex-end' }}><Icon name="close" size={24} /></Press>
            </View>
            <View style={{ borderRadius: 12, backgroundColor: colors.raised, paddingHorizontal: 16, paddingVertical: 6 }}>
              <T weight="bold" size={15} style={{ paddingTop: 10 }}>{t('whoCanWatchThis')}</T>
              <VisibilityChoices value={pv.visibility} onPick={(v) => { setPv({ ...pv, visibility: v }); patchWave(wave.id, { visibility: v }); set({ visibility: v }); }} />
            </View>
            <View style={{ borderRadius: 12, backgroundColor: colors.raised, paddingHorizontal: 16 }}>
              {([[t('allowComments'), '', pv.allowComments, (v: boolean) => { setPv((x) => ({ ...x, allowComments: v })); patchWave(wave.id, { allowComments: v }); set({ allowComments: v }); }],
                [t('waveDownloads'), t('waveDownloadsHint'), pv.allowDownload, (v: boolean) => { setPv((x) => ({ ...x, allowDownload: v })); patchWave(wave.id, { allowDownload: v }); set({ allowDownload: v }); }]] as const).map(([label, hint, on, change]) => (
                <View key={label} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 14 }}>
                  <View style={{ flex: 1, gap: 2 }}><T weight="medium" size={15}>{label}</T>{hint ? <T muted size={12}>{hint}</T> : null}</View>
                  <Switch value={on} onValueChange={change} />
                </View>
              ))}
            </View>
          </View>
        ) : reporting ? (
          <View style={{ paddingHorizontal: 16 }}>
            <T weight="bold" size={15} style={{ textAlign: 'center', marginBottom: 8 }}>{t('reportWhat')}</T>
            {[['spam', t('reportSpam')], ['abuse', t('reportAbuse')], ['nudity', t('reportNudity')], ['violence', t('reportViolence')], ['rights', t('reportRights')], ['other', t('reportOther')]].map(([k, label]) => (
              <Press key={k} onPress={() => report(k)} style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: 0.5, borderBottomColor: colors.line }}>
                <T size={15}>{label}</T><Icon name="chevron-forward" flip size={16} color={colors.muted} />
              </Press>
            ))}
          </View>
        ) : (
          <>
            <T weight="bold" size={13} style={{ textAlign: 'center', marginBottom: 12 }}>{t('shareTo')}</T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 10, flexDirection: dir }}>{shareRow.map(tile)}</ScrollView>
            <View style={{ height: 0.5, backgroundColor: colors.line, marginVertical: 14, marginHorizontal: 16 }} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 10, flexDirection: dir }}>{actions.map(tile)}</ScrollView>
            <Press onPress={close} style={{ marginTop: 14, marginHorizontal: 16, height: 46, borderRadius: 8, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
              <T weight="bold">{t('cancel')}</T>
            </Press>
          </>
        )}
      </Animated.View>
    </Modal>
  );
}
