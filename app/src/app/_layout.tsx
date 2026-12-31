import { cameHome } from '../lib/browser';
import '../lib/screenFit';
import { WideFrame } from '../components/WideFrame';
import { Tour } from '../components/Tour';
import '../lib/web-alert';
import { installErrorReporting, reportError, setPlace } from '../lib/errors';
import { markLaunched, openingOver } from '../lib/metrics';
import { Cairo_700Bold } from '@expo-google-fonts/cairo/700Bold';
import { TikTokSans_600SemiBold } from '@expo-google-fonts/tiktok-sans/600SemiBold';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold';
import { useFonts } from 'expo-font';
import { ICON_FONTS } from '../components/icons';
import { WEB_FONTS } from '../lib/webFonts';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router, useGlobalSearchParams, usePathname, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useClockGround } from '../lib/clock';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { setVideoCacheSizeAsync } from 'expo-video';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Intro } from '../components/Intro';
import { ShareSheetHost } from '../components/ShareSheet';
import { DownloadsSync } from '../lib/downloadSync';
import { useKeptReady } from '../lib/keepReady';
import { readyOthers } from '../lib/accountsReady';
import { AccountSlide, PageHold } from '../components/AccountSlide';
import { SwitchOverlay } from '../components/SwitchOverlay';
import { TrackMenuProvider } from '../components/TrackMenu';
import { AffiliatesSync } from '../lib/affiliates';
import { HiddenSync } from '../components/FullMenu';
import { ThemeFade } from '../components/ThemeFade';
import { ThemeSync } from '../lib/myTheme';
import { PrefsSync } from '../lib/prefsSync';
import { AppLock } from '../components/AppLock';
import { WhatsNew } from '../components/WhatsNew';
import { AccountProvider, useAccount } from '../lib/account';
import { CatalogProvider, useCatalog } from '../lib/catalog';
import { onAlertOpened, startAlerts } from '../lib/notifications';
import { askDeviceAccessOnce } from '../lib/permissions';
import { ClosedHere } from '../components/ClosedHere';
import { useClosed } from '../lib/closed';
import { Handover } from '../components/Handover';
import { goWaves, setWavesTab, useWavesPlace } from '../lib/wavesNav';
import { backInPlace, getsFirst, noteRoute, openingDone, routeNow, startBase, screenBeforeUpdate, reopenFor, setUpdateBack, watchForUpdates } from '../lib/app-updates';
import { cover } from '../lib/awake';
import { HOME } from '../lib/start';
import { endOpeningSound } from '../lib/openingSound';
import { skipOpening } from '../lib/openingSkip';
import { PlayerProvider, usePlayer } from '../lib/player';
import { JamProvider } from '../lib/jam';
import { useCarPlay } from '../lib/carplay';
import { SettingsProvider, startsDark, useSettings } from '../lib/settings';
import { VoiceRoom } from '../components/VoiceRoom';
import { MessageBanner } from '../components/MessageBanner';
import { ToastHost } from '../components/WaveSheets';
import { feedAt, feedKept, fillFeeds, primeFeed } from '../lib/waves';
import { warmSearch } from '../lib/searchIndex';
import { startConfig } from '../lib/config';
import { shownLang, translate } from '../lib/i18n';
import { readNow } from '../lib/storage';
import { whyStopped } from '../lib/whyStopped';
import Ionicons from '@expo/vector-icons/Ionicons';
import { light } from '../lib/theme';
import { BirthdayGate } from '../components/BirthdayGate';
import { Ground } from '../components/Backdrop';

// Errors anywhere in the app are caught and sent to LuKa (System health in LuKa Studio).
installErrorReporting();
// App switches and tests from LuKa Studio.
startConfig();

// Room for watched Waves videos kept on the phone (oldest first out). Set before any video opens;
// the phone keeps it, so once is enough.
if (Platform.OS !== 'web') {
  try { setVideoCacheSizeAsync(500 * 1024 * 1024).catch(() => {}); } catch { /* not in this build */ }
}

