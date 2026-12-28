// Spotify's side menu from the avatar on Home: your account card, other accounts, then shortcuts.
import { ClockOver } from '../lib/clock';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { myPicture } from '../lib/myProfile';
import { addAccount, readyOthers } from '../lib/accountsReady';
import { api } from '../lib/api';
import { startUpload } from '../lib/upload';
import { askName } from './TrackMenu';
import { preloadProfileCounts } from '../lib/profileCounts';
import { useSettings, Wearing } from '../lib/settings';
import { ofMusic, opposite } from '../lib/themes';
import { FaceName } from './FaceTop';
import { Avatar, Icon, Press, T, tight, useRow, VerifiedBadge } from './ui';
import { Wave } from './Wave';

export function SideMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, colors: own, rtl, lang } = useSettings(); const colors = ofMusic(own);
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const row = useRow();
  const me = account.listener;
  const { width } = useWindowDimensions();
  const panelWidth = width * 0.86;
  // Driven by hand (entering animations do not run inside a Modal): a slow, soft slide and fade.
  const [shown, setShown] = useState(false);
  const p = useSharedValue(0);
  useEffect(() => {
    if (open && me) { preloadProfileCounts(me.id); readyOthers(account.saved, me.id, 45000); }
    if (open) { setShown(true); p.value = withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) }); }
    else p.value = withTiming(0, { duration: 380, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(setShown)(false); });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - p.value) * panelWidth * (rtl ? 1 : -1) }] }));
  const dim = useAnimatedStyle(() => ({ opacity: p.value }));
  if (!me) return null;
  const go = (fn: () => void) => { onClose(); setTimeout(fn, 260); };
  const others = account.saved.filter((x) => x.listener.id !== me.id);
  // The page's own two sides: the account above the waves, in the opposite colours, the places to go under them.
  const over = opposite(colors); const now = account.asArtist && me.artist ? me.artist : null;
  const name = now ? now.name : me.name; const picture = now ? now.avatar || undefined : myPicture(me);

  const item = (icon: any, label: string, onPress: () => void) => (
    <Press onPress={() => go(onPress)} scaleTo={0.98} style={[row, { gap: 18, paddingHorizontal: 24, minHeight: 57, alignItems: 'center' }]}>
      <Icon name={icon} size={26} />
      <T weight="semi" size={19} style={{ flex: 1, letterSpacing: tight(label, -0.57) }}>{label}</T>
    </Press>
  );

  return (
    <Modal visible={shown} transparent animationType="none" onRequestClose={onClose}><ClockOver dark={over.dark} />
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' }, dim]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
      </Animated.View>
      <View pointerEvents="box-none" style={{ flex: 1, flexDirection: rtl ? 'row-reverse' : 'row' }}>
        <Animated.View style={[{ width: panelWidth, backgroundColor: colors.bg, overflow: 'hidden' }, rtl ? { borderTopLeftRadius: 36, borderBottomLeftRadius: 36 } : { borderTopRightRadius: 36, borderBottomRightRadius: 36 }, slide]}>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 8 }}>
          <Wearing colors={over}>
          <View style={{ backgroundColor: over.bg, paddingTop: insets.top + 13, paddingBottom: 15 }}>
            {/* Who is using the app now: the listener, or the artist page linked to this account. */}
            <Press onPress={() => go(() => router.push('/profile'))} scaleTo={0.98} style={[row, { gap: 15, paddingHorizontal: 24, alignItems: 'center' }]}>
              <Avatar name={name} uri={picture} size={62} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <FaceName room={panelWidth - 125} most={30} badge={now ? (now.verified ? <VerifiedBadge page={now} tone={now.verified} size={20} owner={now.owner} /> : null) : me.verified ? <VerifiedBadge of={me} tone={me.verified} size={20} /> : null}>{name}</FaceName>
                <T muted size={15}>{t('viewProfile')}</T>
              </View>
            </Press>
            {/* The other accounts as small round pictures, then "Add account", like Spotify. */}
            <View style={[row, { columnGap: Math.min(9, Math.floor((panelWidth - 34 - 66 * 4) / 3)), rowGap: 12, paddingHorizontal: 17, marginTop: 24, flexWrap: 'wrap', alignItems: 'flex-start' }]}>
              {others.map((x) => {
                const name = x.listener.artist?.name || x.listener.name;
                return (
                  <Press key={x.listener.id} onPress={() => go(async () => {
                    // Signed out on this phone (or the session ended): log in to it instead of doing nothing.
                    // The page underneath stays: the music, now that account's.
                    if (!(await account.switchTo(x.token, Boolean(x.listener.artist)))) router.push('/account');
                  })} scaleTo={0.92} accessibilityLabel={name} style={{ alignItems: 'center', gap: 6, width: 66 }}>
                    {/* An artist account shows as the artist. */}
                    <Avatar name={name} uri={x.listener.artist ? x.listener.artist.avatar || undefined : x.listener.avatar} size={48} />
                    <T size={11.5} numberOfLines={1} muted>{(name || '').split(' ')[0]}</T>
                  </Press>
                );
              })}
              <Press onPress={() => go(() => addAccount(account.saved, lang, () => router.push('/welcome')))} scaleTo={0.92} accessibilityLabel={t('addAccount')} style={{ alignItems: 'center', gap: 6, width: 66 }}>
                <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: over.raised, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="add" size={22} />
                </View>
                <T size={11.5} numberOfLines={1} muted>{t('add')}</T>
              </Press>
            </View>
          </View>
          <Wave color={over.bg} crest={132} />
          </Wearing>
          <View style={{ marginTop: 14 }}>
            {item('w-t-recent', t('recentsMenu'), () => router.push({ pathname: '/collection', params: { kind: 'recent' } }))}
            {item('w-t-heart', t('likedMenu'), () => router.push({ pathname: '/playlist/[id]', params: { id: 'liked' } }))}
            {account.listener && !account.listener.artist ? item('w-t-upload', t('uploadSong'), () => startUpload(account as any, t)) : null}
            {account.listener ? item('w-t-gift', t('gifts'), () => router.push('/gifts')) : null}
            {item('w-t-bars', t('yourListening'), () => router.push('/listening' as any))}
            {account.listener ? item('w-t-spark', t('wrapped'), () => router.push('/wrapped')) : null}
            {account.listener && !account.listener.artist ? item('w-t-people', t('joinTeam'), () => askName(t('teamCode'), '', async (code) => {
              try { const r = await api<{ artist: { name: string } }>('/api/app/x/team/join', { method: 'POST', body: { code }, token: account.token }); await account.reload(); Alert.alert(t('joined'), r.artist.name); }
              catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
            }, t)) : null}
            {item('w-t-gear', t('settingsPrivacy'), () => router.push('/settings'))}
          </View>
          </ScrollView>
          <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: over.bg }} />
        </Animated.View>
      </View>
    </Modal>
  );
}
