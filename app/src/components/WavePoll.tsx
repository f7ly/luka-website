// A poll on a wave, like TikTok's: a question and two to four answers. A tap answers; then each answer fills to
// its share of the votes. Another tap changes your mind. Also the sheet that makes one.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { ease } from '../lib/motion';
import { useSettings } from '../lib/settings';
import { patchWave, short, type Wave } from '../lib/waves';
import { toast } from './WaveSheets';
import { Icon, Press, T } from './ui';

export type PollDraft = { question: string; options: string[]; x: number; y: number };

export function PollCard({ poll, width, onVote }: { poll: PollDraft & Partial<NonNullable<Wave['poll']>>; width: number; onVote?: (i: number) => void }) {
  const { t } = useSettings();
  const total = poll.total || 0;
  return (
    <View style={{ width, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.96)', padding: 12, gap: 8 }}>
      {poll.question ? <T weight="bold" size={16} style={{ color: '#111', textAlign: 'center', writingDirection: 'auto' as any }}>{poll.question}</T> : null}
      {poll.options.map((o, i) => <Choice key={i} text={o} mine={poll.voted === i} share={poll.results ? (total ? (poll.results[i] || 0) / total : 0) : null} onPress={onVote ? () => onVote(i) : undefined} />)}
      {poll.results ? <T size={11} style={{ color: '#77777d', textAlign: 'center' }}>{short(total)} {t('votesWord')}</T> : null}
    </View>
  );
}

function Choice({ text, share, mine, onPress }: { text: string; share: number | null; mine: boolean; onPress?: () => void }) {
  const { rtl, colors } = useSettings();
  const w = useSharedValue(share || 0);
  useEffect(() => { w.value = withTiming(share || 0, { duration: 520, easing: ease }); }, [share]); // eslint-disable-line react-hooks/exhaustive-deps
  const fill = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <Press onPress={onPress} disabled={!onPress} haptic scaleTo={0.97} style={{ minHeight: 40, borderRadius: 10, overflow: 'hidden', backgroundColor: '#ececf0', justifyContent: 'center' }}>
      <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, [rtl ? 'right' : 'left']: 0, backgroundColor: mine ? '#ffb3c1' : '#d3d3da' } as any, fill]} />
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8 }}>
        <T weight="bold" size={14} style={{ color: '#111', flex: 1, textAlign: share === null ? 'center' : rtl ? 'right' : 'left' }}>{text}</T>
        {mine ? <Icon name="checkmark-circle" size={16} color={colors.brand} /> : null}
        {share !== null ? <T weight="bold" size={13} style={{ color: '#111' }}>{Math.round(share * 100)}%</T> : null}
      </View>
    </Press>
  );
}

/** The poll on a wave in the feed: the answer shows at once, the counts follow. */
export function WavePoll({ wave, width }: { wave: Wave; width: number }) {
  const account = useAccount();
  const { t } = useSettings();
  const poll = wave.poll;
  if (!poll) return null;
  const vote = (i: number) => {
    if (!account.token) { router.push('/account'); return; }
    if (poll.voted === i) return;
    const was = poll;
    const results = poll.results ? poll.results.map((n, k) => n + (k === i ? 1 : 0) - (k === poll.voted ? 1 : 0)) : null;
    patchWave(wave.id, { poll: { ...poll, voted: i, results, total: poll.voted == null ? poll.total + 1 : poll.total } });
    api<{ voted: number; results: number[]; total: number }>(`/api/app/w/waves/${wave.id}/vote`, { method: 'POST', body: { option: i }, token: account.token })
      .then((r) => patchWave(wave.id, { poll: { ...was, ...r } }))
      .catch((e: any) => { patchWave(wave.id, { poll: was }); toast(e?.message || t('somethingWrong')); });
  };
  return <PollCard poll={poll} width={width} onVote={vote} />;
}

/** Making one: the question, and two to four answers. */
export function PollMaker({ start, onDone, onRemove }: { start: PollDraft | null; onDone: (p: PollDraft) => void; onRemove?: () => void }) {
  const { t, colors, font, rtl } = useSettings();
  const [question, setQuestion] = useState(start?.question || '');
  const [options, setOptions] = useState<string[]>(start?.options || ['', '']);
  const ready = options.filter((o) => o.trim()).length >= 2;
  const field = { height: 46, borderRadius: 10, backgroundColor: colors.raised, paddingHorizontal: 14, color: colors.text, fontFamily: font.medium, fontSize: 15, textAlign: rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any;
  return (
    <View style={{ gap: 10 }}>
      <TextInput value={question} onChangeText={setQuestion} maxLength={80} placeholder={t('pollQuestion')} placeholderTextColor={colors.faint} style={{ ...field, fontFamily: font.bold }} />
      {options.map((o, i) => (
        <View key={i} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
          <TextInput value={o} onChangeText={(v) => setOptions((l) => l.map((x, j) => (j === i ? v : x)))} maxLength={30} placeholder={t('pollOption', { n: i + 1 })} placeholderTextColor={colors.faint} style={{ ...field, flex: 1, minWidth: 0 }} />
          {options.length > 2 ? <Press onPress={() => setOptions((l) => l.filter((_, j) => j !== i))} hitSlop={8} accessibilityLabel={t('delete')}><Icon name="close" size={20} color={colors.muted} /></Press> : null}
        </View>
      ))}
      {options.length < 4 ? <Press onPress={() => setOptions((l) => [...l, ''])} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 6, paddingVertical: 6 }}><Icon name="add" size={20} /><T weight="bold" size={14}>{t('addOption')}</T></Press> : null}
      <Press disabled={!ready} onPress={() => onDone({ question: question.trim(), options: options.map((o) => o.trim()).filter(Boolean), x: start?.x ?? 0.5, y: start?.y ?? 0.5 })}
        style={{ height: 48, borderRadius: 10, backgroundColor: ready ? colors.brand : colors.raised, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" style={{ color: ready ? colors.brandText : colors.muted }}>{t('done')}</T></Press>
      {start && onRemove ? <Press onPress={onRemove} style={{ alignItems: 'center', paddingVertical: 8 }}><T weight="bold" size={14} style={{ color: colors.red }}>{t('removePoll')}</T></Press> : null}
    </View>
  );
}
