// Comments rising over an opened wave, one after another: up to three on screen, the oldest fading
// away as the next comes in, then round again. A tap opens the comments.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import type { Wave, WaveComment } from '../lib/waves';
import { Avatar, Press, T } from './ui';

const EVERY = 1500, ROOM = 3;

export function FloatingComments({ wave, active, bottom, onPress }: { wave: Wave; active: boolean; bottom: number; onPress: () => void }) {
  const { token } = useAccount();
  const { rtl } = useSettings();
  const path = `/api/app/w/waves/${wave.id}/comments`;
  const [list, setList] = useState<WaveComment[]>(() => peek<{ comments: WaveComment[] }>(path, token)?.comments || []);
  const [n, setN] = useState(0);
  useEffect(() => { if (active && wave.comments > 0) api<{ comments: WaveComment[] }>(path, { token }).then((r) => setList(r.comments || [])).catch(() => {}); }, [active, wave.comments]); // eslint-disable-line react-hooks/exhaustive-deps
  const said = list.filter((c) => c.body?.trim()).slice(0, 20);
  useEffect(() => {
    setN(0);
    if (!active || !said.length) return;
    const id = setInterval(() => setN((x) => x + 1), EVERY);
    return () => clearInterval(id);
  }, [active, said.length]);
  if (!active || !said.length) return null;
  // Few of them: they stay. More: they go round.
  const upTo = said.length <= ROOM ? Math.min(n, said.length) : n;
  const shown = Array.from({ length: Math.min(ROOM, upTo) }, (_, k) => upTo - Math.min(ROOM, upTo) + k).map((k) => ({ key: k, c: said[k % said.length] }));
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', bottom, gap: 12, alignItems: rtl ? 'flex-end' : 'flex-start', ...(rtl ? { right: 12, left: 90 } : { left: 12, right: 90 }) }}>
      {shown.map(({ key, c }) => (
        <Animated.View key={key} entering={FadeInDown.duration(420).easing(Easing.out(Easing.cubic))} exiting={FadeOut.duration(320)} layout={LinearTransition.duration(420).easing(Easing.out(Easing.cubic))} style={{ maxWidth: '100%' }}>
          <Press onPress={onPress} scaleTo={0.97} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 6, height: 50, borderRadius: 25, paddingHorizontal: 4, backgroundColor: 'rgba(96,96,94,0.62)' }}>
            <Avatar name={c.person.name} uri={c.person.avatar || undefined} size={40} />
            <View style={{ flexShrink: 1, [rtl ? 'paddingLeft' : 'paddingRight']: 13, gap: 1 }}>
              <T weight="medium" size={12.5} numberOfLines={1} style={{ color: 'rgba(255,255,255,0.55)', textAlign: rtl ? 'right' : 'left' }}>{c.person.name}</T>
              <T weight="medium" size={14.5} numberOfLines={1} style={{ color: '#fff', textAlign: rtl ? 'right' : 'left' }}>{c.body.replace(/\s+/g, ' ')}</T>
            </View>
          </Press>
        </Animated.View>
      ))}
    </View>
  );
}