// If a screen ever fails to draw, this shows instead of a frozen or blank app, with a way back in.
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  // A new version came out while this page was open: it opens again on it by itself.
  const [reopening] = useState(() => reopenFor(error));
  useEffect(() => { if (!reopening) reportError(error, { screen: true }); }, [error]); // eslint-disable-line react-hooks/exhaustive-deps
  if (reopening) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  // (Drawn by itself: whatever stopped may be what gives the other pages their colours and words.)
  const kept = readNow('luka.lang'); const lang = kept === 'ar' || kept === 'en' ? kept : shownLang(); const dark = startsDark(); const ink = dark ? '#fff' : '#111';
  const why = whyStopped(error, Platform.OS !== 'web' || navigator.onLine !== false);
  const [icon, title, hint] = ({ net: ['cloud-offline-outline', 'stoppedNet', 'stoppedNetHint'], update: ['sparkles-outline', 'stoppedUpdate', 'stoppedUpdateHint'], ours: ['cafe-outline', 'stoppedOurs', 'stoppedOursHint'] } as const)[why];
  const again = () => { if (why === 'update' && Platform.OS === 'web') { location.reload(); return; } retry().catch(() => {}); };
  const home = () => { const stuck = routeNow() === HOME; if (Platform.OS === 'web') { location.href = stuck ? '/?music' : '/'; return; } try { router.replace(stuck ? '/' : HOME as any); } catch { /* not up yet */ } setTimeout(() => retry().catch(() => {}), 60); };
  const button = (label: string, onPress: () => void, filled: boolean) => (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ alignSelf: 'stretch', height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.75 : 1, backgroundColor: filled ? ink : dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)' })}>
      <Text style={{ color: filled ? (dark ? '#000' : '#fff') : ink, fontSize: 16, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, backgroundColor: dark ? '#000' : '#fff', alignItems: 'center', justifyContent: 'center', padding: 28 }}>
      <View style={{ width: '100%', maxWidth: 360, alignItems: 'center' }}>
        <View style={{ width: 92, height: 92, borderRadius: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' }}><Ionicons name={icon} size={42} color={ink} /></View>
        <Text style={{ color: ink, fontSize: 22, lineHeight: 32, fontWeight: '700', textAlign: 'center', marginTop: 22 }}>{translate(lang, title)}</Text>
        <Text style={{ color: dark ? 'rgba(255,255,255,0.62)' : 'rgba(0,0,0,0.58)', fontSize: 15.5, lineHeight: 25, textAlign: 'center', marginTop: 8, marginBottom: 28, writingDirection: lang === 'ar' ? 'rtl' : 'ltr' }}>{translate(lang, hint)}</Text>
        <View style={{ alignSelf: 'stretch', gap: 10 }}>{button(translate(lang, 'tryAgain'), again, true)}{button(translate(lang, 'goHome'), home, false)}</View>
      </View>
    </View>
  );
}

/** In the browser, the link being opened, kept for after signing in. */
/** Under every screen but the tabs (each has its own) and those with a ground of their own: videos, stories, the player. */
const ground = ({ children, route, options }: any) => <Ground own={route.name === '(tabs)' || Boolean(options.contentStyle && ['#000', 'transparent'].includes(options.contentStyle.backgroundColor))}>{children}</Ground>;

function webNext() {
  if (Platform.OS !== 'web') return '';
  const at = location.pathname + location.search;
  if (cameHome || location.pathname === '/' || location.pathname === HOME) return '';
  try { sessionStorage.setItem('luka.next', at); } catch { /* private mode */ }
  return at;
}

