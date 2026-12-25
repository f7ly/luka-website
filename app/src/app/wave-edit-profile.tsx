// Edit your Waves profile: the background on top, your picture large on it with your name under it, and one card with Name,
// Username, Bio and Links, then Share, Copy and Code for your page. A line pressed turns the card into its field over the
// keyboard, and the large name changes as you type.
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Keyboard, Pressable, ScrollView, Share, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EditCard, bareLink, type What } from '../components/EditCard';
import { KeyboardSpace } from '../components/KeyboardSpace';
import { Avatar, Icon, Press, T, tight, VerifiedBadge } from '../components/ui';
import { useBackgroundMenu } from '../components/BackgroundMenu';
import { useFitter } from '../components/PhotoCropper';
import { MenuSheet, toast, ToastHost } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { absolute, api, making } from '../lib/api';
import { mineNow, myArtist, myLink, myPath, putMine, type Mine } from '../lib/myProfile';
import { changePicture } from '../lib/profilePhotos';
import { cornerOf, useSquare } from '../lib/affiliates';
import { sayWhy } from '../lib/sayWhy';
import { clear } from '../lib/themes';
import { useSettings } from '../lib/settings';

export default function WaveEditProfile() {
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions(); const params = useLocalSearchParams<{ what?: string }>();
  // Opened for one of them (Add bio, Settings): saved or left, it goes back to where it was asked for.
  const straight = (['name', 'username', 'bio', 'links'] as const).find((x) => x === params.what);
  const [what, setWhat] = useState<What | null>(straight || null); const [typed, setTyped] = useState<string | null>(null); const dirty = useRef(false); const [leaving, setLeaving] = useState(false);
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const start = rtl ? 'right' as const : 'left' as const;
  const me = account.listener;
  // An artist's Waves profile is its own; the artist page is changed in LuKa Studio.
  const page = myArtist(me);
  const face = page ? { name: page.name, username: page.username || '', avatar: page.avatar || '' } : { name: me?.name || '', username: me?.username || '', avatar: me?.avatar || '' };
  const square = useSquare(face.avatar);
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
  const stopRef = useRef(() => {});
  useEffect(() => { if (!what) return; const x = BackHandler.addEventListener('hardwareBackPress', () => { stopRef.current(); return true; }); return () => x.remove(); }, [what]);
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
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const shut = () => { Keyboard.dismiss(); dirty.current = false; if (straight) { leave(); return; } setWhat(null); };
  const stop = () => { if (dirty.current && (what === 'bio' || what === 'links')) setLeaving(true); else shut(); };
  stopRef.current = stop;
  const edit = (w: What) => { setTyped(null); setWhat(w); };
  const TALL = insets.top + 156; const FACE = Math.round(Math.min(185, height * 0.217)); const ROW = height < 720 ? 58 : 67;
  const corner = square ? cornerOf(FACE - 11) + 5 : FACE / 2;
  const name = what === 'name' ? typed ?? face.name : face.name; const handle = what === 'username' ? typed ?? face.username : face.username;
  const line = <View style={{ height: 0.5, backgroundColor: colors.line, marginHorizontal: 8 }} />;
  const row = (w: What, label: string, value: string, placeholder = '') => (
    <Press onPress={() => edit(w)} scaleTo={0.985} accessibilityLabel={label + ', ' + (value || placeholder)} style={{ minHeight: ROW, flexDirection: dir, alignItems: 'center', gap: 10, paddingHorizontal: 8 }}>
      <T muted size={16.5} numberOfLines={1} style={{ width: rtl ? 112 : 94, textAlign: start }}>{label}</T>
      <T weight={value ? 'semi' : 'regular'} muted={!value} size={18} numberOfLines={1} style={{ flex: 1, textAlign: start }}>{value || placeholder}</T>
      <Icon name="w-next-b" flip size={17} color={colors.muted} />
    </Press>
  );
  const round = (icon: any, label: string, onPress: () => void, flip?: boolean, spin?: boolean) => <Press onPress={onPress} hitSlop={6} scaleTo={0.9} accessibilityLabel={label} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: mine?.background ? colors.veil : colors.raised, alignItems: 'center', justifyContent: 'center' }}>{spin ? <ActivityIndicator size="small" color={colors.text} /> : <Icon name={icon} size={22} flip={flip} />}</Press>;
  const button = (icon: any, label: string, onPress: () => void, main?: boolean) => (
    <Press key={label} onPress={onPress} scaleTo={0.96} style={{ flex: 1, height: 58, borderRadius: 29, gap: 7, flexDirection: dir, alignItems: 'center', justifyContent: 'center', backgroundColor: main ? colors.solid : colors.inSheet }}><Icon name={icon} size={23} color={main ? colors.solidText : colors.text} /><T weight="bold" size={15} numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ flexShrink: 1, color: main ? colors.solidText : colors.text }}>{label}</T></Press>
  );
  const seen = page ? page.verified : me.verified; const links = (mine?.links || []).map(bareLink);
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView keyboardShouldPersistTaps="handled" scrollEnabled={!what} contentContainerStyle={{ minHeight: height, paddingBottom: Math.max(insets.bottom - 8, 14) }} showsVerticalScrollIndicator={false}>
        <Pressable onPress={what ? stop : back.open} accessibilityLabel={t('changeBackground')} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: TALL }}>
          {mine?.background ? <Image source={{ uri: absolute(mine.background) }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} /> : null}
          <LinearGradient colors={[clear(colors.bg, 0), colors.bg]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 60 }} />
        </Pressable>
        <View style={{ alignItems: 'center', marginTop: insets.top + 79 }}>
          <Press onPress={what ? stop : editPhoto} disabled={photoBusy} scaleTo={0.97} accessibilityLabel={t('editPhoto')}>
            <View style={{ width: FACE, height: FACE, borderRadius: corner, borderWidth: 2.5, borderColor: colors.solid, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}><Avatar name={face.name} uri={face.avatar || undefined} size={FACE - 11} /></View>
            {photoBusy ? <View style={{ position: 'absolute', top: 0, left: 0, width: FACE, height: FACE, borderRadius: corner, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#fff" /></View> : null}
            {what ? null : <View style={{ position: 'absolute', right: -1, bottom: -1, width: 50, height: 50, borderRadius: 25, borderWidth: 4, borderColor: colors.bg, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-camera" size={23} color={colors.solidText} /></View>}
          </Press>
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 7, marginTop: 10, paddingHorizontal: 20, maxWidth: '100%' }}>
            <T weight="bold" size={36} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} maxFontSizeMultiplier={1.1} style={{ flexShrink: 1, lineHeight: 47, letterSpacing: tight(name, -1.4) }}>{name || ' '}</T>
            {seen ? <VerifiedBadge tone={seen as any} size={18} owner={page?.owner} /> : null}
          </View>
          <T muted size={18.5} numberOfLines={1} style={{ marginTop: -2 }}>{handle ? '@' + handle : ' '}</T>
        </View>
        {what ? <Pressable onPress={stop} accessibilityLabel={t('closeWord')} style={{ flex: 1 }} /> : <>
          <View style={{ flexGrow: 1, minHeight: 22 }} />
          <View style={{ marginHorizontal: 12, borderRadius: 40, backgroundColor: colors.sheet, paddingTop: 12, paddingHorizontal: 14, paddingBottom: 14, boxShadow: colors.dark ? undefined : '0px 4px 28px rgba(0,0,0,0.1)' } as any}>
            {row('name', t('name'), face.name)}{line}
            {row('username', t('usernameLabel'), face.username ? '@' + face.username : '', t('addWord2'))}{line}
            {row('bio', t('bioLabel'), (mine?.author.bio || '').replace(/\s+/g, ' '), t('bioPlaceholder'))}{line}
            {row('links', t('linksLabel'), links.length > 1 ? links[0] + ' +' + (links.length - 1) : links[0] || '', t('addWord2'))}
            <View style={{ flexDirection: dir, gap: 8, marginTop: 12 }}>
              {button('w-share-on', t('share'), () => { Share.share({ message: face.name + '\n' + link, url: link }).catch(() => {}); }, true)}
              {button('w-link', t('copyShort'), () => { Clipboard.setStringAsync(link).catch(() => {}); toast(t('copied')); })}
              {button('w-qr', t('codeShort'), () => router.push({ pathname: '/wave-qr' as any, params: { kind: page ? 'artist' : 'person', id: String(page ? page.id : me.id), ...face, verified: seen ? '1' : '', owner: page?.owner ? '1' : '' } }))}
            </View>
          </View>
        </>}
      </ScrollView>
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 4, left: 14, right: 14, flexDirection: dir, alignItems: 'center', justifyContent: 'space-between' }}>
        {round('w-back', t('back'), () => (what ? stop() : leave()), true)}
        {round('w-camera', t(mine?.background ? 'changeBackground' : 'addBackground'), back.open, false, back.busy)}
      </View>
      {what ? <KeyboardSpace pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, bottom: 0 }}><View style={{ marginBottom: 10 }}><EditCard key={what} what={what} mine={mine} dirty={dirty} onTyped={setTyped} onDone={shut} /></View></KeyboardSpace> : null}
      {back.sheet}{fitter.page}
      <MenuSheet open={photoMenu} onClose={() => setPhotoMenu(false)} title={t('profilePhoto')} items={[{ icon: 'image-outline', label: t('choosePhotoBack'), onPress: newPhoto }, { icon: 'trash-outline', label: t('removePhoto'), danger: true, onPress: () => photo(() => account.setPhoto('')) }]} />
      <MenuSheet open={leaving} onClose={() => setLeaving(false)} title={t('discardAsk')} items={[{ icon: 'exit-outline', label: t('discardWord'), danger: true, onPress: shut }]} />
      <ToastHost />
    </View>
  );
}
