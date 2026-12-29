// What can be done with a wave. Shared: the people you talk to and follow (as many as you pick, with something to say), then
// repost, its link, your story, download and "…" with all the rest. Held: a short list in the middle of the screen.
// Dragged down, it closes. Always dark: it's over a video.
import { shareToSnapchat } from '../../modules/luka-snap';
import { StampedPhotos } from './StampedPhotos';
import { SendPick } from './SendRow';
import { FLOAT } from './FloatPanel';
import * as Clipboard from 'expo-clipboard';
import { dropWave } from '../lib/wavesDb';
import { changeWave, deleteWave } from '../lib/waveChange';
import { router } from 'expo-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, Share, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Switch } from './Switch';
import { Gesture, GestureDetector, GestureHandlerRootView, ScrollView } from 'react-native-gesture-handler';
import Animated, { Easing, Extrapolation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { API_BASE, api } from '../lib/api';
import { arrive } from '../lib/motion';
import { useCatalog } from '../lib/catalog';
import { setBare } from '../lib/seeking';
import { Night, useSettings } from '../lib/settings';
import { originalOf } from '../lib/originals';
import { startWave } from '../lib/waveDraft';
import { takenOut } from '../lib/waveClips';
import { downloadWave, patchWave, reportShare, setMark, setRepost, setViewing, stashWave, subscribeWaves, toggle, useViewing, wavesVersion, withChanges, type Wave, setWords, showsWords } from '../lib/waves';
import { CollectionPicker } from './Collections';
import { fullState, useFullMenu, useFullOf } from './FullMenu';
import { toast, ToastHost, VisibilityChoices, RowScroll } from './WaveSheets';
import { Icon, Press, T } from './ui';
import { afterGone } from '../lib/afterGone';
import { toMessages, toTelegram, toWhatsApp } from '../lib/sendOut';


/** The next time the sheet opens, it opens on this page of it. */
let startAt: 'main' | 'privacy' | 'options' | 'hold' = 'main';
export const openMoreAt = (v: 'privacy' | 'options' | 'hold') => { startAt = v; };

type MoreProps = { wave: Wave | null; onClose: () => void; onRemoved?: (id: number) => void };
export function WaveMore(props: MoreProps) { return <Night><More {...props} /></Night>; }
function More({ wave: given, onClose, onRemoved }: MoreProps) {
  const { t, colors, rtl } = useSettings();
  // As it is now: a wave that passes its check while the sheet is open can be sent at once.
  useSyncExternalStore(subscribeWaves, wavesVersion, wavesVersion);
  const wave = given ? withChanges(given) : null;
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const viewing = useViewing(); const { height } = useWindowDimensions();
  const [shown, setShown] = useState(false);
  const [view, setView] = useState<'main' | 'hold' | 'rest' | 'report' | 'privacy' | 'speed' | 'why' | 'less'>('main');
  const [pv, setPv] = useState<{ visibility: 'everyone' | 'followers' | 'friends' | 'me'; allowComments: boolean; allowDownload: boolean }>({ visibility: 'everyone', allowComments: true, allowDownload: true });
  // Where it was opened: the page the arrow goes back to (held, there's none).
  const [root, setRoot] = useState<'main' | 'hold' | 'rest'>('main');
  const [saving, setSaving] = useState(false); const [stamping, setStamping] = useState<Wave | null>(null);

  const catalog = useCatalog();
  const [sorting, setSorting] = useState<Wave | null>(null);
  // (The app's own account: what it may do about anyone's.)
  const [full, setFull] = useFullOf('wave', wave && !wave.mine ? wave.id : 0, Boolean(wave));
  const fullMenu = useFullMenu({ kind: 'wave', id: wave?.id || 0, name: '', inside: true, done: (gone, now) => {
    if (!wave) return; setFull(now); closeRef.current();
    if (gone) { dropWave(wave.id); onRemoved?.(wave.id); } else patchWave(wave.id, { state: fullState(now) });
  } });
  const y = useSharedValue(600);
  useEffect(() => {
    if (!wave) return;
    down.value = 0; setShown(true); const first = startAt === 'options' ? 'rest' as const : startAt; setView(first); setRoot(first === 'privacy' ? 'main' : first);
    if (startAt === 'privacy') setPv({ visibility: wave.visibility || 'everyone', allowComments: wave.allowComments, allowDownload: wave.allowDownload !== false });
    startAt = 'main';
    y.value = 600; y.value = withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) });
  }, [wave?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const bare = !shown ? '' : view === 'hold' ? 'all' as const : 'foot' as const;
  useEffect(() => { if (!bare) return; setBare(bare); return () => setBare(''); }, [bare]);
  // It closes by the clock, not by its own movement (which stops in another app, or under a finger), and what was picked
  // comes once the window is really gone: opened before that, an unseen layer stays over the app and nothing can be tapped.
  const next = useRef(afterGone(350)).current; const closing = useRef<any>(null);
  const finish = () => { closing.current = null; setShown(false); onClose(); if (Platform.OS === 'ios') next.closing(false); else setTimeout(next.gone, 50); };
  const close = (then?: unknown) => {
    if (typeof then === 'function') next.then(then as () => void);
    if (closing.current) return;
    y.value = withTiming(600, { duration: 200 }); closing.current = setTimeout(finish, 210);
  };
  const closeRef = useRef(close); closeRef.current = close;
  const shut = () => closeRef.current();
  // The rows scroll when there are many; pulled down from their top, it closes.
  const rowsRef = useRef<any>(null); const down = useSharedValue(0); const from = useSharedValue(0);
  const drag = Gesture.Pan().activeOffsetY(8).failOffsetX([-14, 14]).simultaneousWithExternalGesture(rowsRef)
    .onBegin(() => { from.value = 0; })
    .onUpdate((e) => { if (down.value > 0) from.value = e.translationY; y.value = Math.max(0, e.translationY - from.value); })
    .onEnd((e) => { if (down.value > 0) { y.value = withTiming(0, { duration: 200 }); return; } if (e.translationY - from.value > 100 || e.velocityY > 900) runOnJS(shut)(); else y.value = withTiming(0, { duration: 200 }); });
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const shade = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, 500], [1, 0], Extrapolation.CLAMP) }));
  // Their own wave linked to a song that was heard in it: they can say it isn't that one.
  const [heard, setHeard] = useState(0); const asks = Boolean(wave?.mine && wave.matchedTrackId) && wave!.id;
  useEffect(() => { setHeard(0); if (asks) api<{ id: number }>(`/api/app/w/waves/${asks}/sound-match`, { token: account.token }).then((r) => setHeard(r.id)).catch(() => {}); }, [asks]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!wave) return sorting ? <CollectionPicker wave={sorting} onClose={() => setSorting(null)} /> : null;
  const link = `${API_BASE}/wave?id=${wave.id}`;
  const trouble = (e: any) => toast(e?.message || t('somethingWrong'));
  const need = (fn: () => void) => () => { if (!account.token) { close(() => router.push('/account')); return; } fn(); };
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const counted = () => { patchWave(wave.id, { shares: wave.shares + 1 }); reportShare(wave.id, account.token); };

  const text = (wave.title || wave.caption || '').slice(0, 120) + '\n' + link; const sent = (ok: boolean) => { if (ok) counted(); };
  const apps: [any, string, () => void, string?][] = [
    ['link', t('copyLink'), () => { Clipboard.setStringAsync(link).catch(() => {}); counted(); toast(t('copied')); setTimeout(close, 700); }, '#4b4d58'],
    ['logo-whatsapp', 'WhatsApp', () => close(() => { toWhatsApp(text).then(sent); }), '#25d366'],
    ['paper-plane', 'Telegram', () => close(() => { toTelegram(text).then(sent); }), '#2aa3df'],
    ['logo-snapchat', 'Snapchat', () => {
      counted();
      const cover = (async () => { try { const FS = require('expo-file-system/legacy'); return wave.poster ? (await FS.downloadAsync(wave.poster, FS.cacheDirectory + 'snap-' + wave.id + '.jpg')).uri as string : ''; } catch { return ''; } })();
      close(async () => {
        // (Its cover, if it comes soon.)
        const got = await Promise.race([cover, new Promise<string>((ok) => setTimeout(() => ok(''), 2500))]);
        const ok = got ? await shareToSnapchat(got, link).catch(() => false) : false;
        if (!ok) Linking.openURL('https://www.snapchat.com/share?link=' + encodeURIComponent(link)).catch(() => {});
      });
    }, '#f5d800'],
    ['chatbubble', 'SMS', () => close(() => { toMessages(text).then(sent); }), '#34c759'],
    ...(account.listener && (!wave.visibility || wave.visibility === 'everyone') && (wave.mine || wave.allowReuse !== false) ? [['add-circle-outline', t('addToStory'), () => close(() => router.push({ pathname: '/story-create', params: { wave: String(wave.id), cover: wave.poster || '', by: wave.author?.username || wave.author?.name || '' } }))] as [any, string, () => void]] : []),
    ...(account.listener && wave.kind !== 'photo' && !wave.state && (!wave.visibility || wave.visibility === 'everyone') && (wave.mine || wave.allowReuse !== false) && !((wave.edits?.clips?.length || 0) > 1) ? [['cut', t('stitchWord'), () => { stashWave(wave); close(() => router.push({ pathname: '/wave-stitch' as any, params: { id: String(wave.id) } })); }, '#7a3cff'] as [any, string, () => void, string]] : []),
    ['share-outline', t('share'), () => close(() => { Share.share({ message: (wave.caption ? wave.caption + '\n' : '') + link, url: link }).then((r) => { if ((r as any)?.action !== 'dismissedAction') counted(); }).catch(() => {}); })],
  ];
  const download = async () => {
    if (saving) return;
    setSaving(true);
    try { if (wave.kind === 'photo' && !wave.mine && Platform.OS !== 'web') { setStamping(wave); return; } if (await downloadWave(wave)) { toast(t('savedToPhotos')); setTimeout(close, 900); } } catch { toast(t('somethingWrong')); }
    setSaving(false);
  };
  const stamped = async (files: string[]) => { setStamping(null); try { if (await downloadWave(wave, files.length ? files : undefined)) { toast(t('savedToPhotos')); setTimeout(close, 900); } } catch { toast(t('somethingWrong')); } setSaving(false); };
  const canDownload = wave.mine || (wave.allowDownload !== false && !takenOut(wave.edits));
  const pin = need(() => {
    const on = !wave.pinned;
    api<{ ok: boolean; error?: string }>(`/api/app/w/waves/${wave.id}`, { method: 'PATCH', body: { pinned: on }, token: account.token })
      .then(() => { patchWave(wave.id, { pinned: on }); close(); })
      .catch((e: any) => toast(e?.message || t('pinLimit')));
  });
  const saveRow: [any, string, () => void] = [wave.saved ? 'bookmark' : 'bookmark-outline', wave.saved ? t('removeFromSaved') : t('saveWave'), need(() => { setMark(wave, 'save', !wave.saved, account.token).catch((e) => toast(e?.message || t('somethingWrong'))); close(); })];
  const sortRow: [any, string, () => void] = ['folder-open-outline', t('addToCollection'), need(() => { const w = wave; close(() => setSorting(w)); })];
  const track = wave.trackId || (wave.matchedTrackId || 0) || (wave.original && (wave.original.open || originalOf(-wave.original.waveId)?.open) ? -wave.original.waveId : 0);
  const saveWord = t(wave.kind === 'photo' ? 'savePhotosWord' : 'saveVideoWord');
  const actions: [any, string, () => void, string?][] = [
    ...(canDownload ? [[saving ? 'hourglass-outline' : 'w-download', saveWord, download] as [any, string, () => void]] : []),
    ...(wave.mine ? [
      ['stats-chart-outline', t('insightsWord'), () => close(() => router.push({ pathname: '/wave-insights', params: { id: String(wave.id) } }))],
      ['shield-checkmark-outline', t('checksWord'), () => { api<any>(`/api/app/w/waves/${wave.id}/checks`, { token: account.token }).then((r) => Alert.alert(t('checksWord'), [t(('checkFile_' + r.file) as any), t(('checkRules_' + (['ok', 'review'].includes(r.rules) ? r.rules : 'review')) as any), t(('checkSound_' + r.sound) as any)].join('\n\n'))).catch(() => Alert.alert(t('somethingWrong'))); }],
      saveRow, sortRow,
      ['pencil', t('editPost'), () => { stashWave(wave); close(() => router.push({ pathname: '/wave-edit', params: { id: String(wave.id) } })); }],
      ['lock-closed-outline', t('privacySettings'), () => { setPv({ visibility: wave.visibility || 'everyone', allowComments: wave.allowComments, allowDownload: wave.allowDownload !== false }); setView('privacy'); }],
      ['pin-outline', wave.pinned ? t('unpinWave') : t('pinWave'), pin],
      ...(heard ? [['w-licence', t('sdItem'), () => close(() => router.push({ pathname: '/sound-dispute', params: { id: String(heard) } }))]] : []),
    ] as [any, string, () => void][] : [
      saveRow,
      sortRow,
      ...(wave.why?.length ? [['help-circle-outline', t('whyThisWave'), () => setView('why')] as [any, string, () => void]] : []),
      ['heart-dislike-outline', t('notInterested'), need(() => setView('less'))],
    ] as [any, string, () => void][]),
    ...(wave.kind !== 'photo' ? [['speedometer-outline', t('playbackSpeed') + (viewing.speed !== 1 ? ` ${viewing.speed}x` : ''), () => setView('speed')] as [any, string, () => void]] : []),
    ['play-skip-forward-outline', viewing.auto ? t('autoScrollOff') : t('autoScroll'), () => { setViewing({ auto: !viewing.auto }); close(); }],
    ...(wave.words?.length ? [['text-outline', t(showsWords(wave, viewing) ? 'wordsOff' : 'wordsOn'), () => { setWords(!showsWords(wave, viewing)); close(); }] as [any, string, () => void]] : []),
    ['scan-outline', t('clearDisplay'), () => { setViewing({ clear: true }); close(); }],
    ...(wave.mine ? [
      ['trash-outline', t('deleteWave'), () => {
        Alert.alert(t('deleteWave'), t('deleteWaveConfirm'), [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'default', onPress: () => {
          deleteWave(wave.id, account.token).then(() => { close(); onRemoved?.(wave.id); }, trouble);
        } }]);
      }, colors.red],
    ] as [any, string, () => void, string][] : [
      ['flag-outline', t('reportWave'), need(() => setView('report')), colors.red],
    ] as [any, string, () => void, string][]),
    ...fullMenu.items(full).map((x) => [x.icon, x.label, () => { if (x.icon === 'create-outline') close(x.onPress); else x.onPress(); }, ...(x.danger ? [colors.red] : [])] as [any, string, () => void, string?]),
  ];
  // Held: the few most asked for.
  const held: [any, string, () => void, string?][] = [
    ...(wave.mine ? [] : [['w-no-heart', t('notInterested'), need(() => setView('less'))] as [any, string, () => void]]),
    ...(canDownload ? [['w-download', saveWord, download] as [any, string, () => void]] : []),
    ...(wave.kind !== 'photo' ? [['w-speed', t('playbackSpeed') + (viewing.speed !== 1 ? ` ${viewing.speed}x` : ''), () => setView('speed')] as [any, string, () => void]] : []),
    ['w-frame', t('clearDisplay'), () => { setViewing({ clear: true }); close(); }],
    ...(track && !wave.state ? [['w-song', t('useThisSound'), need(() => { close(() => startWave(router.push, { sound: String(track) })); })] as [any, string, () => void]] : []),
    wave.mine ? ['w-more', t('moreOptions'), () => setView('rest')] : ['w-report', t('reportWave'), need(() => setView('report')), colors.red],
  ];
  const canRepost = !wave.mine && !wave.state && (!wave.visibility || wave.visibility === 'everyone') && !wave.noRepost;
  const story = apps.find((x) => x[0] === 'add-circle-outline');
  const quick: [any, string, () => void, boolean?][] = [
    ...(canRepost ? [['w-swap' as any, t(wave.reposted ? 'removeRepost' : 'repostWave'), need(() => { setRepost(wave, !wave.reposted, account.token).catch(trouble); close(); }), wave.reposted] as [any, string, () => void, boolean]] : []),
    ['w-link', apps[0][1], apps[0][2]],
    ...(story ? [['w-add-story', story[1], story[2]] as [any, string, () => void]] : []),
    ...(canDownload ? [[saving ? 'hourglass-outline' : 'w-download', saveWord, download] as [any, string, () => void]] : []),
    ['w-more', t('moreOptions'), () => setView('rest')],
  ];
  // What the page it came from has already shown isn't shown again under it.
  const seen = new Set((root === 'main' ? quick : root === 'hold' ? held : []).map((x) => x[1]));
  const once = <R extends [any, string, ...any[]]>(rows: R[]) => rows.filter((x) => !seen.has(x[1]));
  // Shown at once; put back, with the reason, if the server didn't take it.
  const set = (change: Partial<Pick<Wave, 'visibility' | 'allowComments' | 'allowDownload'>>) => {
    const was = { visibility: wave.visibility || 'everyone', allowComments: wave.allowComments, allowDownload: wave.allowDownload !== false };
    setPv((x) => ({ ...x, ...change } as typeof x));
    changeWave(wave, change, account.token).catch((e) => { const back = Object.fromEntries(Object.keys(change).map((k) => [k, (was as any)[k]])); setPv((x) => ({ ...x, ...back })); trouble(e); });
  };
  const report = async (reason: string) => {
    try { await api(`/api/app/w/waves/${wave.id}/report`, { method: 'POST', body: { reason }, token: account.token }); } catch (e) { trouble(e); return; }
    onRemoved?.(wave.id);
    // Someone else's rights: the owner can also send a full copyright request (handled faster).
    close(() => (reason === 'rights'
      ? Alert.alert(t('reportSent'), t('rightsFormHint'), [{ text: t('done'), style: 'cancel' }, { text: t('rightsForm'), onPress: () => Linking.openURL('https://lukahere.com/copyright.html') }])
      : toast(t('reportSent'))));
  };
  const tile = ([icon, label, go]: [any, string, () => void, string?]) => (
    <Press key={label} onPress={go} scaleTo={0.92} style={{ width: 70, alignItems: 'center', gap: 8 }}>
      <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.inSheet, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={24} /></View>
      <T weight="medium" size={12} numberOfLines={2} maxFontSizeMultiplier={1.2} style={{ textAlign: 'center', lineHeight: 15 }}>{label}</T>
    </Press>
  );
  // Not interested: this wave, or everything like it from now on (its maker, sound or a hashtag).
  const less = (kind?: 'person' | 'sound' | 'tag', key = '', label = '') => {
    toggle(wave.id, 'not-interested', true, account.token); dropWave(wave.id);
    if (kind) api('/api/app/w/less', { method: 'PUT', body: { kind, key, label }, token: account.token }).catch(() => {});
    onRemoved?.(wave.id); close(() => toast(t('lessDone')));
  };
  const song = wave.trackId ? catalog.byId(wave.trackId) : undefined;
  const reason = (w: string): [any, string] => {
    const [k, ...rest] = w.split(':'); const tag = rest.join(':'); const name = wave.author.name;
    return ({ follow: ['person-outline', t('whyFollow', { name })], tag: ['pricetag-outline', t('whyTag', { tag })], reposted: ['repeat-outline', t('whyReposted')], person: ['heart-outline', t('whyPerson', { name })], sound: ['musical-notes-outline', t('whySound')], topic: ['pricetag-outline', t('whyTopic', { tag })],
      searched: ['search-outline', t('whySearched', { q: tag })], alike: ['people-outline', t('whyAlike')], rising: ['trending-up-outline', t('whyRising')], new: ['sparkles-outline', t('whyNew')] } as Record<string, [any, string]>)[k] || ['flame-outline', t('whyPopular')];
  };
  const header = (title: string, back = true) => (
    <View style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 16, marginBottom: 8 }}>
      {back && root !== 'hold' ? <Press onPress={() => setView(root)} hitSlop={10} style={{ width: 28 }}><Icon name="chevron-back" size={24} flip /></Press> : <View style={{ width: 28 }} />}
      <T weight="bold" size={18} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{title}</T>
      <Press onPress={close} hitSlop={10} style={{ width: 28, alignItems: 'flex-end' }}><Icon name="close" size={22} /></Press>
    </View>
  );
  return (
    <Modal visible={shown} transparent animationType="none" onRequestClose={close} onDismiss={next.gone}>
      <GestureHandlerRootView style={{ flex: 1 }}>
      {stamping ? <StampedPhotos wave={stamping} onDone={stamped} /> : null}
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.35)' }, shade]}><Pressable style={{ flex: 1 }} onPress={close} /></Animated.View>
      {view === 'hold' ? (
        <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingTop: height * 0.14 }, shade]}>
          <View style={{ width: '69.5%', maxWidth: 320, borderRadius: 26, overflow: 'hidden', backgroundColor: colors.sheet }}>
            {held.map(([icon, label, go, color], i) => (
              <Press key={label} onPress={go} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 15, minHeight: 52, paddingHorizontal: 17, borderBottomWidth: i < held.length - 1 ? 0.5 : 0, borderBottomColor: 'rgba(255,255,255,0.09)' }}><Icon name={icon} size={24} color={color || colors.text} /><T weight="medium" size={16.5} numberOfLines={1} style={{ flex: 1, textAlign: rtl ? 'right' : 'left', color: color || colors.text }}>{label}</T></Press>
            ))}
          </View>
        </Animated.View>
      ) : (
      <KeyboardAvoidingView pointerEvents="box-none" behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', paddingHorizontal: FLOAT.side, paddingBottom: Math.max(FLOAT.foot, insets.bottom) }}>
      <GestureDetector gesture={drag}>
      <Animated.View style={[{ width: '100%', maxWidth: 520, alignSelf: 'center', overflow: 'hidden', borderRadius: FLOAT.round, backgroundColor: FLOAT.ground, paddingTop: view === 'main' ? 20 : 10, paddingBottom: 14 }, style]}>
        {view === 'main' ? null : <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.25)', marginBottom: 12 }} />}
        {view === 'privacy' ? (
          <View style={{ paddingHorizontal: 16, gap: 12 }}>
            {header(t('privacySettings'))}
            <View style={{ borderRadius: 22, backgroundColor: colors.inSheet, paddingHorizontal: 16, paddingVertical: 6 }}>
              <T weight="bold" size={15} style={{ paddingTop: 10 }}>{t('whoCanWatchThis')}</T>
              <VisibilityChoices value={pv.visibility} onPick={(v) => set({ visibility: v })} />
            </View>
            <View style={{ borderRadius: 22, backgroundColor: colors.inSheet, paddingHorizontal: 16 }}>
              {([[t('allowComments'), '', pv.allowComments, (v: boolean) => set({ allowComments: v })],
                [t('waveDownloads'), t('waveDownloadsHint'), pv.allowDownload, (v: boolean) => set({ allowDownload: v })]] as const).map(([label, hint, on, change]) => (
                <View key={label} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 14 }}>
                  <View style={{ flex: 1, gap: 2 }}><T weight="medium" size={15}>{label}</T>{hint ? <T muted size={12}>{hint}</T> : null}</View>
                  <Switch value={on} onValueChange={change} />
                </View>
              ))}
            </View>
          </View>
        ) : view === 'report' ? (
          <View style={{ paddingHorizontal: 16 }}>
            {header(t('reportWhat'))}
            {[['spam', t('reportSpam')], ['abuse', t('reportAbuse')], ['nudity', t('reportNudity')], ['violence', t('reportViolence')], ['rights', t('reportRights')], ['other', t('reportOther')]].map(([k, label]) => (
              <Press key={k} onPress={() => report(k)} style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: 0.5, borderBottomColor: colors.line }}>
                <T size={15}>{label}</T><Icon name="chevron-forward" flip size={16} color={colors.muted} />
              </Press>
            ))}
          </View>
        ) : view === 'less' ? (
          <View style={{ paddingHorizontal: 16 }}>
            {header(t('notInterested'))}
            {([['eye-off-outline', t('lessWave'), () => less()], ['person-remove-outline', t('lessPerson', { name: wave.author.name }), () => less('person', wave.author.artistId ? 'a' + wave.author.artistId : 'p' + wave.author.id, wave.author.name)],
              ...(song ? [['musical-notes-outline', t('lessSound'), () => less('sound', String(song.id), song.title)]] : []),
              ...(wave.tags || []).slice(0, 3).map((x) => ['pricetag-outline', t('lessTag', { tag: x }), () => less('tag', x, x)])] as [any, string, () => void][]).map(([icon, label, go], i) => (
              <Animated.View key={label} entering={arrive(i)}><Press onPress={go} style={{ flexDirection: dir, alignItems: 'center', gap: 14, minHeight: 50 }}><Icon name={icon} size={21} /><T weight="medium" size={15} numberOfLines={1} style={{ flex: 1, textAlign: rtl ? 'right' : 'left' }}>{label}</T></Press></Animated.View>
            ))}
          </View>
        ) : view === 'why' ? (
          <View style={{ paddingHorizontal: 16, paddingBottom: 6 }}>
            {header(t('whyThisWave'))}
            {(wave.why || []).map((w, i) => { const [icon, line] = reason(w); return (
              <Animated.View key={w} entering={arrive(i)} style={{ flexDirection: dir, alignItems: 'center', gap: 14, paddingVertical: 12 }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.inSheet, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={20} /></View>
                <T weight="medium" size={15} style={{ flex: 1, textAlign: rtl ? 'right' : 'left' }}>{line}</T>
              </Animated.View>
            ); })}
            <T muted size={13} style={{ marginVertical: 8, textAlign: rtl ? 'right' : 'left' }}>{t('whyHint')}</T>
          </View>
        ) : view === 'speed' ? (
          <View style={{ paddingHorizontal: 16 }}>
            {header(t('playbackSpeed'))}
            <View style={{ flexDirection: dir, gap: 8, paddingVertical: 10 }}>
              {[0.5, 0.75, 1, 1.5, 2].map((v) => (
                <Press key={v} onPress={() => { setViewing({ speed: v }); close(); }} style={{ flex: 1, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: viewing.speed === v ? colors.solid : colors.inSheet }}>
                  <T weight="bold" style={{ color: viewing.speed === v ? colors.solidText : colors.text }}>{v}x</T>
                </Press>
              ))}
            </View>
          </View>
        ) : view === 'rest' ? (
          <ScrollView ref={rowsRef} bounces={false} overScrollMode="never" scrollEventThrottle={16} onScroll={(e: any) => { down.value = e.nativeEvent.contentOffset.y; }} showsVerticalScrollIndicator={false} style={{ maxHeight: height * 0.66 }}>
            <RowScroll contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 10, flexDirection: dir, minHeight: 90 }}>{once(apps).map(tile)}</RowScroll>
            {once(actions).map(([icon, label, go, color]) => (
              <Press key={label} onPress={go} style={{ flexDirection: dir, alignItems: 'center', gap: 15, minHeight: 52, paddingHorizontal: 22 }}><Icon name={icon} size={24} color={color || colors.text} /><T weight="medium" size={16.5} numberOfLines={1} style={{ flex: 1, textAlign: rtl ? 'right' : 'left', color: color || colors.text }}>{label}</T></Press>
            ))}
          </ScrollView>
        ) : (
          <>
            {/* Being checked: it can't be sent to people here yet; they come by themselves once it passes. */}
            {wave.state === 'checking' ? null : <SendPick key={wave.id} body={link} onSent={counted} onDone={shut} />}
            <View style={{ flexDirection: dir, gap: 8, paddingHorizontal: 14, marginTop: wave.state === 'checking' || !account.token ? 0 : 12 }}>
              {quick.map(([icon, label, go, on]) => <Press key={label} haptic onPress={go} scaleTo={0.95} accessibilityLabel={label} accessibilityState={{ selected: Boolean(on) }} style={{ flex: 1, height: 54, borderRadius: 27, backgroundColor: on ? colors.solid : colors.inSheet, alignItems: 'center', justifyContent: 'center' }}>{icon === 'w-swap' ? <Image source={require('../../assets/repost.png')} tintColor={on ? colors.solidText : colors.text} style={{ width: 27, height: 27 }} /> : <Icon name={icon} size={25} />}</Press>)}
            </View>
          </>
        )}
      </Animated.View>
      </GestureDetector>
      </KeyboardAvoidingView>
      )}
      {fullMenu.sheet}
      <ToastHost />
      </GestureHandlerRootView>
    </Modal>
  );
}