// Always black, whatever the look: the clock and battery stay white over them.
// Making a wave: the camera and the gallery come up from below, the editor in from the side over them, all in one line of
// pages. Opened from a page that stands over the rest (a story, the player), they have to stand over it too.
const STANDING = new Set(['player', 'edit-profile', 'studio-track', 'new-playlist', 'gift', 'edit-track', 'new-message', 'story', 'story-create', 'story-settings', 'wave-edit', 'featured-wave', 'wave-note', 'jam/index', 'join/[code]']);
const standsOver = new Map<string, boolean>();
const making = (animation: 'slide_from_right' | 'slide_from_bottom') => ({ route, navigation }: any) => {
  let over = standsOver.get(route.key);
  if (over === undefined) {
    const all = navigation.getState()?.routes || []; const at = all.findIndex((r: any) => r.key === route.key);
    over = (at < 0 ? all : all.slice(0, at)).some((r: any) => STANDING.has(r.name)) as boolean; standsOver.set(route.key, over);
  }
  return { presentation: over ? 'fullScreenModal' : 'card', animation, animationDuration: 300, gestureEnabled: false, contentStyle: { backgroundColor: '#000' } } as const;
};
const BLACK = /^\/(wave|story|story-create|story-settings|wave-post|wave-create|wave-stitch|wave-text|wave-layout|wave-qr|wrapped)$/;
/** Whether the clock stands on a dark ground: its words are white there, black on a light one. */
function useClockDark() {
  const { colors } = useSettings(); const at = usePathname(); const place = useWavesPlace(); const over = useClockGround();
  return over ?? (colors.dark || BLACK.test(at) || (at === '/waves' && place === 'feed'));
}
function Bar({ clear }: { clear: boolean }) {
  const dark = useClockDark();
  // (Under the opening it's the opening's own.)
  return clear ? <StatusBar style={dark ? 'light' : 'dark'} /> : null;
}

