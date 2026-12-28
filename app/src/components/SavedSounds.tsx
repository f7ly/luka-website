// The sounds you saved, on your profile's Saved tab: a tap on the picture plays it there, the name opens its page,
// and the camera makes a wave with it.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAccount } from '../lib/account';
import { peek } from '../lib/api';
import { useCatalog, type Track } from '../lib/catalog';
import { useFresh } from '../lib/fresh';
import { useHear } from '../lib/hear';
import { originalOf } from '../lib/originals';
import { useSettings } from '../lib/settings';
import { useLengths } from '../lib/soundLengths';
import { startWave } from '../lib/waveDraft';
import { clock, knowSounds, soundsList, type Sounds } from '../lib/waves';
import { apart } from '../lib/words';
import { Icon, Press, T } from './ui';

const FACE = 64; const FIRST = 14;

export function SavedSounds() {
  const { t, colors, rtl } = useSettings(); const account = useAccount(); const catalog = useCatalog(); const hear = useHear();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = rtl ? 'right' as const : 'left' as const;
  const [data, setData] = useState<Sounds | null>(() => knowSounds(peek<Sounds>('/api/app/w/sounds', account.token)) || null);
  const load = () => soundsList(account.token).then(setData);
  useEffect(() => {
    let on = true; let timer: any;
    const ask = () => load().catch(() => { if (on) timer = setTimeout(ask, 4000); });
    ask(); return () => { on = false; clearTimeout(timer); };
  }, [account.token]); // eslint-disable-line react-hooks/exhaustive-deps
  useFresh(() => load().catch(() => {}));
  // A long list fills in once the tab has slid in.
  const [all, setAll] = useState(false); useEffect(() => { const id = setTimeout(() => setAll(true), 360); return () => clearTimeout(id); }, []);
  const sounds = (data?.saved || []).map((id) => catalog.byId(id)).filter((x): x is Track => Boolean(x && x.audioUrl));
  const lengths = useLengths(sounds);
  if (!data || (!sounds.length && data.saved.length > 0 && catalog.loading)) return <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} />;
  if (!sounds.length) return <T muted style={{ textAlign: 'center', marginTop: 40, paddingHorizontal: 30 }}>{t('noSavedSounds')}</T>;
  return (
    <View style={{ paddingBottom: 12 }}>
      {(all ? sounds : sounds.slice(0, FIRST)).map((x) => {
        const own = originalOf(x.id); const state = hear.stateOf(x.id); const on = Boolean(state) && state !== 'paused';
        const title = own ? t('originalSound') : x.title; const by = own ? x.title : catalog.artistOf(x).name.split(' | ').map(apart).join(' | ');
        const time = own ? own.seconds : Number(lengths[String(x.id)]) || 0;
        return (
          <View key={x.id} style={{ flexDirection: dir, alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingVertical: 8 }}>
            <Press song onPress={() => hear.toggle(x)} scaleTo={0.95} accessibilityLabel={t(on ? 'pause' : 'play') + ' ' + title} style={{ width: FACE, height: FACE, borderRadius: own ? FACE / 2 : 14, overflow: 'hidden', backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
              {x.cover ? <Image source={{ uri: x.cover }} style={{ position: 'absolute', width: FACE, height: FACE }} contentFit="cover" /> : null}
              <View style={{ position: 'absolute', width: FACE, height: FACE, backgroundColor: 'rgba(0,0,0,0.22)' }} />
              {state === 'loading' ? <ActivityIndicator color="#fff" /> : <Icon name={on ? 'pause' : 'play'} size={24} color="#fff" />}
            </Press>
            <Press onPress={() => router.push({ pathname: '/sound', params: { id: String(x.id) } })} scaleTo={0.99} accessibilityLabel={title + ', ' + by} style={{ flex: 1, minWidth: 0, gap: 1 }}>
              <T weight="bold" size={16} numberOfLines={1} style={{ textAlign: side }}>{title}</T>
              <T muted size={14} numberOfLines={1} style={{ textAlign: side }}>{by}</T>
              {time ? <T muted size={13} style={{ textAlign: side }}>{clock(time)}</T> : null}
            </Press>
            {own && !own.open ? null : <Press onPress={() => { hear.stop(); startWave(router.push, { sound: String(x.id) }); }} hitSlop={8} scaleTo={0.9} accessibilityLabel={t('useSoundWord')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-video" size={26} /></Press>}
          </View>
        );
      })}
    </View>
  );
}
