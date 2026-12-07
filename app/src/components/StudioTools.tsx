// LuKa Studio › Tools: the weekly report, pre-save countdowns, concerts, the pinned song,
// questions from listeners, cities, comparing two songs, and the team.
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Share, TextInput, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { Avatar, Cover, GlassText, Icon, Press, T } from './ui';

type Tools = {
  artistId: number; teamMember: boolean; pinned: number | null; teamCode: string;
  team: { id: number; name: string; username: string; avatar: string }[];
  presaves: { id: number; title: string; cover: string; releaseAt: string; trackId: number | null; count: number }[];
  events: { id: number; title: string; city: string; venue: string; startsAt: string; link: string }[];
  questions: { id: number; body: string; answer: string; hidden: boolean; at: string; from: string }[];
  cities: { city: string; country: string; plays: number }[];
  weekly: { plays: number; playsBefore: number; followers: number; followersBefore: number; topTrack: { id: number; title: string; plays: number } | null; topCity: string };
};
type Song = { id: number; title: string; artwork: string; published: boolean };

let lastTools: Tools | null = null;

/** "2026-12-31 20:00" (the phone's own time) → a date, or null. */
function parseWhen(value: string) {
  const m = value.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 0), Number(m[5] || 0));
  return isNaN(d.getTime()) ? null : d;
}

