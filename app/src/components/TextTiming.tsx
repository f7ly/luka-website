// When words show on a video wave, like TikTok's "Set duration": a bar as long as the wave with a handle at
// each end (when they come on, when they go), over a line that runs with the video.
import { useRef, useState } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import { useSettings } from '../lib/settings';
import { Press, T } from './ui';

const EDGE = 18; // a handle's width
const LEAST = 0.5; // the shortest they can show (seconds)
const say = (s: number) => { const v = Math.max(0, s); return Math.floor(v / 60) + ':' + String(Math.floor(v % 60)).padStart(2, '0') + '.' + Math.floor((v * 10) % 10); };

export function TextTiming({ length, from, to, at, onChange, onSeek, onHold, onDone }: { /** A finger is on the bar: the video waits, then plays on from there. */ onHold: (on: boolean) => void;
  /** The wave's length, and when the words show (seconds from its start). */ length: number; from: number; to: number;
  /** Where the video is now. */ at: number; onChange: (from: number, to: number) => void; /** Moves the video, to see that moment. */ onSeek: (at: number) => void; onDone: () => void;
}) {
  const { t, rtl, colors } = useSettings();
  const width = useWindowDimensions().width - 32 - EDGE * 2;
  const [held, setHeld] = useState<'from' | 'to' | 'both' | null>(null);
  const start = useRef({ x: 0, from, to });
  const px = (s: number) => (length > 0 ? Math.max(0, Math.min(1, s / length)) * width : 0);
  const round = (v: number) => Math.round(v * 10) / 10;
  const grab = (which: 'from' | 'to' | 'both') => ({
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: any) => { start.current = { x: e.nativeEvent.pageX, from, to }; setHeld(which); onHold(true); if (Platform.OS === 'ios') require('../lib/haptics').selectionAsync().catch(() => {}); },
    onResponderMove: (e: any) => {
      const by = ((e.nativeEvent.pageX - start.current.x) / width) * length; const s = start.current;
      if (which === 'from') { const v = round(Math.max(0, Math.min(s.to - LEAST, s.from + by))); onChange(v, s.to); onSeek(v); }
      else if (which === 'to') { const v = round(Math.min(length, Math.max(s.from + LEAST, s.to + by))); onChange(s.from, v); onSeek(v); }
      else { const span = s.to - s.from; const v = round(Math.max(0, Math.min(length - span, s.from + by))); onChange(v, round(v + span)); onSeek(v); }
    },
    onResponderRelease: () => { setHeld(null); onHold(false); },
    onResponderTerminate: () => { setHeld(null); onHold(false); },
  });
  const handle = (which: 'from' | 'to', left: number) => (
    <View {...grab(which)} hitSlop={{ top: 12, bottom: 12, left: which === 'from' ? 16 : 4, right: which === 'to' ? 16 : 4 }} accessibilityLabel={t(which === 'from' ? 'textStarts' : 'textEnds')}
      style={{ position: 'absolute', left, top: 0, bottom: 0, width: EDGE, backgroundColor: colors.over, alignItems: 'center', justifyContent: 'center',
        ...(which === 'from' ? { borderTopLeftRadius: 14, borderBottomLeftRadius: 14 } : { borderTopRightRadius: 14, borderBottomRightRadius: 14 }) }}>
      <View style={{ width: 2.5, height: 16, borderRadius: 2, backgroundColor: colors.overText }} />
    </View>
  );
  return (
    <View style={{ gap: 12, paddingHorizontal: 16 }}>
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T weight="bold" size={13} style={{ color: colors.over }}>{t('textShows', { from: say(from), to: say(to) })}</T>
        <Press onPress={onDone} hitSlop={10}><T weight="bold" size={15} style={{ color: colors.brandOver }}>{t('done')}</T></Press>
      </View>
      <View style={{ height: 52, justifyContent: 'center' }}>
        <View style={{ position: 'absolute', left: EDGE, width, top: 4, bottom: 4, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.18)' }} />
        <View {...grab('both')} style={{ position: 'absolute', left: EDGE + px(from), width: Math.max(2, px(to) - px(from)), top: 0, bottom: 0, borderTopWidth: 2.5, borderBottomWidth: 2.5, borderColor: colors.brandOver, backgroundColor: held === 'both' ? colors.theme ? colors.brandSoft : 'rgba(255,255,255,0.34)' : colors.theme ? colors.brandSoft : 'rgba(255,255,255,0.2)' }} />
        {handle('from', px(from))}
        {handle('to', EDGE + px(to))}
        <View pointerEvents="none" style={{ position: 'absolute', left: EDGE + px(at) - 1, top: -4, bottom: -4, width: 2, borderRadius: 1, backgroundColor: colors.over }} />
      </View>
    </View>
  );
}
