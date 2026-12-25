// Content preferences: words kept out of For You, what you asked to see less of (any of it taken back), and starting it again.
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useFresh } from '../lib/fresh';
import { leave, reflow } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { Band, MainButton } from './kit';
import { Avatar, Icon, Press, T } from './ui';
import { toast } from './WaveSheets';

/** Words, each with an ✕, and a place to add one. */
export function WordChips({ title, hint, words, onChange }: { title?: string; hint?: string; words: string[]; onChange: (words: string[]) => void }) {
  const { t, colors, rtl, font } = useSettings(); const [word, setWord] = useState(''); const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const add = () => { const w = word.trim().toLowerCase(); if (!w) return; onChange([...new Set([...words, w])]); setWord(''); };
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 14 }}>
      {title ? <T weight="semi" size={17.5} style={side}>{title}</T> : null}
      {hint ? <T muted size={13.5} style={{ marginTop: 3, ...side }}>{hint}</T> : null}
      {words.length ? <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
        {words.map((w) => (
          <Press key={w} onPress={() => onChange(words.filter((x) => x !== w))} scaleTo={0.95} accessibilityLabel={t('removeWord') + ' ' + w} style={{ maxWidth: '100%', flexDirection: dir, alignItems: 'center', gap: 8, minHeight: 40, borderRadius: 20, paddingLeft: rtl ? 11 : 15, paddingRight: rtl ? 15 : 11, backgroundColor: colors.card }}>
            <T weight="semi" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{w}</T><Icon name="w-close" size={16} color={colors.muted} />
          </Press>
        ))}
      </View> : null}
      <View style={{ flexDirection: dir, alignItems: 'center', height: 52, borderRadius: 26, marginTop: 14, paddingLeft: rtl ? 6 : 18, paddingRight: rtl ? 18 : 6, backgroundColor: colors.card }}>
        <TextInput value={word} onChangeText={setWord} placeholder={t('addWord')} placeholderTextColor={colors.muted} maxLength={30} onSubmitEditing={add} submitBehavior="submit" autoCapitalize="none" returnKeyType="done"
          style={{ flex: 1, minWidth: 0, height: 52, paddingVertical: 0, color: colors.text, ...font.regular, fontSize: 16, ...side, outlineStyle: 'none' } as any} />
        <Press onPress={add} disabled={!word.trim()} scaleTo={0.9} accessibilityLabel={t('add')} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}><Icon name="w-plus-b" size={19} color={colors.solidText} /></Press>
      </View>
    </View>
  );
}

type Less = { kind: 'person' | 'sound' | 'tag'; key: string; label: string; avatar?: string };
const LESS = '/api/app/w/less';
export function ContentPrefs({ words, onWords, onRestart }: { words: string[]; onWords: (words: string[]) => void; onRestart: () => void }) {
  const { t, colors, rtl } = useSettings(); const { token } = useAccount(); const dir = rtl ? 'row-reverse' as const : 'row' as const; const side = { textAlign: rtl ? 'right' as const : 'left' as const };
  const [items, setItems] = useState<Less[]>(peek<{ items: Less[] }>(LESS, token)?.items || []);
  const load = () => { api<{ items: Less[] }>(LESS, { token }).then((r) => setItems(r.items)).catch(() => {}); };
  useEffect(load, [token]); useFresh(load, { every: 60 }); // eslint-disable-line react-hooks/exhaustive-deps
  const back = (x: Less) => { setItems((l) => l.filter((y) => y !== x)); api(LESS, { method: 'DELETE', body: { kind: x.kind, key: x.key }, token }).catch(() => { setItems((l) => [x, ...l]); toast(t('somethingWrong')); }); };
  return (
    <>
      <WordChips title={t('hideTheseWords')} words={words} onChange={onWords} />
      {items.length ? <>
        <Band />
        <T weight="semi" size={17.5} style={{ paddingHorizontal: 20, paddingTop: 5, paddingBottom: 4, ...side }}>{t('lessTitle')}</T>
        {items.map((x) => (
          <Animated.View key={x.kind + x.key} layout={reflow} exiting={leave} style={{ flexDirection: dir, alignItems: 'center', gap: 13, minHeight: 74, paddingHorizontal: 14 }}>
            {x.kind === 'person' ? <Avatar name={x.label || x.key} uri={x.avatar || undefined} size={46} /> : <View style={{ width: 46, height: 46, borderRadius: x.kind === 'tag' ? 14 : 23, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>{x.kind === 'tag' && x.avatar ? <Image source={{ uri: x.avatar }} style={{ width: 46, height: 46 }} contentFit="cover" /> : <Icon name={x.kind === 'tag' ? 'w-hash' : 'w-song'} size={22} />}</View>}
            <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
              <T weight="semi" size={16.5} numberOfLines={1} style={side}>{x.kind === 'tag' ? '#' + x.key : x.label || x.key}</T>
              <T muted size={14.5} numberOfLines={1} style={side}>{t(x.kind === 'person' ? 'account' : x.kind === 'tag' ? 'hashtagWord' : 'soundWord')}</T>
            </View>
            <Press onPress={() => back(x)} scaleTo={0.94} style={{ height: 36, borderRadius: 18, paddingHorizontal: 17, justifyContent: 'center', backgroundColor: colors.card }}><T weight="bold" size={14} maxFontSizeMultiplier={1.2}>{t('undoWord')}</T></Press>
          </Animated.View>
        ))}
      </> : null}
      <MainButton icon="w-reload" label={t('refreshForYou')} onPress={onRestart} style={{ marginHorizontal: 12, marginTop: 14 }} />
    </>
  );
}
