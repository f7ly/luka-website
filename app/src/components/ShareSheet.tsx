// Sharing a frequency, like Spotify: a sheet with a card of the song (cover, name, artist) on its
// cover's colour, and a row of apps to send it to. The link opens lukahere.com/f/<id>, which shows the
// song, plays it, and has a button into the app.
import { Logo } from './Logo';
import { SendRow } from './SendRow';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from '../lib/haptics';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { shareToInstagramStories } from '../../modules/luka-device';
import { shareToSnapchat } from '../../modules/luka-snap';
import { API_BASE } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { clock, livePosition, usePlayer } from '../lib/player';
import { router } from 'expo-router';
import { useSettings } from '../lib/settings';
import type { IconName } from './icons';
import { Cover, Glass, Icon, liquid, Press, T } from './ui';
import { ground } from '../lib/themes';

// Pictures of the song card (its own type files don't build with this project's checks).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { captureRef } = require('react-native-view-shot') as { captureRef: (ref: any, options: any) => Promise<string> };

// One sheet in the app's root, and one inside the full-screen player (a sheet from the root can't
// show on top of the player on iPhone). The newest one mounted is used.
const sheets: ((track: Track) => void)[] = [];
/** Opens the share sheet for a frequency (falls back to the phone's own share box before it is ready). */
export function shareTrack(track: Track) {
  const openSheet = sheets[sheets.length - 1];
  if (openSheet) openSheet(track);
  else Share.share({ message: `${track.title}\n${API_BASE}/f/${track.id}` });
}

const IG_APP_ID: string = (Constants.expoConfig?.extra as any)?.instagramAppId || '';

export const shareLink = (track: Track) => `${API_BASE}/f/${track.id}`;
export const artistLink = (artist: { id: number }) => `${API_BASE}/a/${artist.id}`;
/** An artist's page goes out through the iPhone's own share sheet. */
export function shareArtist(artist: { id: number; name: string }) {
  const link = artistLink(artist);
  Share.share(Platform.OS === 'ios' ? { message: artist.name, url: link } : { message: `${artist.name}\n${link}` }).catch(() => {});
}

/** Arabic text reads from the right. */
const ar = (text: string) => /[\u0600-\u06ff]/.test(text || '');

/** Mixes a #rrggbb colour with black (amount 0..1). */
export function shade(hex: string, amount: number, toward = '#000000') {
  const a = hex.replace('#', ''); const b = toward.replace('#', '');
  const mix = (i: number) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - amount) + parseInt(b.slice(i, i + 2), 16) * amount).toString(16).padStart(2, '0');
  return '#' + mix(0) + mix(2) + mix(4);
}

