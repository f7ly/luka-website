// More in a chat, of two or a group: a poll, a photo that opens once, messages to go out later, how long messages stay,
// and who has read one of yours.
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { aheadOf, openShot } from '../lib/momentAhead';
import { useSettings } from '../lib/settings';
import type { Msg, Person } from '../lib/social';
import { MenuSheet, Sheet, toast } from './WaveSheets';
import { whenLabel, WhenPicker } from './WhenPicker';
import type { Made } from './ChatMoment';
import { PollCard, PollMaker } from './WavePoll';
import { Avatar, Icon, Press, T } from './ui';

type Kind = 'chat' | 'group';
const at = (kind: Kind, id: number, what: string, n?: number) => `/api/app/s/more/${kind}/${id}/${what}` + (n ? '/' + n : '');
export const starMessage = (kind: Kind, id: number, m: Msg, token: string | null) => api(at(kind, id, 'star', m.id), { method: m.starred ? 'DELETE' : 'POST', token });

export function PollBubble({ kind, id, m, onLong }: { kind: Kind; id: number; m: Msg; onLong: () => void }) {
  const { token } = useAccount(); const { t } = useSettings(); const [mine, setMine] = useState<number | null>(null);
  const p = m.media!; const voted = mine ?? p.voted ?? null; const base = p.results || (p.options || []).map(() => 0);
  useEffect(() => { if (mine !== null && p.voted === mine) setMine(null); }, [p.voted, mine]);
  const results = mine === null || mine === p.voted ? base : base.map((n, i) => n + (i === mine ? 1 : 0) - (i === p.voted ? 1 : 0));
  const vote = (i: number) => { if (m.id < 0 || voted === i) return; setMine(i); api(at(kind, id, 'vote', m.id), { method: 'POST', body: { option: i }, token }).catch((e: any) => { setMine(null); toast(e?.message || t('somethingWrong')); }); };
  return <Press onLongPress={onLong} delayLongPress={350} scaleTo={0.99}><PollCard width={250} poll={{ question: p.question || '', options: p.options || [], x: 0, y: 0, voted, total: results.reduce((a, b) => a + b, 0), results: voted !== null || m.mine ? results : null } as any} onVote={vote} /></Press>;
}
export function PollSheet({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (p: { question: string; options: string[] }) => void }) {
  const { t } = useSettings();
  return <Sheet open={open} onClose={onClose} title={t('pollWord')}>{open ? <PollMaker start={null} onDone={(p) => { onClose(); onDone({ question: p.question, options: p.options }); }} /> : null}</Sheet>;
}

/** A photo to be looked at once: whoever gets it taps to see it, and then it's gone. */
export function OnceBubble({ id, m, onShow, onLong }: { id: number; m: Msg; onShow: (made: Made) => void; onLong: () => void }) {
  const { colors, t } = useSettings(); const { token } = useAccount(); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
  const gone = done || m.media?.opened; const ink = m.mine ? colors.mineText : colors.text;
  const see = async () => { if (m.mine || gone || busy) return; const last = !m.media?.again || Boolean(m.media.first); const had = aheadOf(m.id);
    // On the phone already: it opens at once, and that it was opened is told behind.
    if (had) { onShow(had); if (last) setDone(true); openShot(id, m.id, token).catch((e: any) => toast(e?.message || t('somethingWrong'))); return; }
    setBusy(true); try { const r = await openShot(id, m.id, token); if (last) setDone(true); if (r) onShow(r); } catch (e: any) { toast(e?.message || t('somethingWrong')); } finally { setBusy(false); } };
  return (
    <Press onPress={see} onLongPress={onLong} delayLongPress={350} scaleTo={0.97} style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14, height: 46, borderRadius: 18, backgroundColor: m.mine ? colors.mine : colors.raised }}>
      {busy ? <ActivityIndicator size="small" color={ink} /> : <Icon name={gone ? 'eye-off-outline' : m.media?.first ? 'refresh' : 'play'} size={19} color={gone && !m.mine ? colors.muted : ink} />}
      <T weight="bold" size={14.5} style={{ color: ink, opacity: gone ? 0.6 : 1 }}>{t(gone ? 'onceOpened' : m.media?.first && !m.mine ? 'replayOne' : m.media?.kind === 'video' ? 'videoOne' : 'photoOne')}</T>
    </Press>
  );
}

