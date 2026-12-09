// Pick the trdd a wave plays, like TikTok's sounds: Hot (most used in Waves lately), For You (your
// likes first), Saved, Recent (what you used), and search. Tap a row to hear it; tap Use to pick it.
// Only LuKa trdds can be picked, so every sound is one the artist agreed to.
import { useAudioPlayer } from 'expo-audio';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../lib/account';
import { peek } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { saveSound, short, soundsList, type Sounds } from '../lib/waves';
import { Cover, Icon, Press, T } from './ui';

type Tab = 'hot' | 'foryou' | 'saved' | 'recent';

export function SoundPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (track: Track) => void }) {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [tab, setTab] = useState<Tab>('foryou');
  const [q, setQ] = useState('');
  const [data, setData] = useState<Sounds | null>(peek<Sounds>('/api/app/w/sounds', account.token) || null);
  const [saved, setSaved] = useState<number[]>(data?.saved || []);
  const [hearing, setHearing] = useState<number | null>(null);
  const preview = useAudioPlayer(null);
  useEffect(() => {
    if (!open) { try { preview.pause(); } catch { /* gone */ } setHearing(null); return; }
    soundsList(account.token).then((r) => { setData(r); setSaved(r.saved); }).catch(() => setData((d) => d || { hot: [], saved: [], recent: [], counts: {} }));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const usable = useMemo(() => catalog.tracks.filter((x) => x.audioUrl && x.kind !== 'video'), [catalog.tracks]);
  const byIds = (ids: number[]) => ids.map((id) => catalog.byId(id)).filter((x): x is Track => Boolean(x && x.audioUrl));
  const rows: Track[] = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (needle) return usable.filter((x) => (x.title + ' ' + catalog.artistOf(x).name).toLowerCase().includes(needle)).slice(0, 80);
    if (tab === 'hot') return data?.hot.length ? byIds(data.hot) : usable.slice(0, 40);
    if (tab === 'saved') return byIds(saved);
    if (tab === 'recent') return byIds(data?.recent || []);
    const liked = byIds(account.likes || []);
    const seen = new Set(liked.map((x) => x.id));
    return [...liked, ...usable.filter((x) => !seen.has(x.id))].slice(0, 80);
  }, [q, tab, data, saved, usable, account.likes]); // eslint-disable-line react-hooks/exhaustive-deps
  const hear = (x: Track) => {
    try {
      if (hearing === x.id) { preview.pause(); setHearing(null); return; }
      preview.replace({ uri: x.audioUrl });
      preview.play();
      setHearing(x.id);
    } catch { /* gone */ }
  };
  const toggleSave = (x: Track) => {
    if (!account.token) return;
    const on = !saved.includes(x.id);
    setSaved((s) => (on ? [x.id, ...s] : s.filter((y) => y !== x.id)));
    saveSound(x.id, on, account.token);
  };
  const tabs: [Tab, string][] = [['hot', t('soundsHot')], ['foryou', t('forYou')], ['saved', t('soundsSaved')], ['recent', t('soundsRecent')]];
  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={{ flex: 1 }} onPress={onClose} />
      <View style={{ height: '64%', backgroundColor: colors.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' }}>
        <View style={{ alignItems: 'center', paddingTop: 8 }}><View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: colors.faint }} /></View>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 10, padding: 14 }}>
          <View style={{ flex: 1, flexDirection: dir, alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 12, borderRadius: 20, backgroundColor: colors.raised }}>
            <Icon name="search" size={17} color={colors.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder={t('searchSounds')} placeholderTextColor={colors.faint}
              style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 15, writingDirection: 'auto', outlineStyle: 'none' } as any} />
          </View>
          <Press onPress={onClose} hitSlop={8}><T weight="bold" size={15}>{t('cancel')}</T></Press>
        </View>
        {!q.trim() ? (
          <View style={{ flexDirection: dir, gap: 22, paddingHorizontal: 16, borderBottomWidth: 0.5, borderBottomColor: colors.line }}>
            {tabs.map(([k, label]) => (
              <Press key={k} onPress={() => setTab(k)} style={{ paddingVertical: 10, borderBottomWidth: 2.5, borderBottomColor: tab === k ? colors.text : 'transparent' }}>
                <T weight="bold" size={15} muted={tab !== k}>{label}{k === 'saved' && saved.length ? ' ' + saved.length : ''}</T>
              </Press>
            ))}
          </View>
        ) : null}
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
          {!data && tab === 'hot' ? <ActivityIndicator color={colors.muted} style={{ marginTop: 24 }} /> : !rows.length ? (
            <T muted style={{ textAlign: 'center', marginTop: 30, paddingHorizontal: 30 }}>{tab === 'saved' ? t('noSavedSounds') : t('nothingYet')}</T>
          ) : rows.map((x) => {
            const on = hearing === x.id;
            const count = Number(data?.counts?.[String(x.id)] || 0);
            return (
              <Press key={x.id} onPress={() => hear(x)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: on ? colors.raised : 'transparent' }}>
                <View>
                  <Cover uri={x.cover} size={54} radius={8} />
                  <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={on ? 'pause' : 'play'} size={20} color="#fff" />
                  </View>
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <T weight="bold" size={15} numberOfLines={1} style={on ? { color: '#fe2c55' } : undefined}>{x.title}</T>
                  <T muted size={12} numberOfLines={1}>{catalog.artistOf(x).name}{count ? ' · ' + short(count) + ' ' + t('wavesWord') : ''}</T>
                </View>
                <Press onPress={() => toggleSave(x)} hitSlop={8}><Icon name={saved.includes(x.id) ? 'bookmark' : 'bookmark-outline'} size={22} color={saved.includes(x.id) ? '#facd00' : colors.text} /></Press>
                {on ? (
                  // Like TikTok: the scissors on the playing sound take it (then pick where it starts).
                  <Press onPress={() => { try { preview.pause(); } catch { /* gone */ } setHearing(null); onPick(x); }} hitSlop={8} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="cut-outline" size={18} color="#fff" />
                  </Press>
                ) : null}
              </Press>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}
