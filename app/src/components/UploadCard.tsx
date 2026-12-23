// The wave being posted, on the Waves feed (like TikTok's): its cover with how far it has got, then a
// tick and "Posted" (tap to see it), or "Couldn't post" with Try again (it waits in Drafts too).
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSettings } from '../lib/settings';
import { dismissUpload, retryUpload, useUpload } from '../lib/waveUpload';
import { whenLabel } from './WhenPicker';
import { Icon, Press, T } from './ui';

export function UploadCard({ top }: { top: number }) {
  const { t, lang } = useSettings();
  const job = useUpload();
  const shown = useSharedValue(0);
  const fill = useSharedValue(0);
  useEffect(() => { shown.value = withTiming(job ? 1 : 0, { duration: 260, easing: Easing.out(Easing.cubic) }); }, [Boolean(job)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { fill.value = withTiming(job?.progress || 0, { duration: 300 }); }, [job?.progress]); // eslint-disable-line react-hooks/exhaustive-deps
  const card = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: (1 - shown.value) * -12 }] }));
  const bar = useAnimatedStyle(() => ({ height: `${(1 - fill.value) * 100}%` }));
  if (!job) return null;
  const open = () => {
    if (job.state === 'done' && job.scheduled) { dismissUpload(); router.push('/wave-scheduled'); return; }
    if (job.state === 'checking') return;
    if (job.state === 'blocked' && job.wave) { dismissUpload(); router.push({ pathname: '/wave', params: { id: String(job.wave.id) } }); return; }
    if (job.state === 'done' && job.wave) { dismissUpload(); router.push({ pathname: '/wave', params: { id: String(job.wave.id), list: job.list || '' } }); }
    else if (job.state === 'failed') retryUpload();
  };
  return (
    <Animated.View style={[{ position: 'absolute', top, left: 12, zIndex: 30 }, card]}>
      <Press onPress={open} scaleTo={0.96} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: job.state === 'up' ? 4 : 12, padding: 4, borderRadius: 12, backgroundColor: '#1c1c1e' }}>
        <View style={{ width: 40, height: 54, borderRadius: 6, overflow: 'hidden', backgroundColor: '#222' }}>
          {job.cover ? <Image source={typeof job.cover === 'string' ? { uri: job.cover } : job.cover} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
          {job.state === 'up' ? (
            <>
              {/* The part still to go stays dark, shrinking from the top as it goes up. */}
              <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.55)' }, bar]} />
              <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
                <T weight="bold" size={12} style={{ color: '#fff' }}>{Math.round(job.progress * 100)}%</T>
              </View>
            </>
          ) : (
            <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' }}>
              <Icon name={job.state === 'done' ? 'checkmark-circle' : job.state === 'checking' ? 'shield-checkmark' : 'alert-circle'} size={22} color={job.state === 'done' || job.state === 'checking' ? '#fff' : '#fe2c55'} />
            </View>
          )}
        </View>
        {job.state !== 'up' ? (
          <View style={{ gap: 2 }}>
            <T weight="bold" size={13} style={{ color: '#fff' }}>{job.state === 'done' ? (job.scheduled ? t('scheduledFor', { when: whenLabel(job.scheduled, lang) }) : t('wavePosted')) : job.state === 'checking' ? t('waveChecking') : job.state === 'blocked' ? t('waveBlocked') : t('wavePostFailed')}</T>
            <T size={12} style={{ color: 'rgba(255,255,255,0.75)' }}>{job.state === 'done' ? t('tapToView') : job.state === 'checking' ? t('waveCheckingHint') : job.state === 'blocked' ? t('tapToView') : t('tryAgain')}</T>
          </View>
        ) : null}
        {job.state === 'failed' ? <Press onPress={dismissUpload} hitSlop={10}><Icon name="close" size={16} color="#fff" /></Press> : null}
      </Press>
    </Animated.View>
  );
}