/** Sending what's written at a time you pick, and what is waiting. */
export function LaterSheet({ kind, id, open, onClose, draft, track, onSaved }: { kind: Kind; id: number; open: boolean; onClose: () => void; draft: string; track: number | null; onSaved: () => void }) {
  const { t, colors, lang, rtl } = useSettings(); const { token } = useAccount();
  const [when, setWhen] = useState<Date | null>(null); const [list, setList] = useState<{ id: number; body: string; trackId: number | null; at: string }[] | null>(null); const [busy, setBusy] = useState(false);
  const has = Boolean(draft.trim() || track);
  const load = () => api<{ list: any[] }>(at(kind, id, 'later'), { token }).then((r) => setList(r.list)).catch(() => setList([]));
  useEffect(() => { if (open) { setWhen(null); load(); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => { if (!when || busy) return; setBusy(true); try { await api(at(kind, id, 'later'), { method: 'POST', body: { body: draft.trim(), track_id: track, at: when.toISOString() }, token }); onSaved(); onClose(); toast(t('laterSaved', { when: whenLabel(when, lang) })); } catch (e: any) { toast(e?.message || t('somethingWrong')); } finally { setBusy(false); } };
  return (
    <Sheet open={open} onClose={onClose} title={t('laterWord')}>
      <View style={{ gap: 14 }}>
        {has ? <><T muted size={14} numberOfLines={2} style={{ textAlign: 'center' }}>{draft.trim() || '🎵'}</T><WhenPicker value={when} onPick={setWhen} />
          <Press onPress={save} disabled={!when || busy} style={{ height: 48, borderRadius: 24, backgroundColor: when ? colors.solid : colors.raised, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={15.5} style={{ color: when ? colors.solidText : colors.muted }}>{when ? t('laterSend', { when: whenLabel(when, lang) }) : t('laterPick')}</T></Press></>
          : <T muted size={14} style={{ textAlign: 'center', lineHeight: 21 }}>{t('laterHint')}</T>}
        {list?.length ? <View style={{ gap: 4 }}><T weight="bold" size={14} style={{ textAlign: rtl ? 'right' : 'left' }}>{t('laterWaiting')}</T>
          {list.map((l) => <View key={l.id} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 12, paddingVertical: 9 }}><Icon name="time-outline" size={20} color={colors.muted} /><View style={{ flex: 1, gap: 2 }}><T size={14.5} numberOfLines={1} style={{ textAlign: rtl ? 'right' : 'left' }}>{l.body || '🎵'}</T><T muted size={12.5} style={{ textAlign: rtl ? 'right' : 'left' }}>{whenLabel(l.at, lang)}</T></View>
            <Press hitSlop={10} accessibilityLabel={t('cancel')} onPress={() => { setList((x) => (x || []).filter((y) => y.id !== l.id)); api(at(kind, id, 'later', l.id), { method: 'DELETE', token }).catch(load); }}><Icon name="close" size={20} color={colors.muted} /></Press></View>)}</View> : null}
      </View>
    </Sheet>
  );
}

export const timerWord = (hours: number | undefined, t: (k: any, v?: any) => string) => (hours === 24 ? t('oneDay') : hours === 168 ? t('sevenDays') : hours === 2160 ? t('ninetyDays') : t('offWord'));
export function TimerSheet({ kind, id, open, onClose, hours, onSet }: { kind: Kind; id: number; open: boolean; onClose: () => void; hours: number; onSet: (h: number) => void }) {
  const { t } = useSettings(); const { token } = useAccount();
  return <MenuSheet open={open} onClose={onClose} title={t('timerHint')} items={[0, 24, 168, 2160].map((h) => ({ icon: h ? 'timer-outline' : 'infinite-outline', label: timerWord(h, t), on: hours === h, onPress: () => { onSet(h); api(at(kind, id, 'timer'), { method: 'PUT', body: { hours: h }, token }).catch((e: any) => { onSet(hours); toast(e?.message || t('somethingWrong')); }); } }))} />;
}

export function ReadersSheet({ m, onClose, people, read, me }: { m: Msg | null; onClose: () => void; people: Person[]; read: { id: number; at: string }[]; me: number }) {
  const { t, colors, rtl } = useSettings(); if (!m) return null;
  const did = new Set(read.filter((r) => Date.parse(r.at) >= Date.parse(m.at)).map((r) => r.id)); const others = people.filter((p) => p.id !== me); const known = new Set(read.map((r) => r.id));
  const part = (title: string, list: Person[]) => (list.length ? <View style={{ gap: 2 }}><T weight="bold" size={14} style={{ textAlign: rtl ? 'right' : 'left' }}>{title}</T>{list.map((p) => <View key={p.id} style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 12, paddingVertical: 7 }}><Avatar name={p.name} uri={p.avatar || undefined} size={38} /><T weight="medium" size={15} numberOfLines={1} style={{ flex: 1, textAlign: rtl ? 'right' : 'left' }}>{p.name}</T>{did.has(p.id) ? <Icon name="checkmark-done" size={19} color={colors.blueInk} /> : <Icon name="checkmark" size={18} color={colors.faint} />}</View>)}</View> : null);
  return <Sheet open onClose={onClose} title={t('whoRead')}><View style={{ gap: 14 }}>{part(t('readBy'), others.filter((p) => did.has(p.id)))}{part(t('notReadYet'), others.filter((p) => known.has(p.id) && !did.has(p.id)))}{!read.length ? <T muted size={14} style={{ textAlign: 'center' }}>{t('readHidden')}</T> : null}</View></Sheet>;
}
