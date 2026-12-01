// Home: profile button and filter chips on top, the featured release, then the sections
// LuKa Studio turns on, in the order it sets.
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Page } from '../../components/Page';
import { Shelf } from '../../components/Shelf';
import { Cover, Glass, Icon, Press, T, useRow } from '../../components/ui';
import { useAccount } from '../../lib/account';
import { useCatalog, type SectionId, type Track } from '../../lib/catalog';
import { usePlayer } from '../../lib/player';
import { useSettings } from '../../lib/settings';

type Chip = 'all' | 'audio' | 'frequency';

/** Same order for everyone on the same day, a new mix tomorrow. */
function todaysMix(list: Track[]) {
  const day = Math.floor(Date.now() / 86400000);
  return [...list].sort((a, b) => ((a.id * 9301 + day * 49297) % 233280) - ((b.id * 9301 + day * 49297) % 233280)).slice(0, 8);
}

function RecentGrid({ items }: { items: Track[] }) {
  const { colors } = useSettings();
  const player = usePlayer();
  const row = useRow();
  return (
    <View style={[row, { flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, marginTop: 14 }]}>
      {items.slice(0, 6).map((item) => {
        const current = player.current?.id === item.id;
        return (
          <Press key={item.id} onPress={() => player.playList(items, item.id)} scaleTo={0.96}
            style={[row, { width: '48.6%', height: 56, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.raised, gap: 10 }]}>
            <Cover uri={item.cover} size={56} radius={0} />
            <T weight="bold" size={13} numberOfLines={2} style={{ flex: 1, paddingEnd: 8, color: current ? colors.text : undefined }}>{item.title}</T>
          </Press>
        );
      })}
    </View>
  );
}

