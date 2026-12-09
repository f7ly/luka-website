// LuKa Waves tab: Following | For You at the top like TikTok, the feed under it, and + to post.
// The song playing in the app stops while you watch, and picks up from the same place after.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Press, T, GlassIcon } from '../../components/ui';
import { WaveFeed } from '../../components/WaveFeed';
import { UploadCard } from '../../components/UploadCard';
import { useAccount } from '../../lib/account';
import { warm } from '../../lib/api';
import { feedKept } from '../../lib/waves';
import { usePlayer } from '../../lib/player';
import { useSettings } from '../../lib/settings';
import { feed, useViewing, type Wave } from '../../lib/waves';
import { startWave } from '../../lib/waveDraft';

type Tab = 'foryou' | 'following';
const kept = feedKept;

export default function WavesTab() {
  const { t } = useSettings();
  const account = useAccount();
  // Your profile opens straight away: an account that runs an artist page is that page.
  const myProfile = account.listener?.artist ? { kind: 'artist', id: String(account.listener.artist.id) } : { kind: 'person', id: String(account.listener?.id) };
  useEffect(() => { if (account.token && account.listener) warm(`/api/app/w/profile/${myProfile.kind}/${Number(myProfile.id)}`, account.token); }, [account.token, myProfile.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const player = usePlayer();
  const { clear } = useViewing();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [tab, setTab] = useState<Tab>('foryou');
  const [lists, setLists] = useState<Record<Tab, Wave[]>>({ foryou: kept.foryou, following: kept.following });
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState(false);
  const [needSignIn, setNeedSignIn] = useState(false);
  const busy = useRef(false);
  const wasPlaying = useRef(false);

  useFocusEffect(useCallback(() => {
    setFocused(true);
    if (player.playing) { wasPlaying.current = true; player.toggle(); }
    return () => { setFocused(false); if (wasPlaying.current) { wasPlaying.current = false; player.toggle(); } };
  }, [player.playing])); // eslint-disable-line react-hooks/exhaustive-deps

  // More at the end, or a refresh (pull down, or tap the tab you're on): a refresh never waits for a
  // page that's still loading, skips what you've just seen so new waves come up (like TikTok), and
  // keeps the old list if nothing new comes back.
  const turn = useRef(0);
  const load = useCallback(async (which: Tab, more = false) => {
    if (more && busy.current) return;
    const mine = ++turn.current;
    busy.current = true; setLoading(true);
    try {
      const have = kept[which];
      const r = await feed(which, account.token, which === 'following' ? { before: more ? have[have.length - 1]?.at : undefined } : { skip: have.map((w) => w.id) });
      if (mine !== turn.current) return;
      setNeedSignIn(Boolean(r.signIn));
      if (more) {
        const seen = new Set(have.map((w) => w.id));
        kept[which] = [...have, ...r.waves.filter((w) => !seen.has(w.id))];
      } else if (r.waves.length || !have.length || which === 'following') kept[which] = r.waves;
      setLists((l) => ({ ...l, [which]: kept[which] }));
    } catch { /* stays as it was */ }
    finally { if (mine === turn.current) { busy.current = false; setLoading(false); } }
  }, [account.token]);
  useEffect(() => { if (!kept[tab].length) load(tab); }, [tab, account.token]); // eslint-disable-line react-hooks/exhaustive-deps

  const top = insets.top + 6;
  const bottomInset = insets.bottom + 64;
  const header = (which: Tab, label: string) => (
    <Press onPress={() => (tab === which ? load(which) : setTab(which))} hitSlop={8} style={{ alignItems: 'center', gap: 5 }}>
      <T weight="bold" size={17} style={{ color: tab === which ? '#fff' : 'rgba(255,255,255,0.6)', textShadowColor: 'rgba(0,0,0,0.4)', textShadowRadius: 3 }}>{label}</T>
      <View style={{ width: 26, height: 3, borderRadius: 2, backgroundColor: tab === which ? '#fff' : 'transparent' }} />
    </Press>
  );
  const remove = (id: number) => { kept[tab] = kept[tab].filter((w) => w.id !== id); setLists((l) => ({ ...l, [tab]: kept[tab] })); };
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <WaveFeed key={tab} waves={lists[tab]} height={height} focused={focused} loading={loading} bottomInset={bottomInset}
        onEnd={() => load(tab, true)} onRemoved={remove} onRefresh={() => load(tab)}
        empty={
          <View style={{ alignItems: 'center', gap: 12 }}>
            <T weight="bold" size={18} style={{ color: '#fff', textAlign: 'center' }}>{tab === 'following' ? (needSignIn ? t('signInForFollowing') : t('noFollowingWaves')) : t('noWavesYet')}</T>
            <Press onPress={() => (needSignIn ? router.push('/account') : startWave(router.push))} style={{ paddingHorizontal: 22, height: 44, borderRadius: 22, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' }}>
              <T weight="bold" size={15} style={{ color: '#fff' }}>{needSignIn ? t('signIn') : t('postWave')}</T>
            </Press>
          </View>
        } />
      <UploadCard top={top + 46} />
      {/* Clear display hides the top bar too. */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top, left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 22, display: clear ? 'none' : 'flex' }}>
        {header('following', t('followingTab'))}
        {header('foryou', t('forYou'))}
        {/* Your own Waves profile, top left. */}
        {account.listener ? (
          <Press onPress={() => router.push({ pathname: '/wave-profile', params: myProfile })}
            style={{ position: 'absolute', left: 14, top: -4, width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: '#fff', overflow: 'hidden' }}>
            <Avatar name={account.listener.artist ? account.listener.artist.name : account.listener.name} uri={(account.listener.artist ? account.listener.artist.avatar : account.listener.avatar) || undefined} size={33} />
          </Press>
        ) : null}
        {account.listener ? (
          <View style={{ position: 'absolute', left: 58, top: -4 }}>
            <GlassIcon icon="notifications-outline" size={36} iconSize={19} onPress={() => router.push('/wave-activity')} label={t('activity')} />
          </View>
        ) : null}
        <View style={{ position: 'absolute', right: 14, top: -4, flexDirection: 'row', gap: 8 }}>
          <GlassIcon icon="search" size={36} iconSize={19} onPress={() => router.push('/wave-search')} label={t('search')} />
          <GlassIcon icon="add" size={36} iconSize={22} onPress={() => (account.token ? startWave(router.push) : router.push('/account'))} label={t('postWave')} />
        </View>
      </View>
    </View>
  );
}