export function StudioTools({ tracks }: { tracks: Song[] | null }) {
  const { t, colors, font, rtl, lang } = useSettings();
  const account = useAccount();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [data, setData] = useState<Tools | null>(lastTools);
  const [open, setOpen] = useState<'' | 'presave' | 'event'>('');
  const [form, setForm] = useState({ title: '', when: '', city: '', venue: '', link: '' });
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [compare, setCompare] = useState<number[]>([]);
  const [lines, setLines] = useState<{ a: number[]; b: number[]; finishA: number | null; finishB: number | null } | null>(null);
  const [pickPin, setPickPin] = useState(false);

  const load = useCallback(() => api<Tools>('/api/app/x/studio', { token: account.token }).then((d) => { lastTools = d; setData(d); }).catch(() => {}), [account.token]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (compare.length !== 2) { setLines(null); return; }
    api(`/api/app/x/studio/compare?a=${compare[0]}&b=${compare[1]}`, { token: account.token }).then(setLines).catch(() => {});
  }, [compare, account.token]);

  const call = async (path: string, method: string, body?: object) => {
    setBusy(true);
    try { const r = await api(path, { method, body, token: account.token }); await load(); return r; }
    catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); return null; }
    finally { setBusy(false); }
  };
  const fmt = (at: string) => new Date(at).toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const input = (key: keyof typeof form, placeholder: string, ltr = false) => (
    <TextInput value={form[key]} onChangeText={(v) => setForm({ ...form, [key]: v })} placeholder={placeholder} placeholderTextColor={colors.faint} autoCapitalize="none"
      style={{ height: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 15, textAlign: ltr ? 'left' : undefined, writingDirection: ltr ? 'ltr' : 'auto' } as any} />
  );
  const heading = (label: string, action?: React.ReactNode) => (
    <View style={{ flexDirection: dir, justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
      <T weight="bold" size={18}>{label}</T>{action}
    </View>
  );
  const change = (now: number, before: number) => {
    if (!before) return now ? '+' : '';
    const p = Math.round(((now - before) / before) * 100);
    return (p >= 0 ? '+' : '') + p + '%';
  };

  if (!data) return <ActivityIndicator color={colors.muted} style={{ marginTop: 30 }} />;
  const w = data.weekly;
  const songs = (tracks || []).filter((x) => x.published);
  const pinned = songs.find((x) => x.id === data.pinned);
  const max = Math.max(1, ...(data.cities.map((c) => c.plays)));
  const bars = (list: number[], color: string) => {
    const top = Math.max(1, ...(lines?.a || []), ...(lines?.b || []));
    return <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 60, direction: 'ltr' } as any}>{list.map((n, i) => <View key={i} style={{ flex: 1, height: Math.max(2, (n / top) * 60), borderRadius: 2, backgroundColor: color }} />)}</View>;
  };

  return (
    <View style={{ gap: 14 }}>
      {/* The week in four numbers. */}
      {heading(t('weeklyReport'))}
      <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 10 }}>
        {[
          [t('plays'), w.plays.toLocaleString('en-US'), change(w.plays, w.playsBefore)],
          [t('newFollowers'), w.followers.toLocaleString('en-US'), change(w.followers, w.followersBefore)],
          [t('topSongWeek'), w.topTrack?.title || '—', w.topTrack ? String(w.topTrack.plays) : ''],
          [t('topCity'), w.topCity || '—', ''],
        ].map(([label, value, note]) => (
          <View key={label} style={{ width: '48%', flexGrow: 1, padding: 14, borderRadius: 14, backgroundColor: colors.raised, gap: 4 }}>
            <T muted size={12}>{label}</T>
            <T weight="bold" size={18} numberOfLines={1}>{value}</T>
            {note ? <T muted size={12}>{note} {/%/.test(note) ? t('vsLastWeek') : ''}</T> : null}
          </View>
        ))}
      </View>

      {/* Pre-save countdowns. */}
      {heading(t('presave'), <Press onPress={() => setOpen(open === 'presave' ? '' : 'presave')} hitSlop={8}><T weight="bold" size={14}>{open === 'presave' ? t('cancel') : '+ ' + t('newPresave')}</T></Press>)}
      {open === 'presave' ? (
        <View style={{ gap: 8 }}>
          {input('title', t('songTitle'))}
          {input('when', t('releaseDay') + ' (2026-12-31 20:00)', true)}
          <GlassText label={t('save')} busy={busy} disabled={!form.title.trim() || !parseWhen(form.when)} onPress={async () => {
            const when = parseWhen(form.when);
            if (!when) return;
            if (await call('/api/app/x/studio/presaves', 'POST', { title: form.title, release_at: when.toISOString() })) { setOpen(''); setForm({ title: '', when: '', city: '', venue: '', link: '' }); }
          }} />
        </View>
      ) : null}
      {data.presaves.map((p) => (
        <View key={p.id} style={{ flexDirection: dir, alignItems: 'center', gap: 12 }}>
          <Cover uri={p.cover} size={44} radius={6} />
          <View style={{ flex: 1 }}>
            <T weight="bold" size={14} numberOfLines={1}>{p.title}</T>
            <T muted size={12}>{fmt(p.releaseAt)} · {t('savers', { n: p.count })}{p.trackId ? ' · ' + t('outNow') : ''}</T>
          </View>
          <Press onPress={() => Alert.alert(t('delete'), p.title, [{ text: t('cancel'), style: 'cancel' }, { text: t('delete'), style: 'destructive', onPress: () => call(`/api/app/x/studio/presaves/${p.id}`, 'DELETE') }])} hitSlop={8}><Icon name="trash-outline" size={19} color={colors.muted} /></Press>
        </View>
      ))}

      {/* Concerts. */}
      {heading(t('concerts'), <Press onPress={() => setOpen(open === 'event' ? '' : 'event')} hitSlop={8}><T weight="bold" size={14}>{open === 'event' ? t('cancel') : '+ ' + t('newEvent')}</T></Press>)}
      {open === 'event' ? (
        <View style={{ gap: 8 }}>
          {input('title', t('eventTitle'))}
          {input('when', t('eventDay') + ' (2026-12-31 21:00)', true)}
          {input('city', t('city'))}
          {input('venue', t('venue'))}
          {input('link', t('ticketLink'), true)}
          <GlassText label={t('save')} busy={busy} disabled={!form.title.trim() || !parseWhen(form.when)} onPress={async () => {
            const when = parseWhen(form.when);
            if (!when) return;
            if (await call('/api/app/x/studio/events', 'POST', { title: form.title, starts_at: when.toISOString(), city: form.city, venue: form.venue, link: form.link })) { setOpen(''); setForm({ title: '', when: '', city: '', venue: '', link: '' }); }
          }} />
        </View>
      ) : null}
      {data.events.map((e) => (
        <View key={e.id} style={{ flexDirection: dir, alignItems: 'center', gap: 12 }}>
          <Icon name="musical-notes-outline" size={22} />
          <View style={{ flex: 1 }}>
            <T weight="bold" size={14} numberOfLines={1}>{e.title}</T>
            <T muted size={12} numberOfLines={1}>{fmt(e.startsAt)}{e.city ? ' · ' + e.city : ''}</T>
          </View>
          <Press onPress={() => call(`/api/app/x/studio/events/${e.id}`, 'DELETE')} hitSlop={8}><Icon name="trash-outline" size={19} color={colors.muted} /></Press>
        </View>
      ))}

      {/* The pinned song. */}
      {heading(t('pinSong'), <Press onPress={() => setPickPin(!pickPin)} hitSlop={8}><T weight="bold" size={14}>{pickPin ? t('cancel') : t('change')}</T></Press>)}
      {pinned && !pickPin ? (
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 12 }}>
          <Cover uri={pinned.artwork} size={44} radius={6} />
          <T weight="bold" size={14} numberOfLines={1} style={{ flex: 1 }}>{pinned.title}</T>
          <Icon name="pin" size={18} />
        </View>
      ) : !pickPin ? <T muted size={13}>{t('pinNone')}</T> : null}
      {pickPin ? (
        <View style={{ gap: 6 }}>
          <Press onPress={() => { setPickPin(false); call('/api/app/x/studio/pinned', 'PATCH', { track_id: null }); }}><T muted size={14}>{t('pinNone')}</T></Press>
          {songs.slice(0, 40).map((x) => (
            <Press key={x.id} onPress={() => { setPickPin(false); call('/api/app/x/studio/pinned', 'PATCH', { track_id: x.id }); }} scaleTo={0.98} style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
              <Cover uri={x.artwork} size={36} radius={5} /><T size={14} numberOfLines={1} style={{ flex: 1 }}>{x.title}</T>
            </Press>
          ))}
        </View>
      ) : null}

      {/* Questions from listeners: answered ones show on the artist page. */}
      {heading(t('questions'))}
      {!data.questions.length ? <T muted size={13}>{t('nothingYet')}</T> : null}
      {data.questions.filter((q) => !q.hidden).map((q) => (
        <View key={q.id} style={{ gap: 8, padding: 12, borderRadius: 12, backgroundColor: colors.raised }}>
          <T muted size={12}>{q.from}</T>
          <T size={15} style={{ writingDirection: 'auto' as any }}>{q.body}</T>
          {q.answer ? <T weight="bold" size={14} style={{ writingDirection: 'auto' as any }}>{q.answer}</T> : (
            <View style={{ flexDirection: dir, gap: 8, alignItems: 'center' }}>
              <TextInput value={answers[q.id] || ''} onChangeText={(v) => setAnswers({ ...answers, [q.id]: v })} placeholder={t('answer')} placeholderTextColor={colors.faint}
                style={{ flex: 1, height: 38, paddingHorizontal: 10, borderRadius: 10, backgroundColor: colors.bg, color: colors.text, fontFamily: font.medium, fontSize: 14, writingDirection: 'auto' as any }} />
              <Press onPress={() => call(`/api/app/x/studio/questions/${q.id}`, 'PATCH', { answer: answers[q.id] })} disabled={!answers[q.id]?.trim()} hitSlop={6}><T weight="bold" size={14}>{t('send')}</T></Press>
              <Press onPress={() => call(`/api/app/x/studio/questions/${q.id}`, 'PATCH', { hidden: true })} hitSlop={6}><T muted size={13}>{t('hide')}</T></Press>
            </View>
          )}
        </View>
      ))}

      {/* Cities over 28 days. */}
      {heading(t('cities'))}
      {!data.cities.length ? <T muted size={13}>{t('nothingYet')}</T> : data.cities.map((c) => (
        <View key={c.city + c.country} style={{ gap: 4 }}>
          <View style={{ flexDirection: dir, justifyContent: 'space-between' }}><T size={14}>{c.city}{c.country ? ', ' + c.country : ''}</T><T weight="bold" size={14}>{c.plays}</T></View>
          <View style={{ height: 4, borderRadius: 2, backgroundColor: colors.line }}><View style={{ width: `${(c.plays / max) * 100}%`, height: 4, borderRadius: 2, backgroundColor: colors.text }} /></View>
        </View>
      ))}

      {/* Two songs side by side. */}
      {heading(t('compareSongs'))}
      <T muted size={12}>{t('pickTwo')}</T>
      <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 6 }}>
        {songs.slice(0, 30).map((x) => {
          const on = compare.indexOf(x.id);
          return (
            <Press key={x.id} onPress={() => setCompare(on >= 0 ? compare.filter((c) => c !== x.id) : [...compare.slice(-1), x.id])} scaleTo={0.95}
              style={{ paddingHorizontal: 12, height: 32, borderRadius: 16, justifyContent: 'center', borderWidth: 1, borderColor: on >= 0 ? colors.text : colors.line, backgroundColor: on === 0 ? colors.text : 'transparent', maxWidth: 170 }}>
              <T size={13} numberOfLines={1} style={{ color: on === 0 ? colors.bg : colors.text }}>{x.title}</T>
            </Press>
          );
        })}
      </View>
      {lines ? (
        <View style={{ gap: 8, padding: 12, borderRadius: 12, backgroundColor: colors.raised }}>
          {bars(lines.a, colors.text)}
          {bars(lines.b, colors.muted)}
          {[0, 1].map((i) => {
            const song = songs.find((x) => x.id === compare[i]);
            const total = (i ? lines.b : lines.a).reduce((n, v) => n + v, 0);
            const finish = i ? lines.finishB : lines.finishA;
            return (
              <View key={i} style={{ flexDirection: dir, alignItems: 'center', gap: 8 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: i ? colors.muted : colors.text }} />
                <T size={13} numberOfLines={1} style={{ flex: 1 }}>{song?.title}</T>
                <T weight="bold" size={13}>{total}</T>
                {finish != null ? <T muted size={12}>· {t('finishRate')} {finish}%</T> : null}
              </View>
            );
          })}
        </View>
      ) : null}

      {/* The team. */}
      {!data.teamMember ? (
        <>
          {heading(t('team'))}
          <T muted size={13}>{t('teamHint')}</T>
          <View style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
            <Press onPress={() => { if (data.teamCode) { Clipboard.setStringAsync(data.teamCode).catch(() => {}); Share.share({ message: data.teamCode }).catch(() => {}); } }} style={{ flex: 1, height: 46, borderRadius: 12, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
              <T weight="bold" size={18} style={{ letterSpacing: 3 }}>{data.teamCode || '—'}</T>
            </Press>
            <GlassText label={t('newCode')} busy={busy} onPress={() => call('/api/app/x/studio/team', 'POST')} />
          </View>
          {data.team.map((m) => (
            <View key={m.id} style={{ flexDirection: dir, alignItems: 'center', gap: 10 }}>
              <Avatar name={m.name} uri={m.avatar || undefined} size={36} />
              <T size={14} style={{ flex: 1 }}>{m.name}{m.username ? '  @' + m.username : ''}</T>
              <Press onPress={() => call(`/api/app/x/studio/team/${m.id}`, 'DELETE')} hitSlop={8}><T muted size={13}>{t('remove')}</T></Press>
            </View>
          ))}
        </>
      ) : null}
      <View style={{ height: 20 }} />
    </View>
  );
}