/** `clear`: the opening is over. Questions and messages of the phone wait for it. */
function Shell({ clear }: { clear: boolean }) {
  const { colors, ready } = useSettings();
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  useEffect(() => { setPlace(pathname); }, [pathname]);
  // Kept so that after new code comes in, the app is back on this same screen.
  useEffect(() => { noteRoute(pathname, params as any); }, [pathname, JSON.stringify(params)]); // eslint-disable-line react-hooks/exhaustive-deps
  const { token, ready: accountReady, saved, listener } = useAccount();
  useKeptReady(listener, token);
  const mine = [listener?.id, ...saved.map((x) => x.listener.id)].filter(Boolean).join(); useEffect(() => { if (accountReady) getsFirst(mine.split(',').map((id) => ({ id: Number(id) }))); }, [accountReady, mine]);
  // And the other accounts on this phone, so going to one has nothing to wait for.
  const others = useRef(saved); others.current = saved; const here = listener?.id || 0;
  useEffect(() => { if (!accountReady || !here) return; const go = () => readyOthers(others.current, here, 9 * 60000); const first = setTimeout(go, 9000); const tick = setInterval(go, 10 * 60000); return () => { clearTimeout(first); clearInterval(tick); }; }, [accountReady, here]);
  // Waves' first page loads at launch, so the tab opens with waves ready.
  useEffect(() => { if (accountReady) setTimeout(() => primeFeed(token).catch(() => {}), 600); }, [accountReady, token]);
  const segments = useSegments();
  // Nobody uses the app without an account: the welcome screen, or "Who's listening?" first.
  useEffect(() => {
    if (!accountReady) return;
    const place = segments[0] as string | undefined;
    const outside = place === 'welcome' || place === 'who' || place === 'account' || place === 'for-artists' || place === 'signed' || place === 'join' || place === 'phone' || place === 'legal';
    if (!token && !outside) { const next = webNext(); if (next && /^\/@/.test(next)) { location.reload(); return; } router.replace(saved.length ? '/who' : '/welcome'); }
  }, [accountReady, token, saved.length, segments]);
  // In the browser: signed in after coming from a link, that link is where you land.
  useEffect(() => {
    if (Platform.OS !== 'web' || !accountReady || !token) return;
    let next = ''; try { next = sessionStorage.getItem('luka.next') || ''; sessionStorage.removeItem('luka.next'); } catch { /* private mode */ }
    if (/^\/(?!\/)[@\w]/.test(next)) setTimeout(() => router.replace(next as any), 120);
  }, [accountReady, token]);
  const catalog = useCatalog();
  const player = usePlayer();
  useEffect(() => { if (catalog.tracks.length) warmSearch(catalog.tracks, catalog.artistOf); }, [catalog.tracks]); // eslint-disable-line react-hooks/exhaustive-deps

  // LuKaWaves on the car screen (CarPlay).
  useCarPlay();
  useEffect(() => { setUpdateBack(colors.bg); SystemUI.setBackgroundColorAsync(colors.bg).catch(() => {}); }, [colors.bg]);
  useEffect(() => watchForUpdates(), []);
  // New frequencies and LuKa's messages, shown by the app itself.
  useEffect(() => (clear ? startAlerts() : undefined), [clear]);
  // After the notifications question is answered, the other device permissions, once.
  useEffect(() => { if (!clear) return undefined; const id = setTimeout(() => { askDeviceAccessOnce().catch(() => {}); }, 4000); return () => clearTimeout(id); }, [clear]);
  // A page that stands over everything (a link to a story, a song from an alert) doesn't wait under the opening; and its
  // sound ends with the first thing done after it.
  useEffect(() => { if (!clear && STANDING.has(String(segments[0]))) skipOpening(); }, [clear, segments]);
  const after = useRef(false);
  useEffect(() => { if (after.current) endOpeningSound(); else if (clear) after.current = true; }, [clear, pathname, player.playing]);
  useEffect(() => onAlertOpened((id) => {
    const track = catalog.byId(id);
    if (track) { player.playList(catalog.tracks, id); router.push('/player'); }
  }, (ticketId) => router.push(`/ticket/${ticketId}`), (link) => router.push(link as any)), [catalog, player]);

  useEffect(() => { if (ready && accountReady) markLaunched(); }, [ready, accountReady]);
  // Just switched to new code: back to the screen you were on.
  const wentBack = useRef(false); const [placed, setPlaced] = useState(false);
  useEffect(() => {
    if (!ready || !accountReady || wentBack.current) return;
    wentBack.current = true;
    const back = screenBeforeUpdate();
if (back?.waves) {
      // Waves as it was left: its page, its tab, the wave on screen.
      const { place, tab, wave } = back.waves; fillFeeds(token);
      const at = feedKept[tab]?.findIndex((w) => w.id === wave) ?? -1; if (at > 0) feedAt[tab] = at;
      setWavesTab(tab); goWaves(place);
    }
    setPlaced(true);
    setTimeout(() => {
      if (back && back.path && back.path !== startBase()) { try { router.push({ pathname: back.path as any, params: back.params }); } catch { /* that screen is gone */ } }
      backInPlace();
      if (back) setTimeout(() => cover(false), 300);
    }, 50);
  }, [ready, accountReady]);
  // The iPhone asks the page in front for the clock's colour, so every page says it.
  const over = useClockDark(); const clock = (clear ? over : colors.dark) ? 'light' as const : 'dark' as const;
  if (!ready || !accountReady || !placed) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  return (
    <>
      <Bar clear={clear} />
      {/* The navigation's own colors match the app, so no light edge shows while swiping back. */}
      <ThemeProvider value={{ ...(colors.dark ? DarkTheme : DefaultTheme), colors: { ...(colors.dark ? DarkTheme : DefaultTheme).colors, background: colors.bg, card: colors.bg } }}>
      <Stack id={undefined} screenLayout={ground} screenOptions={{ headerShown: false, statusBarStyle: clock, contentStyle: { backgroundColor: colors.bg }, animation: 'slide_from_right', animationDuration: 260 }}>
        <Stack.Screen name="(tabs)" />
        {/* Covers the whole screen like Spotify; pulled down from the top to close (see player.tsx). */}
        <Stack.Screen name="player" options={{ presentation: 'transparentModal', animation: 'slide_from_bottom', gestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="track/[id]" options={{ animation: 'none' }} />
        <Stack.Screen name="f/[id]" options={{ animation: 'none' }} />
        <Stack.Screen name="a/[id]" options={{ animation: 'none' }} />
        <Stack.Screen name="u/[id]" options={{ animation: 'none' }} />
        {/* Opening an artist eases in softly (from search, home, the player). */}
        <Stack.Screen name="find" options={{ animation: 'fade', animationDuration: 200 }} />
        <Stack.Screen name="artist" options={{ animation: 'fade_from_bottom', animationDuration: 450 }} />
        <Stack.Screen name="person" options={{ animation: 'fade_from_bottom', animationDuration: 400 }} />
        <Stack.Screen name="account" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="welcome" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="who" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="profile" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="settings" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="edit-profile" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="app-themes" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="password" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="support" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="ticket/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="list/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="people-list" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="for-artists" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="studio" options={{ animation: 'fade' }} />
        <Stack.Screen name="top" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="studio-track" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="new-playlist" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="gift" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="gifts" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="radio" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="shelf" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="wrapped" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="equalizer" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="edit-track" options={{ presentation: 'modal' }} />
        <Stack.Screen name="messages" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="chat" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="message-requests" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="chat-info" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="new-message" options={{ presentation: 'modal' }} />
        <Stack.Screen name="wave" options={{ animation: 'fade', contentStyle: { backgroundColor: '#000' } }} />
        <Stack.Screen name="wave-post" options={making('slide_from_right')} />
        <Stack.Screen name="wave-create" dangerouslySingular options={making('slide_from_bottom')} />
        <Stack.Screen name="story" options={{ presentation: 'transparentModal', animation: 'fade', animationDuration: 180, gestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="story-settings" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', gestureEnabled: false, contentStyle: { backgroundColor: '#000' } }} />
        <Stack.Screen name="story-create" dangerouslySingular options={{ presentation: 'fullScreenModal', contentStyle: { backgroundColor: '#000' } }} />
        <Stack.Screen name="wave-stitch" options={making('slide_from_bottom')} />
        <Stack.Screen name="wave-text" options={making('slide_from_bottom')} />
        <Stack.Screen name="wave-layout" options={making('slide_from_right')} />
        <Stack.Screen name="wave-gallery" dangerouslySingular options={making('slide_from_bottom')} />
        <Stack.Screen name="wave-more" dangerouslySingular options={making('slide_from_bottom')} />
        <Stack.Screen name="wave-edit" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="featured-wave" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="sound" options={{ animation: 'slide_from_right' }} />
        {/* (Drawn back from near its edge: from the middle a finger going the other way pulled it off its place.) */}
        <Stack.Screen name="wave-profile" options={{ animation: 'slide_from_right', gestureResponseDistance: { end: 50 } }} />
        <Stack.Screen name="wave-tag" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="wave-search" options={{ animation: 'fade' }} />
        <Stack.Screen name="system" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="wave-activity" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="verify" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="wave-settings" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="wave-note" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="wave-edit-profile" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="insights" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="following" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="uploads" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="playlists" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="jam/index" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="jam/[code]" options={{ animation: 'none' }} />
        <Stack.Screen name="join/[code]" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      </Stack>
      </ThemeProvider>
      {/* Asked once per account: month and year of birth (never shown). */}
      {clear ? <BirthdayGate /> : null}
      <VoiceRoom />
    </>
  );
}

export default function RootLayout() {
  const closed = useClosed();
  // Under the opening from its first moment, and on its own once it's over.
  const [opened, setOpened] = useState(false); const [clear, setClear] = useState(false);
  const [ready, failed] = useFonts({ ...ICON_FONTS, ...WEB_FONTS });
  // For words on waves and stories; nothing waits for them.
  useFonts({ TikTokSans_600SemiBold, SpaceGrotesk_700Bold, Cairo_700Bold });
  // If a font cannot load, carry on without it instead of a blank screen.
  const fonts = ready || failed;
  if (closed) return <ClosedHere />;
  return (
    <View style={{ flex: 1, backgroundColor: fonts || startsDark() ? '#000' : light.bg }}>
    {!fonts ? null : <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SettingsProvider>
          <CatalogProvider>
            <AccountProvider>
              <PlayerProvider>
                <JamProvider>
                  <WideFrame>
                  <TrackMenuProvider>
                    {opened ? <PageHold><Shell clear={clear} /></PageHold> : <View style={{ flex: 1 }} />}
                    <AccountSlide />
                    <ShareSheetHost />
                    <ToastHost />
                    <MessageBanner />
                    <Tour />
                    <DownloadsSync />
                    <HiddenSync />
                    <AffiliatesSync />
                    <ThemeSync />
                    <PrefsSync />
                    <SwitchOverlay />
                    <AppLock />
                    {clear ? <WhatsNew /> : null}
                    <ThemeFade />
                    <Intro onStart={() => setOpened(true)} onLeave={() => { openingOver(); setOpened(true); }} onGone={() => { setClear(true); openingDone(); }} />
                  </TrackMenuProvider>
                  </WideFrame>
                </JamProvider>
              </PlayerProvider>
            </AccountProvider>
          </CatalogProvider>
        </SettingsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>}
    <Handover />
    </View>
  );
}