export function ShareSheetHost() {
  const { t, colors } = useSettings();
  const catalog = useCatalog();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [track, setTrack] = useState<Track | null>(null);
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const cardRef = useRef<any>(null);
  // Sharing the song that is playing can start the link at this moment of it (?t=seconds).
  const player = usePlayer();
  const live = useRef({ id: 0 });
  live.current = { id: player.current?.id ?? 0 };
  const [at, setAt] = useState(0);
  const [fromAt, setFromAt] = useState(false);
  const stickerRef = useRef<any>(null);
  const p = useSharedValue(0);

  useEffect(() => {
    const openSheet = (next: Track) => { if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; } setTrack(next); setCopied(false); setAt(live.current.id === next.id && livePosition() >= 5 ? Math.floor(livePosition()) : 0); setFromAt(false); setShown(true); p.value = 0; p.value = withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }); };
    sheets.push(openSheet);
    return () => { const at = sheets.indexOf(openSheet); if (at >= 0) sheets.splice(at, 1); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Something to do once the sheet is fully gone (the iPhone's share box or another app).
  // Opening them while the sheet is still closing left an invisible layer on top: the app
  // looked frozen when coming back from sharing.
  // The sheet is a layer of the app itself, not a separate iPhone window: nothing can stay stuck on
  // top after going to another app and coming back. It closes on a plain timer (animations pause
  // in the background), then the next step (another app, the share box) starts.
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const close = (next?: () => void) => {
    p.value = withTiming(0, { duration: 240, easing: Easing.in(Easing.cubic) });
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null;
      setShown(false);
      if (next) setTimeout(next, 30);
    }, 250);
  };
  const closeThen = (next: () => void) => close(next);

  const dim = useAnimatedStyle(() => ({ opacity: p.value }));
  const up = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - p.value) * 520 }] }));

  if (!track || !shown) return null;
  const who = catalog.artistOf(track);
  const link = shareLink(track) + (fromAt && at ? `?t=${at}` : '');
  const text = `${track.title} — ${who.name}`;
  const enc = encodeURIComponent;
  const tint = track.color || '#3a3b40';
  const card = Math.min(width * 0.62, 280);

  const open = async (url: string, fallback?: string) => {
    try { await Linking.openURL(url); } catch { if (fallback) Linking.openURL(fallback).catch(() => {}); }
  };
  // The song card as a picture, for Instagram / Snapchat stories (chosen from the iPhone's share sheet).
  const shareCard = async () => {
    // The picture is taken while the card is on screen, then the sheet closes, then the share box opens.
    let file = '';
    try { file = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' }); } catch { /* share the link only */ }
    closeThen(() => { Share.share(file ? { url: file, message: text + '\n' + link } : { message: text, url: link }).catch(() => {}); });
  };
  // Instagram Stories straight away, like Spotify: the card as a sticker on the cover's colours.
  const toInstagram = async () => {
    // In Instagram's own music: its page there, added to the story with its sound.
    if (track.instagram) { closeThen(() => { open(`https://www.instagram.com/reels/audio/${track.instagram}/`); }); return; }
    let file = '';
    try { file = await captureRef(stickerRef, { format: 'png', quality: 1, result: 'tmpfile' }); } catch { /* no picture */ }
    closeThen(async () => {
      const ok = file && IG_APP_ID ? await shareToInstagramStories(file, shade(tint, 0.1), shade(tint, 0.6), IG_APP_ID) : false;
      // Instagram not installed, or this build can't: the iPhone's share box with the picture.
      if (!ok) Share.share(file ? { url: file, message: text + '\n' + link } : { message: text, url: link }).catch(() => {});
    });
  };
  // Snapchat's camera with the card as a sticker and the song's link attached.
  const toSnapchat = async () => {
    let file = '';
    try { file = await captureRef(stickerRef, { format: 'png', quality: 1, result: 'tmpfile' }); } catch { /* no picture */ }
    closeThen(async () => {
      const ok = file ? await shareToSnapchat(file, link) : false;
      // Snap's own kit didn't open it: Snapchat's share link opens the camera with the song's link.
      if (!ok) Linking.openURL('https://www.snapchat.com/share?link=' + enc(link)).catch(() => Share.share({ message: text, url: link }).catch(() => {}));
    });
  };
  const copy = async () => {
    await Clipboard.setStringAsync(link).catch(() => {});
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setCopied(true);
  };
  const targets: { key: string; label: string; icon: IconName; bg: string; fg?: string; onPress: () => void; keepOpen?: boolean }[] = [
    { key: 'copy', label: copied ? t('copied') : t('copyLink'), icon: copied ? 'checkmark' : 'link', bg: '#3a3b40', onPress: copy, keepOpen: true },
    { key: 'instagram', label: t('instagramStories'), icon: 'logo-instagram', bg: '#d62976', onPress: toInstagram, keepOpen: true },
    { key: 'snapchat', label: 'Snapchat', icon: 'logo-snapchat', bg: '#fffc00', fg: '#000000', onPress: toSnapchat, keepOpen: true },
    { key: 'stories', label: t('asPicture'), icon: 'image-outline', bg: '#5b5c63', onPress: shareCard, keepOpen: true },
    { key: 'gift', label: t('gift'), icon: 'gift-outline', bg: '#3a3b40', onPress: () => closeThen(() => router.push({ pathname: '/gift', params: { id: String(track.id) } })), keepOpen: true },
    { key: 'whatsapp', label: 'WhatsApp', icon: 'logo-whatsapp', bg: '#25d366', onPress: () => open('whatsapp://send?text=' + enc(text + '\n' + link), 'https://wa.me/?text=' + enc(text + '\n' + link)) },
    { key: 'messages', label: t('messagesApp'), icon: 'chatbubble', bg: '#34c759', onPress: () => open((Platform.OS === 'ios' ? 'sms:&body=' : 'sms:?body=') + enc(text + '\n' + link)) },
    { key: 'threads', label: 'Threads', icon: 'logo-threads', bg: '#000000', onPress: () => open('barcelona://create?text=' + enc(text + '\n' + link), 'https://www.threads.net/intent/post?text=' + enc(text + '\n' + link)) },
    { key: 'x', label: 'X', icon: 'logo-x', bg: '#000000', onPress: () => open('https://x.com/intent/post?text=' + enc(text) + '&url=' + enc(link)) },
    { key: 'telegram', label: 'Telegram', icon: 'paper-plane', bg: '#2aabee', onPress: () => open('https://t.me/share/url?url=' + enc(link) + '&text=' + enc(text)) },
    { key: 'more', label: t('moreShare'), icon: 'ellipsis-horizontal', bg: '#3a3b40', onPress: () => closeThen(() => { Share.share(Platform.OS === 'ios' ? { message: text, url: link } : { message: text + '\n' + link }).catch(() => {}); }), keepOpen: true },
  ];

  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, elevation: 1000 }}>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)' }, dim]}>
        <Pressable style={{ flex: 1 }} onPress={() => close()} />
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: 'hidden', backgroundColor: liquid ? 'transparent' : ground(colors, '#242528', '#f1f1f3', 'surface'), paddingBottom: insets.bottom + 14 }, up]}>
        {/* Apple's Liquid Glass behind the sheet on iOS 26. */}
        {liquid ? <Glass radius={26} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} /> : null}
        <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.faint, marginTop: 10 }} />

        {/* The song card on its cover's colour. */}
        <View ref={cardRef} collapsable={false} style={{ alignSelf: 'center', marginTop: 18, padding: 22, borderRadius: 20, backgroundColor: shade(tint, 0.15, '#ffffff') }}>
          {/* Like Spotify's card: the cover in its own shape (square, or 16:9 for YouTube pictures),
              the title, the artist, and the app's round logo with its name. */}
          <View ref={stickerRef} collapsable={false} style={{ width: card, borderRadius: 14, padding: 14, backgroundColor: shade(tint, 0.62) }}>
            <Cover uri={track.cover} ratio={track.coverRatio} size={card - 28} maxHeight={card - 28} natural radius={8} style={{ alignSelf: 'center' }} />
            <T weight="bold" size={18} numberOfLines={2} style={{ color: '#fff', marginTop: 14, textAlign: ar(track.title) ? 'right' : 'left' }}>{track.title}</T>
            <T size={14} numberOfLines={1} style={{ color: 'rgba(255,255,255,0.72)', marginTop: 3, textAlign: ar(track.title) ? 'right' : 'left' }}>{who.name}</T>
            <View style={{ flexDirection: ar(track.title) ? 'row-reverse' : 'row', alignItems: 'center', gap: 7, marginTop: 16 }}>
              <Logo size={22} color="#ffffff" />
              <T weight="bold" size={13} style={{ color: '#fff' }}>LuKaWaves</T>
            </View>
          </View>
        </View>

        {at ? (
          <Press onPress={() => { setFromAt((on) => !on); setCopied(false); }} scaleTo={0.96} style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 18, borderWidth: 1, borderColor: fromAt ? colors.text : colors.faint }}>
            <Icon name={fromAt ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={fromAt ? colors.text : colors.muted} />
            <T weight="medium" size={14}>{t('shareFrom', { time: clock(at) })}</T>
          </Press>
        ) : null}
        <View style={{ height: 18 }} />
        <SendRow key={track.id} what={{ track_id: track.id }} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 16, gap: 16 }}>
          {targets.map((x) => (
            <Press key={x.key} haptic onPress={() => (x.keepOpen ? x.onPress() : closeThen(x.onPress))} scaleTo={0.9} style={{ alignItems: 'center', gap: 8, width: 66 }}>
              <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: x.bg, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={x.icon} size={28} color={x.fg || "#fff"} />
              </View>
              <T size={12} numberOfLines={1}>{x.label}</T>
            </Press>
          ))}
        </ScrollView>
      </Animated.View>
    </View>
  );
}
