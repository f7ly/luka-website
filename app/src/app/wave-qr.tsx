// A profile's QR code, like TikTok's: a card with the face, the name and the code; point any phone's camera
// at it and the profile opens. Save it to Photos, copy the link, or share it.
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef } from 'react';
import { Platform, Share, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, GlassIcon, Icon, Press, T, VerifiedBadge } from '../components/ui';
import { toast, ToastHost } from '../components/WaveSheets';
import { LINK_BASE } from '../lib/api';
import { qr } from '../lib/qr';
import { useSettings } from '../lib/settings';

export default function WaveQr() {
  const p = useLocalSearchParams<{ kind?: string; id: string; name?: string; username?: string; avatar?: string; verified?: string; owner?: string }>();
  const { t, rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const link = `${LINK_BASE}/${p.kind === 'artist' ? 'a' : 'u'}/${Number(p.id)}`;
  const code = useMemo(() => { try { return qr(link); } catch { return []; } }, [link]);
  const card = useRef<any>(null);
  const side = Math.min(width - 72, 320);
  const px = Math.floor((side - 72) / Math.max(1, code.length)); // whole pixels, so no thin lines between squares
  const save = async () => {
    try {
      const { captureRef } = require('react-native-view-shot');
      const ML = require('expo-media-library/legacy');
      const ok = await ML.requestPermissionsAsync(true);
      if (!ok?.granted) return;
      await ML.saveToLibraryAsync(await captureRef(card, { format: 'png', quality: 1 }));
      toast(t('savedToPhotos'));
    } catch { toast(t('somethingWrong')); }
  };
  const button = (icon: any, label: string, onPress: () => void) => (
    <Press onPress={onPress} scaleTo={0.94} style={{ alignItems: 'center', gap: 8, width: 84 }}>
      <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={23} color="#fff" /></View>
      <T weight="medium" size={12} numberOfLines={1} style={{ color: '#fff' }}>{label}</T>
    </Press>
  );
  return (
    <View style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top + 6 }}>
      <View style={{ paddingHorizontal: 12, flexDirection: rtl ? 'row-reverse' : 'row' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} label={t('back')} />
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 34 }}>
        <View ref={card} collapsable={false} style={{ padding: 12, backgroundColor: '#000' }}>
          <View style={{ width: side, marginTop: 40, borderRadius: 28, backgroundColor: '#fff', alignItems: 'center', paddingTop: 52, paddingBottom: 28, gap: 4 }}>
            <View style={{ position: 'absolute', top: -40, borderRadius: 44, borderWidth: 4, borderColor: '#fff', backgroundColor: '#fff' }}><Avatar name={p.name || ''} uri={p.avatar || undefined} size={80} /></View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 20 }}>
              <T weight="bold" size={20} numberOfLines={1} style={{ color: '#000', flexShrink: 1 }}>{p.name}</T>
              {p.verified ? <VerifiedBadge {...(p.kind === 'artist' ? { page: p } : { of: p })} tone={p.verified} size={16} owner={p.owner === '1'} /> : null}
            </View>
            {p.username ? <T size={14} style={{ color: '#76767a' }}>@{p.username}</T> : null}
            <View accessibilityLabel={link} style={{ marginTop: 18 }}>
              {code.map((row, r) => (
                <View key={r} style={{ flexDirection: 'row', height: px }}>
                  {row.map((on, c) => <View key={c} style={{ width: px, height: px, backgroundColor: on ? '#000' : '#fff' }} />)}
                </View>
              ))}
            </View>
          </View>
        </View>
        <T size={14} style={{ color: 'rgba(255,255,255,0.65)', textAlign: 'center', paddingHorizontal: 40 }}>{t('qrHint')}</T>
        <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 14 }}>
          {Platform.OS !== 'web' ? button('download-outline', t('saveImage'), save) : null}
          {button('link', t('copyLink'), () => { Clipboard.setStringAsync(link).catch(() => {}); toast(t('copied')); })}
          {button('share-outline', t('share'), () => { Share.share({ message: (p.name || '') + '\n' + link, url: link }).catch(() => {}); })}
        </View>
      </View>
      <ToastHost />
    </View>
  );
}
