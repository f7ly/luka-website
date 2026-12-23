// Under a link in a chat: its picture, title and site.
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { Press, T } from './ui';

type Card = { title: string; text: string; image: string; site: string };
const known = new Map<string, Card | null>();
export const linkIn = (words: string) => ((words || '').match(/https?:\/\/[^\s<>"]+/i) || [''])[0].replace(/[.,!?؟،)]+$/, '');
export function LinkCard({ url, onLong }: { url: string; onLong: () => void }) {
  const { colors } = useSettings(); const { token } = useAccount(); const [card, setCard] = useState<Card | null>(known.get(url) || null);
  useEffect(() => { if (known.has(url)) return; api<{ card: Card | null }>('/api/app/w/link?u=' + encodeURIComponent(url), { token }).then((r) => { known.set(url, r.card); setCard(r.card); }).catch(() => {}); }, [url, token]);
  if (!card) return null;
  return (
    <Press onPress={() => Linking.openURL(url).catch(() => {})} onLongPress={onLong} delayLongPress={350} scaleTo={0.98} style={{ width: 250, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.raised }}>
      {card.image ? <Image source={{ uri: card.image }} style={{ width: 250, height: 131 }} contentFit="cover" cachePolicy="memory-disk" /> : null}
      <View style={{ padding: 11, gap: 3 }}><T weight="bold" size={14} numberOfLines={2}>{card.title}</T>{card.text ? <T muted size={12.5} numberOfLines={2}>{card.text}</T> : null}<T muted size={12} numberOfLines={1}>{card.site}</T></View>
    </Press>
  );
}
