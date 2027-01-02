// "Add yours": everyone's stories under the same words, and a button to add your own.
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { smallPicture } from '../lib/coverSize';
import { goBack } from '../lib/goBack';
import { Avatar, GlassIcon, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { arrive, part } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { handStories, type StoryGroup } from '../lib/stories';

type Chain = { chain: { id: number; prompt: string; mine: boolean; by: { id: number; name: string; avatar: string } | null }; groups: StoryGroup[]; added: boolean };

export default function StoryChain() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const path = `/api/app/w/stories/chain/${Number(id)}`;
  const [d, setD] = useState<Chain | null>(peek<Chain>(path, account.token) || null);
  const [gone, setGone] = useState(false);
  useFocusEffect(useCallback(() => { api<Chain>(path, { token: account.token }).then(setD).catch(() => setGone(true)); }, [path, account.token]));
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const w = (width - 32 - 16) / 3;
  const watch = (g: StoryGroup) => { if (!d) return; handStories(d.groups); router.push({ pathname: '/story', params: { key: g.key, from: 'profile' } }); };
  const add = () => { if (!account.token) { router.push('/account'); return; } if (d) router.push({ pathname: '/story-create', params: { chain: String(d.chain.id), prompt: d.chain.prompt } }); };
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, paddingBottom: 8, flexDirection: dir }}>
        <GlassIcon icon="chevron-back" flip onPress={() => goBack()} label={t('back')} />
      </View>
      {!d ? (gone ? <T muted style={{ textAlign: 'center', marginTop: 60 }}>{t('chainGone')}</T> : <ActivityIndicator color={colors.muted} style={{ marginTop: 60 }} />) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 110, gap: 20 }}>
          <Animated.View entering={part(0)} style={{ alignItems: 'center', gap: 8, paddingVertical: 10 }}>
            <Icon name="camera" size={34} />
            <T weight="bold" size={24} style={{ textAlign: 'center' }}>{d.chain.prompt}</T>
            {d.chain.by ? <T muted size={14}>{t('startedBy', { name: d.chain.by.name })}</T> : null}
          </Animated.View>
          {d.groups.length ? (
            <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 8 }}>
              {d.groups.map((g, i) => { const s = g.stories[g.stories.length - 1]; return (
                <Animated.View key={g.key} entering={arrive(i, 12)}>
                  <Press onPress={() => watch(g)} scaleTo={0.96} style={{ width: w, aspectRatio: 9 / 16, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.raised }}>
                    <Image source={smallPicture(s.poster || s.media)} style={{ flex: 1 }} contentFit="cover" />
                    <View style={{ position: 'absolute', left: 6, right: 6, bottom: 6, flexDirection: dir, alignItems: 'center', gap: 5 }}>
                      <View style={{ borderRadius: 14, borderWidth: 1.5, borderColor: g.allSeen ? 'rgba(255,255,255,0.35)' : '#fff' }}><Avatar name={g.owner.name} uri={g.owner.avatar || undefined} size={22} /></View>
                      <T weight="bold" size={11} numberOfLines={1} style={{ color: '#fff', flex: 1, textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 4 }}>{g.mine ? t('yourStory') : g.owner.name}</T>
                    </View>
                  </Press>
                </Animated.View>
              ); })}
            </View>
          ) : <T muted style={{ textAlign: 'center', marginTop: 20 }}>{t('chainEmpty')}</T>}
        </ScrollView>
      )}
      {d ? (
        <Press onPress={add} scaleTo={0.97} style={{ position: 'absolute', left: 20, right: 20, bottom: insets.bottom + 18, height: 52, borderRadius: 26, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', flexDirection: dir, gap: 8 }}>
          <Icon name="add" size={22} color={colors.accentText} /><T weight="bold" size={16} style={{ color: colors.accentText }}>{d.added ? t('addAnother') : t('addYours')}</T>
        </Press>
      ) : null}
    </View>
  );
}
