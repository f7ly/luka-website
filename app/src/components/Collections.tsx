// Collections: saved waves sorted into folders, like TikTok's Favorites. Here: the sheet to put a wave in
// one (or make a new one), and the grid of folders on your profile's Saved tab.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, TextInput, View } from 'react-native';
import { Switch } from './Switch';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { Panel } from './Panel';
import { MainButton } from './kit';
import { patchWave, type Collection, type Wave } from '../lib/waves';
import { useFresh } from '../lib/fresh';
import { Icon, Press, T } from './ui';
import { toast, ToastHost } from './WaveSheets';

/** Four covers in a square (one big when there's one). */
export function CollectionCover({ covers, size, radius = 8 }: { covers: string[]; size: number; radius?: number }) {
  const { colors } = useSettings();
  const four = covers.length >= 4;
  return (
    <View style={{ width: size, height: size, borderRadius: radius, overflow: 'hidden', backgroundColor: colors.raised, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center' }}>
      {covers.length ? covers.slice(0, four ? 4 : 1).map((u, i) => <Image key={i} source={{ uri: u }} style={{ width: four ? '50%' : '100%', height: four ? '50%' : '100%' }} contentFit="cover" />) : <Icon name="bookmark-outline" size={size * 0.3} color={colors.muted} />}
    </View>
  );
}

/** Naming a collection (a new one, or an old one again). */
export function CollectionForm({ open, onClose, start, onSave }: { open: boolean; onClose: () => void; start?: { name: string; public: boolean }; onSave: (v: { name: string; public: boolean }) => Promise<void> }) {
  const { t, colors, font, rtl } = useSettings();
  const [name, setName] = useState(''); const [open2, setOpen2] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setName(start?.name || ''); setOpen2(Boolean(start?.public)); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => { if (!name.trim() || busy) return; setBusy(true); try { await onSave({ name: name.trim(), public: open2 }); onClose(); } catch (problem: any) { toast(problem?.message || t('somethingWrong')); } setBusy(false); };
  return (
    <Panel open={open} onClose={onClose} over={open ? <ToastHost /> : null}>
        <View style={{ paddingHorizontal: 18, gap: 16 }}>
          <T weight="bold" size={18} style={{ textAlign: 'center' }}>{start ? t('editCollection') : t('newCollection')}</T>
          <View style={{ gap: 6 }}>
            <TextInput autoFocus value={name} onChangeText={setName} maxLength={30} placeholder={t('collectionName')} placeholderTextColor={colors.faint} onSubmitEditing={save} returnKeyType="done"
              style={{ height: 48, borderRadius: 24, backgroundColor: colors.raised, paddingHorizontal: 18, color: colors.text, ...font.medium, fontSize: 16, textAlign: rtl ? 'right' : 'left', outlineStyle: 'none' } as any} />
            <T muted size={12} style={{ textAlign: rtl ? 'left' : 'right' }}>{name.length}/30</T>
          </View>
          <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}><T weight="medium" size={15}>{t('publicCollection')}</T><T muted size={12}>{t('publicCollectionHint')}</T></View>
            <Switch value={open2} onValueChange={setOpen2} />
          </View>
          <MainButton label={t('save')} onPress={save} busy={busy} disabled={!name.trim()} />
        </View>
    </Panel>
  );
}

/** Which collections a wave is in: tap one to add it or take it out. */
export function CollectionPicker({ wave: now, onClose }: { wave: Wave | null; onClose: () => void }) {
  const last = useRef(now); if (now) last.current = now; const wave = last.current; // (it stays while the sheet slides away)
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const [list, setList] = useState<Collection[] | null>(null);
  const [making, setMaking] = useState(false);
  const load = () => { if (wave) api<{ collections: Collection[] }>('/api/app/w/collections?wave=' + wave.id, { token: account.token }).then((r) => setList(r.collections)).catch(() => setList((l) => l || [])); };
  useEffect(() => { if (now) { setList(null); load(); } }, [now?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!wave) return null;
  const saved = () => { if (!wave.saved) patchWave(wave.id, { saved: true, saves: wave.saves + 1 }); };
  const flip = (c: Collection) => {
    const on = !c.has;
    setList((l) => (l || []).map((x) => (x.id === c.id ? { ...x, has: on, count: Math.max(0, x.count + (on ? 1 : -1)) } : x)));
    if (on) saved();
    api(`/api/app/w/collections/${c.id}/items/${wave.id}`, { method: on ? 'POST' : 'DELETE', token: account.token }).then(() => { if (on) toast(t('addedToCollection', { name: c.name })); }).catch(load);
  };
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <Panel open={Boolean(now)} onClose={onClose} over={<>
      <CollectionForm open={making} onClose={() => setMaking(false)} onSave={async (v) => { await api('/api/app/w/collections', { method: 'POST', body: { ...v, waves: [wave.id] }, token: account.token }); saved(); load(); }} />
      <ToastHost />
    </>} head={<T weight="bold" size={18} style={{ textAlign: 'center', paddingTop: 13, paddingBottom: 10 }}>{t('addToCollection')}</T>}>
        <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 18 }}>
          <Press onPress={() => setMaking(true)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
            <View style={{ width: 52, height: 52, borderRadius: 8, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={26} /></View>
            <T weight="bold" size={15}>{t('newCollection')}</T>
          </Press>
          {!list ? <ActivityIndicator color={colors.muted} style={{ marginVertical: 18 }} /> : list.map((c) => (
            <Press key={c.id} onPress={() => flip(c)} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
              <CollectionCover covers={c.covers} size={52} />
              <View style={{ flex: 1, gap: 2 }}><T weight="bold" size={15} numberOfLines={1}>{c.name}</T><T muted size={12}>{t('nWavesWord', { n: c.count })}{c.public ? '' : ' · ' + t('onlyMe')}</T></View>
              <Icon name={c.has ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={c.has ? colors.brandInk : colors.faint} />
            </Press>
          ))}
        </ScrollView>
    </Panel>
  );
}

/** Your folders, two across, with + for a new one. */
export function CollectionGrid({ width }: { width: number }) {
  const { t, colors } = useSettings();
  const account = useAccount();
  const [list, setList] = useState<Collection[] | null>(null);
  const [making, setMaking] = useState(false);
  const load = () => api<{ collections: Collection[] }>('/api/app/w/collections', { token: account.token }).then((r) => setList(r.collections)).catch(() => setList((l) => l || []));
  useFresh(load, { every: 60 });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const size = (width - 16 * 2 - 12) / 2;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 16 }}>
      <Press onPress={() => setMaking(true)} style={{ width: size, gap: 6 }}>
        <View style={{ width: size, height: size, borderRadius: 10, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={40} color={colors.muted} /></View>
        <T weight="bold" size={14}>{t('newCollection')}</T>
      </Press>
      {(list || []).map((c) => (
        <Press key={c.id} onPress={() => router.push({ pathname: '/wave-collection', params: { id: String(c.id), name: c.name } })} style={{ width: size, gap: 6 }}>
          <CollectionCover covers={c.covers} size={size} radius={10} />
          <View><T weight="bold" size={14} numberOfLines={1}>{c.name}</T><T muted size={12}>{t('nWavesWord', { n: c.count })}{c.public ? '' : ' · ' + t('onlyMe')}</T></View>
        </Press>
      ))}
      <CollectionForm open={making} onClose={() => setMaking(false)} onSave={async (v) => { await api('/api/app/w/collections', { method: 'POST', body: v, token: account.token }); load(); }} />
    </View>
  );
}
