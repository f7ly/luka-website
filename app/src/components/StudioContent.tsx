// LuKa Studio › Content: every song, found by name, narrowed (releases, trdd, hidden, on a date, missing
// something) and ordered. "⋯" opens a song's menu; holding one starts choosing many to change together.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Share, TextInput, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { ink } from '../lib/themes';
import { useSongJobs } from '../lib/songUpload';
import type { StudioTrack } from '../app/studio';
import { SongProgress } from './SongProgress';
import { Chips } from './StudioNumbers';
import { MenuSheet, toast, type MenuItem } from './WaveSheets';
import { whenLabel } from './WhenPicker';
import { Icon, Press, T } from './ui';

type Show = 'all' | 'releases' | 'frequencies' | 'out' | 'hidden' | 'dated' | 'needs';
type Order = 'new' | 'old' | 'top' | 'month' | 'likes' | 'title';
export const soundOf = (x: StudioTrack) => x.hasFile || x.fromYoutube;
const dated = (x: StudioTrack) => Boolean(x.publishAt && Date.parse(x.publishAt) > Date.now());
export const needs = (x: StudioTrack) => !soundOf(x) || !x.artwork;
const short = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : n.toLocaleString('en-US'));

export function StudioContent({ tracks, reload, add, first }: { tracks: StudioTrack[] | null; reload: () => void; add: () => void; /** Opened from "needs you" on the first page. */ first?: Show }) {
  const { t, colors, font, rtl, lang } = useSettings();
  const { token } = useAccount(); const jobs = useSongJobs();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const [show, setShow] = useState<Show>(first || 'all'); const [order, setOrder] = useState<Order>('new');
  const [q, setQ] = useState(''); const [menu, setMenu] = useState<StudioTrack | 'order' | 'many' | null>(null); const [last, setLast] = useState<StudioTrack | null>(null);
  const [chosen, setChosen] = useState<Set<number> | null>(null); const [busy, setBusy] = useState(false); const [n, setN] = useState(40);
  if (!tracks) return <ActivityIndicator color={colors.muted} style={{ marginTop: 30 }} />;

  const tests: Record<Show, (x: StudioTrack) => boolean> = { all: () => true, releases: (x) => x.release, frequencies: (x) => !x.release, out: (x) => x.published && !dated(x), hidden: (x) => !x.published, dated, needs };
  const names: Record<Show, any> = { all: 'all', releases: 'studioReleases', frequencies: 'frequencies', out: 'songsOut', hidden: 'studioHidden', dated: 'songsDated', needs: 'songsNeed' };
  const kinds = (Object.keys(tests) as Show[]).map((k) => [k, tracks.filter(tests[k]).length] as const).filter(([k, c]) => k === 'all' || c || k === show);
  const word = q.trim().toLowerCase();
  const sorts: Record<Order, (a: StudioTrack, b: StudioTrack) => number> = {
    new: (a, b) => (b.released || '').localeCompare(a.released || ''), old: (a, b) => (a.released || '').localeCompare(b.released || ''), top: (a, b) => b.listens - a.listens,
    month: (a, b) => b.listens28 - a.listens28, likes: (a, b) => b.likes - a.likes, title: (a, b) => a.title.localeCompare(b.title, 'ar'),
  };
  const orders: Record<Order, any> = { new: 'sortNew', old: 'sortOldest', top: 'mostPlayedEver', month: 'studioTop', likes: 'sortLikes', title: 'sortTitle' };
  const list = tracks.filter((x) => tests[show](x) && (!word || x.title.toLowerCase().includes(word))).sort(sorts[order]);

  const change = async (ids: number[], act: 'show' | 'hide' | 'release' | 'frequency' | 'delete') => {
    setBusy(true);
    try {
      const r = await api<{ done: number; left: number }>('/api/app/x/studio/many', { method: 'POST', body: { ids, do: act }, token });
      toast(r.left ? t(act === 'show' ? 'someNoSound' : 'someFromYoutube', { n: r.done, left: r.left }) : t('songsChanged', { n: r.done })); setChosen(null); reload();
    } catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); } finally { setBusy(false); }
  };
  const drop = (ids: number[], title: string) => Alert.alert(title, t(ids.length > 1 ? 'deleteManyAsk' : 'studioDeleteAsk', { n: ids.length }), [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'destructive', onPress: () => change(ids, 'delete') }]);
  const songMenu = (x: StudioTrack): MenuItem[] => [
    { icon: 'create-outline', label: t('editSong'), onPress: () => router.push({ pathname: '/studio-track', params: { id: String(x.id) } }) },
    { icon: 'options-outline', label: t('songDetails'), hint: t('songDetailsHint'), onPress: () => router.push({ pathname: '/edit-track', params: { id: String(x.id) } }) },
    ...(soundOf(x) ? [{ icon: x.published ? 'eye-off-outline' : 'eye-outline', label: t(x.published ? 'studioHide' : 'studioShow'), onPress: () => change([x.id], x.published ? 'hide' : 'show') }] : []),
    { icon: 'swap-horizontal', label: t(x.release ? 'toFrequency' : 'toRelease'), onPress: () => change([x.id], x.release ? 'frequency' : 'release') },
    ...(x.published && !dated(x) ? [
      { icon: 'open-outline', label: t('seeInApp'), onPress: () => router.push(`/track/${x.id}` as any) },
      { icon: 'share-outline', label: t('share'), onPress: () => { Share.share({ message: `https://app.lukahere.com/s/${x.id}` }).catch(() => {}); } }] : []),
    { icon: 'checkmark-circle-outline', label: t('chooseMany'), onPress: () => setChosen(new Set([x.id])) },
    ...(!x.fromYoutube ? [{ icon: 'trash-outline', label: t('delete'), danger: true, onPress: () => drop([x.id], x.title) }] : []),
  ];
  const ids = [...(chosen || [])];
  const manyMenu: MenuItem[] = [
    { icon: 'eye-outline', label: t('studioShow'), onPress: () => change(ids, 'show') }, { icon: 'eye-off-outline', label: t('studioHide'), onPress: () => change(ids, 'hide') },
    { icon: 'disc-outline', label: t('toRelease'), onPress: () => change(ids, 'release') }, { icon: 'radio-outline', label: t('toFrequency'), onPress: () => change(ids, 'frequency') },
    { icon: 'trash-outline', label: t('delete'), danger: true, onPress: () => drop(ids, t('chosenN', { n: ids.length })) },
  ];
  const tap = (x: StudioTrack) => {
    if (!chosen) { router.push({ pathname: '/studio-track', params: { id: String(x.id) } }); return; }
    const next = new Set(chosen); if (next.has(x.id)) next.delete(x.id); else next.add(x.id); setChosen(next.size ? next : null);
  };
  const day = (iso: string) => { try { return new Date(iso).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };
  const state = (x: StudioTrack): [string, string] => (x.fileState === 'processing' ? [t('songNearly'), '#f08c2e'] : !soundOf(x) ? [t('studioNoFile'), '#e5484d'] : !x.published ? [t('studioHidden'), colors.muted] : dated(x) ? [whenLabel(x.publishAt!, lang), '#3b82f6'] : x.isPrivate ? [t('privateTrack'), colors.muted] : [day(x.released), '']);

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: dir, gap: 10 }}>
        <View style={{ flex: 1, height: 42, borderRadius: 21, backgroundColor: colors.raised, flexDirection: dir, alignItems: 'center', paddingHorizontal: 14, gap: 8 }}>
          <Icon name="search" size={17} color={colors.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder={t('findSong', { n: tracks.length })} placeholderTextColor={colors.muted} style={[{ flex: 1, height: 42, color: colors.text, fontFamily: font.medium, fontSize: 15 }, side]} />
          {q ? <Press onPress={() => setQ('')} hitSlop={10}><Icon name="close-circle" size={18} color={colors.muted} /></Press> : null}
        </View>
        <Press onPress={() => setMenu('order')} accessibilityLabel={t('sortBy')} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="swap-vertical" size={20} /></Press>
      </View>
      <Chips items={kinds.map(([k, c]) => [k, `${t(names[k])} ${c}`] as [Show, string])} value={show} onPick={(k) => { setShow(k); setN(40); }} />
      {chosen ? (
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 16, height: 48, paddingHorizontal: 16, borderRadius: 24, backgroundColor: colors.solid }}>
          <Press onPress={() => setChosen(null)} hitSlop={10} accessibilityLabel={t('cancel')}><Icon name="close" size={20} color={colors.solidText} /></Press>
          <T weight="bold" size={15} style={[{ flex: 1, color: colors.solidText }, side]}>{t('chosenN', { n: chosen.size })}</T>
          <Press onPress={() => setChosen(new Set(list.map((x) => x.id)))} hitSlop={8}><T weight="bold" size={14} style={{ color: colors.solidText }}>{t('all')}</T></Press>
          {busy ? <ActivityIndicator color={colors.solidText} /> : <Press onPress={() => setMenu('many')} hitSlop={10} accessibilityLabel={t('changeThem')}><Icon name="ellipsis-horizontal-circle" size={24} color={colors.solidText} /></Press>}
        </View>
      ) : null}

      {!list.length ? (
        <View style={{ alignItems: 'center', gap: 14, paddingVertical: 40 }}>
          <T muted size={15} style={{ textAlign: 'center' }}>{t(tracks.length ? 'noSongLikeIt' : 'noSongsYet')}</T>
          {tracks.length ? null : <Press onPress={add} style={{ height: 44, paddingHorizontal: 24, borderRadius: 22, backgroundColor: colors.solid, justifyContent: 'center' }}><T weight="bold" size={15} style={{ color: colors.solidText }}>{t('studioAdd')}</T></Press>}
        </View>
      ) : list.slice(0, n).map((x) => {
        const [said, tone] = state(x); const color = tone && ink(colors, tone); const on = chosen?.has(x.id);
        return (
          <View key={x.id} style={{ gap: 10 }}>
            <Press onPress={() => tap(x)} onLongPress={() => setChosen(new Set([...(chosen || []), x.id]))} scaleTo={0.985} accessibilityState={{ selected: Boolean(on) }} style={{ flexDirection: dir, alignItems: 'center', gap: 12 }}>
              {chosen ? <Icon name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? colors.text : colors.muted} /> : null}
              {x.artwork ? <Image source={{ uri: x.artwork }} style={{ width: 58, height: 58, borderRadius: 8, backgroundColor: colors.raised }} contentFit="cover" /> : <View style={{ width: 58, height: 58, borderRadius: 8, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="image-outline" size={22} color={colors.muted} /></View>}
              <View style={{ flex: 1, gap: 3 }}>
                <T weight="bold" size={15} numberOfLines={1} style={side}>{x.title}</T>
                <T muted size={12} numberOfLines={1} style={[side, color ? { color } : null]}>{said}</T>
                <View style={{ flexDirection: dir, alignItems: 'center', gap: 12 }}>
                  <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><Icon name="play" size={11} color={colors.muted} /><T muted size={12}>{short(x.listens)}</T></View>
                  <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><Icon name="heart" size={12} color={colors.muted} /><T muted size={12}>{short(x.likes)}</T></View>
                </View>
              </View>
              {chosen ? null : <Press onPress={() => { setLast(x); setMenu(x); }} hitSlop={12} accessibilityLabel={t('changeThem')} style={{ padding: 4 }}><Icon name="ellipsis-horizontal" size={20} color={colors.muted} /></Press>}
            </Press>
            {jobs[x.id] ? <View style={{ borderRadius: 14, backgroundColor: colors.raised, padding: 12 }}><SongProgress job={jobs[x.id]} small /></View> : null}
          </View>
        );
      })}
      {list.length > n ? <Press onPress={() => setN(n + 60)} style={{ alignSelf: 'center', height: 40, paddingHorizontal: 22, borderRadius: 20, backgroundColor: colors.raised, justifyContent: 'center' }}><T weight="bold" size={14}>{t('showMoreN', { n: list.length - n })}</T></Press> : null}
      <MenuSheet open={menu === 'order'} onClose={() => setMenu(null)} title={t('sortBy')} items={(Object.keys(orders) as Order[]).map((k) => ({ label: t(orders[k]), on: order === k, onPress: () => setOrder(k) }))} />
      <MenuSheet open={menu === 'many'} onClose={() => setMenu(null)} title={t('chosenN', { n: ids.length })} items={manyMenu} />
      <MenuSheet open={Boolean(menu && typeof menu === 'object')} onClose={() => setMenu(null)} title={last?.title} items={last ? songMenu(last) : []} />
    </View>
  );
}