export default function Home() {
  const { t, colors, lang } = useSettings();
  const catalog = useCatalog();
  const account = useAccount();
  const player = usePlayer();
  const row = useRow();
  const [chip, setChip] = useState<Chip>('all');
  const config = catalog.config;

  const pool = useMemo(() => (chip === 'all' ? catalog.tracks : catalog.tracks.filter((item) => item.kind === chip)), [chip, catalog.tracks]);
  const featured = (config.featuredId && catalog.byId(config.featuredId)) || [...pool].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const recent = player.history.map((id) => catalog.byId(id)).filter((item): item is Track => Boolean(item && item.kind !== 'video' && (chip === 'all' || item.kind === chip)));
  const hour = new Date().getHours();
  const greeting = (lang === 'ar' ? config.greetingAr : config.greetingEn) || t(hour < 12 ? 'greetingMorning' : 'greetingEvening');

  const section = (id: SectionId) => {
    switch (id) {
      case 'recent': return recent.length ? <RecentGrid key={id} items={recent} /> : null;
      case 'today': return <Shelf key={id} title={t('today')} items={todaysMix(pool)} />;
      case 'frequency': return chip === 'audio' ? null : <Shelf key={id} title={t('frequencies')} items={catalog.tracks.filter((x) => x.kind === 'frequency')} />;
      case 'audio': return chip === 'frequency' ? null : <Shelf key={id} title={t('songs')} items={catalog.tracks.filter((x) => x.kind === 'audio')} />;
      case 'exclusives': return chip !== 'all' ? null : <Shelf key={id} title={t('exclusives')} items={catalog.videos} size={200} onOpen={(item) => router.push({ pathname: '/exclusives', params: { id: String(item.id) } })} />;
      case 'artist': return (
        <View key={id} style={{ marginTop: 26 }}>
          <T weight="bold" size={21} style={{ paddingHorizontal: 16, marginBottom: 12 }}>{t('favoriteArtist')}</T>
          <Press onPress={() => router.push('/artist')} scaleTo={0.96} style={{ alignItems: 'center', width: 150, marginHorizontal: 16, gap: 8 }}>
            <Image source={{ uri: catalog.artist.avatar }} style={{ width: 140, height: 140, borderRadius: 70, backgroundColor: colors.raised }} transition={200} />
            <T weight="bold" size={14} style={{ textAlign: 'center' }}>{catalog.artist.name}</T>
          </Press>
        </View>
      );
      default: return null;
    }
  };

  const chips: [Chip, string][] = [['all', t('all')], ['audio', t('songs')], ['frequency', t('frequencies')]];

  return (
    <Page>
      <View style={[row, { gap: 10, paddingHorizontal: 16 }]}>
        <Press onPress={() => router.push(account.listener ? '/profile' : '/account')} hitSlop={8} scaleTo={0.88}
          style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" size={15} style={{ color: colors.accentText, textAlign: 'center' }}>{(account.listener?.name || 'L').slice(0, 1).toUpperCase()}</T>
        </Press>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[row, { gap: 8 }]}>
          {chips.map(([key, label]) => (
            <Press key={key} onPress={() => setChip(key)} scaleTo={0.92}
              style={{ paddingHorizontal: 16, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: chip === key ? colors.accent : colors.raised }}>
              <T weight="medium" size={14} style={{ textAlign: 'center', color: chip === key ? colors.accentText : colors.text }}>{label}</T>
            </Press>
          ))}
        </ScrollView>
      </View>

      <Animated.View entering={FadeInDown.duration(380)} style={{ paddingHorizontal: 16, marginTop: 20 }}>
        <T weight="bold" size={26}>{account.listener ? t('hello', { name: account.listener.name }) : greeting}</T>
        <T muted size={14}>{t('tagline')}</T>
      </Animated.View>

      {config.notice ? (
        <Animated.View entering={FadeInDown.delay(60)} style={{ marginHorizontal: 16, marginTop: 14 }}>
          <Glass radius={14} style={{ padding: 14 }}>
            <T weight="medium" size={14}>{config.notice}</T>
          </Glass>
        </Animated.View>
      ) : null}

      {catalog.error && !catalog.tracks.length ? <T muted style={{ padding: 24, textAlign: 'center' }}>{t('offline')}</T> : null}

      {featured && (
        <Animated.View entering={FadeInDown.delay(90).springify().damping(18)}>
          <Press onPress={() => player.playList(pool.length ? pool : catalog.tracks, featured.id)} scaleTo={0.97} style={{ marginHorizontal: 16, marginTop: 18 }}>
            <View style={{ borderRadius: 22, overflow: 'hidden', height: 230, backgroundColor: colors.raised }}>
              {featured.cover ? <Image source={{ uri: featured.cover }} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" blurRadius={28} /> : null}
              <LinearGradient colors={['rgba(0,0,0,0.05)', 'rgba(0,0,0,0.78)']} style={{ position: 'absolute', width: '100%', height: '100%' }} />
              <View style={[row, { flex: 1, padding: 18, gap: 16, alignItems: 'flex-end' }]}>
                <Cover uri={featured.cover} size={120} radius={10} />
                <View style={{ flex: 1, gap: 4 }}>
                  <T size={13} style={{ color: 'rgba(255,255,255,0.75)' }}>{t('latest')}</T>
                  <T weight="bold" size={22} numberOfLines={2} style={{ color: '#fff' }}>{featured.title}</T>
                  <T size={13} style={{ color: 'rgba(255,255,255,0.75)' }}>{catalog.artist.name}</T>
                </View>
                <Glass radius={26} style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={player.current?.id === featured.id && player.playing ? 'pause' : 'play'} size={24} color="#fff" />
                </Glass>
              </View>
            </View>
          </Press>
        </Animated.View>
      )}

      {config.sections.filter((s) => s.on).map((s, i) => (
        <Animated.View key={s.id} entering={FadeInDown.delay(140 + i * 70).duration(420)}>{section(s.id)}</Animated.View>
      ))}

      <T faint size={12} style={{ textAlign: 'center', marginTop: 28 }}>{t('madeBy')}</T>
    </Page>
  );
}
