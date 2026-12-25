// Your listening: minutes, days in a row, each day and hour, and your top songs and artists, for a week, a
// month or a year. Counted on this phone, so it opens at once and works with no connection.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Badges } from '../components/Badges';
import { Bars } from '../components/Bars';
import { Count } from '../components/Count';
import { Page } from '../components/Page';
import { Avatar, Cover, GlassIcon, Icon, Press, T, useRow } from '../components/ui';
import { useAccount } from '../lib/account';
import { useCatalog } from '../lib/catalog';
import { listensSince, useListens } from '../lib/listens';
import { arrive, part } from '../lib/motion';
import { usePlayer } from '../lib/player';
import { useSettings } from '../lib/settings';
import { sumUp } from '../lib/taste';
import { ink } from '../lib/themes';

export default function Listening() {
  const { t, colors, lang } = useSettings();
  const account = useAccount();
  const catalog = useCatalog();
  const player = usePlayer();
  const row = useRow();
  const [days, setDays] = useState(7);
  const version = useListens();
  const acc = account.listener?.id || 0;
  // The time before is read too, to compare with, and enough days to count the streak.
  const sum = useMemo(() => { const now = Date.now(); return sumUp(listensSince(acc, now - Math.max(days * 2, 60) * 864e5), now - days * 864e5, now); }, [acc, days, version]);
  const all = useMemo(() => listensSince(acc, 0), [acc, version]);
  const songs = sum.songs.map((s) => ({ ...s, x: catalog.byId(s.id) })).filter((s) => s.x).slice(0, 10);
  const artists = sum.artists.map((a) => ({ ...a, x: catalog.artists.find((y) => y.id === a.id) })).filter((a) => a.x).slice(0, 6);
  const change = sum.before ? Math.round(((sum.minutes - sum.before) / sum.before) * 100) : 0;
  const dayName = (at: number) => new Date(at).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-US', { weekday: 'short', day: 'numeric', month: 'short' });
  const bars = days > 31 ? sum.months : sum.days;
  const name = (at: number) => (days > 31 ? new Date(at).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-US', { month: 'short' }) : dayName(at));
  const card = { marginHorizontal: 16, padding: 16, borderRadius: 18, backgroundColor: colors.raised, gap: 10 } as const;
  return (
    <Page inTabs={false}>
      <View style={[row, { paddingHorizontal: 12, gap: 10 }]}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <T weight="bold" size={22} style={{ flex: 1 }}>{t('yourListening')}</T>
      </View>
      <View style={[row, { gap: 8, paddingHorizontal: 16, marginTop: 16, marginBottom: 14 }]}>
        {([[7, t('weekWord')], [30, t('monthWord')], [365, t('yearWord')]] as [number, string][]).map(([n, label]) => (
          <Press key={n} haptic onPress={() => setDays(n)} style={{ paddingHorizontal: 18, height: 36, borderRadius: 18, justifyContent: 'center', backgroundColor: days === n ? colors.accent : colors.raised }}>
            <T weight="bold" size={13} style={{ color: days === n ? colors.accentText : colors.text }}>{label}</T>
          </Press>
        ))}
      </View>
      {!sum.songs.length ? (
        <View style={{ alignItems: 'center', gap: 12, padding: 50 }}><Icon name="headset-outline" size={52} color={colors.muted} /><T muted style={{ textAlign: 'center' }}>{t('listeningEmpty')}</T></View>
      ) : (
        <View style={{ gap: 14 }}>
          <Animated.View entering={part(0)} style={card}>
            <View style={[row, { alignItems: 'baseline', gap: 8 }]}>
              <Count value={sum.minutes} weight="bold" size={56} style={{ lineHeight: 66 }} />
              <T muted size={17}>{t('minutesWord')}</T>
            </View>
            {change ? <T weight="medium" size={14} style={{ color: change > 0 ? ink(colors, '#2fbf71') : colors.muted }}>{t(change > 0 ? 'moreThanBefore' : 'lessThanBefore', { n: Math.min(999, Math.abs(change)) })}</T> : null}
            {sum.streak > 1 ? <View style={[row, { gap: 6 }]}><Icon name="flame" size={17} color="#ff8a00" /><T weight="bold" size={14}>{t('streakDays', { n: sum.streak })}</T></View> : null}
          </Animated.View>
          <Animated.View entering={part(1)} style={card}>
            <T weight="bold" size={16}>{t('yourBadges')}</T>
            <Badges list={all} />
          </Animated.View>
          <Animated.View entering={part(1)} style={card}>
            <T weight="bold" size={16}>{t(days > 31 ? 'perMonthTitle' : 'perDayTitle')}</T>
            <Bars key={days} values={bars.map((d) => d.minutes)} label={(i) => name(bars[i].at)} color={colors.text} ends={[name(bars[0].at), name(bars[bars.length - 1].at)]} />
          </Animated.View>
          <Animated.View entering={part(2)} style={card}>
            <T weight="bold" size={16}>{t('hoursTitle')}</T>
            <Bars values={sum.hours} label={(i) => i + ':00'} height={90} color={colors.muted} ends={['00:00', '12:00', '23:00']} />
          </Animated.View>
          {artists.length ? (
            <Animated.View entering={part(3)} style={card}>
              <T weight="bold" size={16}>{t('topArtists')}</T>
              {artists.map((a, i) => (
                <Animated.View key={a.id} entering={arrive(i)}>
                  <Press onPress={() => router.push({ pathname: '/artist', params: { id: String(a.id) } })} scaleTo={0.98} style={[row, { gap: 12, paddingVertical: 4 }]}>
                    <T weight="bold" size={15} muted style={{ width: 20, textAlign: 'center' }}>{i + 1}</T>
                    <Avatar name={a.x!.name} uri={a.x!.avatar || a.x!.cover} size={i ? 42 : 54} />
                    <T weight="bold" size={15} numberOfLines={1} style={{ flex: 1 }}>{a.x!.name}</T>
                    <T muted size={13}>{a.minutes} {t('minutesWord')}</T>
                  </Press>
                </Animated.View>
              ))}
            </Animated.View>
          ) : null}
          <Animated.View entering={part(4)} style={card}>
            <T weight="bold" size={16}>{t('topSongs')}</T>
            {songs.map((s, i) => (
              <Animated.View key={s.id} entering={arrive(i)}>
                <Press onPress={() => player.playList(songs.map((y) => y.x!), s.id)} scaleTo={0.98} style={[row, { gap: 12, paddingVertical: 4 }]}>
                  <T weight="bold" size={15} muted style={{ width: 20, textAlign: 'center' }}>{i + 1}</T>
                  <Cover uri={s.x!.cover} ratio={s.x!.coverRatio} size={46} radius={6} />
                  <View style={{ flex: 1 }}><T weight="medium" size={15} numberOfLines={1}>{s.x!.title}</T><T muted size={12} numberOfLines={1}>{catalog.artistOf(s.x).name}</T></View>
                  <T muted size={13}>{s.minutes} {t('minutesWord')}</T>
                </Press>
              </Animated.View>
            ))}
          </Animated.View>
          <T muted size={12} style={{ textAlign: 'center' }}>{t('onPhoneOnly')}</T>
        </View>
      )}
    </Page>
  );
}
