// How a song's sound file is getting on: a bar with how much has gone (and how long is left), then "being
// made ready", then done; or what went wrong, with a way to try again.
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { ink } from '../lib/themes';
import { dropSong, retrySong, type SongJob } from '../lib/songUpload';
import { Icon, Press, T } from './ui';

const GREEN = '#30a14e', RED = '#e5484d';
const mb = (n: number) => (n / 1048576 >= 100 ? Math.round(n / 1048576) : (n / 1048576).toFixed(1));

function Bar({ part, moving, color }: { part: number; moving?: boolean; color: string }) {
  const { colors } = useSettings();
  const w = useSharedValue(part); const x = useSharedValue(0);
  useEffect(() => { w.value = withTiming(part, { duration: 260, easing: Easing.out(Easing.quad) }); }, [part]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { x.value = moving ? withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad) }), -1, true) : 0; }, [moving]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useAnimatedStyle(() => (moving ? { width: '35%', left: `${x.value * 65}%` } : { width: `${Math.max(0.015, w.value) * 100}%`, left: '0%' }) as any);
  return <View style={{ height: 7, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.line, direction: 'ltr' } as any}><Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, borderRadius: 4, backgroundColor: color }, look]} /></View>;
}

export function SongProgress({ job, small }: { job: SongJob; /** On a row in the list. */ small?: boolean }) {
  const { t, colors, rtl } = useSettings();
  const { token } = useAccount();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const left = job.speed && job.size ? Math.round((job.size * (1 - job.part)) / job.speed) : 0;
  const why: Record<string, any> = { silent: 'songSilent', nosound: 'songNoSound', broken: 'songBroken', long: 'songLong', network: 'songNetwork', cut: 'songCut' };
  const said = job.state === 'up' ? t('songGoing', { done: mb(job.part * job.size), all: mb(job.size) }) + (left > 3 ? ' · ' + (left < 60 ? t('secondsLeft', { n: left }) : t('minutesLeft', { n: Math.ceil(left / 60) })) : '')
    : job.state === 'processing' ? t('songMaking') : job.state === 'ready' ? t(job.publish ? 'songOut' : 'songKept') : why[job.note || ''] ? t(why[job.note || '']) : job.note || t('songNetwork');
  const step = job.state === 'up' ? 0 : job.state === 'processing' ? 1 : job.state === 'ready' ? 2 : -1;
  return (
    <View style={{ gap: small ? 6 : 10 }} accessibilityLabel={said}>
      <View style={{ flexDirection: dir, alignItems: 'center', gap: 8 }}>
        {job.state === 'ready' ? <Icon name="checkmark-circle" size={20} color={ink(colors, GREEN)} /> : job.state === 'failed' ? <Icon name="alert-circle" size={20} color={ink(colors, RED)} /> : job.state === 'processing' ? <ActivityIndicator size="small" color={colors.muted} /> : null}
        <T weight="bold" size={small ? 13 : 15} style={[{ flex: 1 }, side]}>{t(job.state === 'up' ? 'songUp' : job.state === 'processing' ? 'songProcessing' : job.state === 'ready' ? 'songDone' : 'songFailed')}</T>
        {job.state === 'up' ? <T weight="bold" size={small ? 13 : 16}>{Math.min(99, Math.floor(job.part * 100))}%</T> : null}
      </View>
      {job.state === 'failed' ? null : <Bar part={job.state === 'up' ? job.part : 1} moving={job.state === 'processing'} color={job.state === 'ready' ? GREEN : colors.text} />}
      <T muted size={small ? 12 : 13} style={side}>{said}</T>
      {small || step < 0 ? null : (
        <View style={{ flexDirection: dir, justifyContent: 'space-between', marginTop: 2 }}>
          {(['songStepUp', 'songStepReady', 'songStepDone'] as const).map((k, i) => <View key={k} style={{ flexDirection: dir, alignItems: 'center', gap: 5, opacity: step >= i ? 1 : 0.4 }}><Icon name={step > i || step === 2 ? 'checkmark-circle' : step === i ? 'ellipse' : 'ellipse-outline'} size={13} color={step > i || step === 2 ? GREEN : colors.text} /><T weight={step === i ? 'bold' : 'medium'} size={12}>{t(k)}</T></View>)}
        </View>
      )}
      {job.state === 'failed' ? (
        <View style={{ flexDirection: dir, gap: 10 }}>
          {['silent', 'nosound', 'broken', 'long'].includes(job.note || '') ? null : <Press onPress={() => retrySong(token, job.id)} style={{ paddingHorizontal: 16, height: 36, borderRadius: 18, backgroundColor: colors.solid, justifyContent: 'center' }}><T weight="bold" size={13} style={{ color: colors.solidText }}>{t(job.note === 'cut' ? 'carryOn' : 'tryAgain')}</T></Press>}
          <Press onPress={() => dropSong(token, job.id)} style={{ paddingHorizontal: 16, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.line, justifyContent: 'center' }}><T weight="bold" size={13}>{t('cancel')}</T></Press>
        </View>
      ) : null}
    </View>
  );
}
