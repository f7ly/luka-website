// Edit your Waves profile: the background on top (tap it to change it), your picture with a small camera on its edge, then
// Name, Username and your link, Bio and Links (who sees what stays in Settings). Each opens a page of its own; what changes here shows on
// the profile at once.
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, GlassIcon, Icon, Press, T } from '../components/ui';
import { useBackgroundMenu } from '../components/BackgroundMenu';
import { useFitter } from '../components/PhotoCropper';
import { MenuSheet, toast, ToastHost } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { absolute, api, making } from '../lib/api';
import { mineNow, myArtist, myLink, myPath, putMine, type Mine } from '../lib/myProfile';
import { changePicture } from '../lib/profilePhotos';
import { sayWhy } from '../lib/sayWhy';
import { useSettings } from '../lib/settings';

export default function WaveEditProfile() {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const start = rtl ? 'right' as const : 'left' as const;
  const me = account.listener;
  // An artist's Waves profile is its own; the artist page is changed in LuKa Studio.
  const page = myArtist(me);
  const face = page ? { name: page.name, username: page.username || '', avatar: page.avatar || '' } : { name: me?.name || '', username: me?.username || '', avatar: me?.avatar || '' };
  const [mine, setMine] = useState<Mine | null>(() => mineNow(account));
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMenu, setPhotoMenu] = useState(false);
  const fitter = useFitter();
  const read = () => {
    if (!me) return;
    api<Mine>(myPath(me), { token: account.token }).then((r) => { if (!making()) setMine(r); }).catch(() => {});
  };
  // Back from one of its pages: what was changed there is here already, then as the server has it.
  useFocusEffect(useCallback(() => { const kept = mineNow(account); if (kept) setMine(kept); if (!making()) read(); }, [me?.id, account.token])); // eslint-disable-line react-hooks/exhaustive-deps
  const back = useBackgroundMenu({
    has: Boolean(mine?.background), now: () => mine?.background || '',
    shown: (uri) => { const put = (d: any) => ({ ...d, background: uri }); setMine((d) => put(d || { author: {} })); putMine(account, put); }, after: read,
  });
  if (!me) return <View style={{ flex: 1, backgroundColor: colors.page }} />;

  const photo = async (job: () => Promise<unknown>) => {
    if (photoBusy) return;
    setPhotoBusy(true);
    try { await job(); } catch (problem: any) { toast(sayWhy(problem, t)); } finally { setPhotoBusy(false); }
  };
  // (The spinner is only for sending it, not while you look for one.)
  const newPhoto = () => { if (!photoBusy) changePicture(account, { fit: fitter.fit, gifTooBig: t('gifTooBig'), photosOnly: t('photosOnly') }, setPhotoBusy).catch((problem: any) => toast(sayWhy(problem, t))); };
  const editPhoto = () => { if (!page && me.avatar) setPhotoMenu(true); else newPhoto(); };
  const link = myLink(me);
  const TALL = Math.max(insets.top + 150, (width * 9) / 16);
  const line = { height: 0.5, backgroundColor: colors.line, marginHorizontal: 16 };
  const row = (label: string, value: string, onPress: () => void, placeholder = '', lines = 1) => (
    <Press onPress={onPress} scaleTo={0.99} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 54, paddingVertical: 12 }}>
      <T size={15.5} muted style={{ width: 106, textAlign: start }}>{label}</T>
      <T size={15.5} weight={value ? 'bold' : 'regular'} muted={!value} numberOfLines={lines} style={{ flex: 1, textAlign: start, lineHeight: 21 }}>{value || placeholder}</T>
      <Icon name="chevron-forward" flip size={16} color={colors.faint} />
    </Press>
  );
  const card = { marginHorizontal: 12, borderRadius: 16, backgroundColor: colors.raised, overflow: 'hidden' as const };
  const title = (text: string) => <T muted size={13.5} style={{ marginHorizontal: 28, marginTop: 24, marginBottom: 8, textAlign: start }}>{text}</T>;
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 50 }} showsVerticalScrollIndicator={false}>
        <Pressable onPress={back.open} accessibilityLabel={t('changeBackground')} style={{ height: TALL, backgroundColor: mine?.background ? colors.bg : colors.raised }}>
          {mine?.background ? <Image source={{ uri: absolute(mine.background) }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} /> : null}
          <LinearGradient colors={['rgba(0,0,0,0.35)', 'rgba(0,0,0,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: insets.top + 70 }} />
        </Pressable>
        <View style={{ alignItems: 'center', marginTop: -54 }}>
          <Press onPress={editPhoto} disabled={photoBusy} scaleTo={0.97} accessibilityLabel={t('editPhoto')} style={{ padding: 4, borderRadius: 60, backgroundColor: colors.bg }}>
            <Avatar name={face.name} uri={face.avatar || undefined} size={108} />
            {photoBusy ? <View style={{ position: 'absolute', top: 4, left: 4, width: 108, height: 108, borderRadius: 54, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#fff" /></View> : null}
            <View style={{ position: 'absolute', right: 4, bottom: 4, width: 34, height: 34, borderRadius: 17, borderWidth: 3, borderColor: colors.bg, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><Icon name="camera" size={15} color={colors.solidText} /></View>
          </Press>
          <Press onPress={editPhoto} disabled={photoBusy} hitSlop={8} style={{ marginTop: 6 }}><T weight="bold" size={15} style={{ color: colors.blueInk }}>{t('editPhoto')}</T></Press>
        </View>
        <View style={{ ...card, marginTop: 20 }}>
          {row(t('name'), face.name, () => router.push({ pathname: '/wave-name', params: { what: 'name' } }))}<View style={line} />
          {row(t('usernameLabel'), face.username ? '@' + face.username : '', () => router.push({ pathname: '/wave-name', params: { what: 'username' } }), t('addWord2'))}<View style={line} />
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 54 }}>
            <T size={15.5} muted style={{ width: 106, textAlign: start }}>{t('linkWord')}</T>
            <T size={13.5} numberOfLines={1} style={{ flex: 1, textAlign: start }}>{link.replace(/^https?:\/\//, '')}</T>
            <Press onPress={() => { Clipboard.setStringAsync(link).catch(() => {}); toast(t('copied')); }} hitSlop={10} accessibilityLabel={t('copyLink')}><Icon name="copy-outline" size={19} color={colors.muted} /></Press>
            <Press onPress={() => router.push({ pathname: '/wave-qr' as any, params: { kind: page ? 'artist' : 'person', id: String(page ? page.id : me.id), ...face, verified: (page ? page.verified : me.verified) ? '1' : '', owner: page?.owner ? '1' : '' } })} hitSlop={10} accessibilityLabel={t('qrCode')}><Icon name="qr-code-outline" size={19} color={colors.muted} /></Press>
          </View>
        </View>
        {title(t('basicInfo'))}
        <View style={card}>
          {row(t('bioLabel'), mine?.author.bio || '', () => router.push({ pathname: '/wave-about' as any, params: { what: 'bio' } }), t('bioPlaceholder'), 4)}<View style={line} />
          {row(t('linksLabel'), (mine?.links || []).map((l) => l.replace(/^https?:\/\//, '')).join('\n'), () => router.push({ pathname: '/wave-about' as any, params: { what: 'links' } }), t('addWord2'), 5)}
        </View>
      </ScrollView>
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 6, left: 12, right: 12, flexDirection: dir, alignItems: 'center', justifyContent: 'space-between' }}><GlassIcon icon="chevron-back" flip onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} label={t('back')} />
          <Press onPress={back.open} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 13, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.55)' }}>
            {back.busy ? <ActivityIndicator color="#fff" size="small" /> : <Icon name="camera" size={15} color="#fff" />}
            <T weight="bold" size={13} style={{ color: '#fff' }}>{t(mine?.background ? 'changeBackground' : 'addBackground')}</T>
          </Press>
      </View>
      {back.sheet}{fitter.page}
      <MenuSheet open={photoMenu} onClose={() => setPhotoMenu(false)} title={t('profilePhoto')} items={[{ icon: 'image-outline', label: t('choosePhotoBack'), onPress: newPhoto }, { icon: 'trash-outline', label: t('removePhoto'), danger: true, onPress: () => photo(() => account.setPhoto('')) }]} />
      <ToastHost />
    </View>
  );
}
