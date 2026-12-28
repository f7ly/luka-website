// What the owner sees of one account: how to reach it, what it's linked to, when it was in the app and what it does there.
import * as Clipboard from 'expo-clipboard';
import { View } from 'react-native';
import { countryName } from '../../lib/countries';
import { dayAndTime, dayMonthYear } from '../../lib/saudiDate';
import { useSettings } from '../../lib/settings';
import { WAY, WAYS } from '../../lib/ways';
import { Card, CardRow } from '../kit';
import type { IconName } from '../icons';
import { toast } from '../WaveSheets';
import { EDGE, Head, n2 } from './parts';
import type { Use } from './Use';

export type Info = { email: string; phone: string; password: boolean; born: string | null; country: string | null; city: string | null; created_at: string; private: boolean; two_step: boolean; paused_at: string | null; ways: { way: string; at: string }[]; seen_at: string | null; opens: { came: string; left: string }[]; phones: { at: string; phone: string | null; place: string | null; by: string | null; web?: boolean | null }[]; following: number; plays: number; played_at: string | null; likes: number; comments: number; reports: number; tickets: number };

export function PersonInfo({ x, onUse }: { x: Info; /** One of the numbers opens what's behind it. */ onUse: (use: Use) => void }) {
  const { t, lang } = useSettings(); const at = (v: string) => dayAndTime(v, lang), day = (v: string) => dayMonthYear(v, lang), clock = (v: string) => { const d = new Date(Date.parse(v) + 3 * 36e5); return d.getUTCHours() + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
  const copy = (v: string) => () => { Clipboard.setStringAsync(v).then(() => toast(t('copied'))).catch(() => {}); }; const ltr = (v: string) => '\u2066' + v + '\u2069';
  const here = Boolean(x.seen_at) && Date.now() - Date.parse(x.seen_at!) < 100e3; const flag = (on: boolean) => t(on ? 'pnOnWord' : 'pnNoWord');
  const rows = (list: { icon?: IconName; image?: number; label: string; value?: string; onPress?: () => void; opens?: boolean }[]) => <Card>{list.map((r, i) => <CardRow key={r.label + i} icon={r.icon} image={r.image} label={r.label} value={r.value} onPress={r.onPress} chevron={Boolean(r.opens)} last={i === list.length - 1} />)}</Card>;
  return (
    <View style={{ paddingHorizontal: EDGE, paddingTop: 14 }}>
      <Head>{t('pnInfo')}</Head>
      {rows([
        x.email ? { icon: 'w-mail', label: ltr(x.email), onPress: copy(x.email) } : { icon: 'w-mail', label: t('pnMail'), value: t('pnNone') },
        x.phone ? { icon: 'w-phone', label: ltr(x.phone), onPress: copy(x.phone) } : { icon: 'w-phone', label: t('pnPhone'), value: t('pnNone') },
        { icon: 'w-clock', label: t('pnMade'), value: day(x.created_at) }, ...(x.born ? [{ icon: 'w-person' as const, label: t('pnBorn'), value: day(x.born) }] : []),
        ...(x.country ? [{ icon: 'w-globe' as const, label: t('pnCountry'), value: countryName(x.country, lang) }] : []), ...(x.city ? [{ icon: 'w-pin' as const, label: t('pnCity'), value: x.city }] : []),
        { icon: 'w-lock', label: t('pnPrivate'), value: flag(x.private) }, { icon: 'w-key', label: t('pnPassword'), value: t(x.password ? 'pnSet' : 'pnNone') }, { icon: 'w-shield', label: t('pnTwoStep'), value: flag(x.two_step) }])}
      <Head>{t('pnLinked')}</Head>
      {rows(WAYS.filter((w) => w !== 'phone').map((way) => { const on = x.ways.find((w) => w.way === way); return { image: WAY[way].logo, label: WAY[way].name, value: on ? day(on.at) : t('pnNotLinked') }; }))}
      <Head>{t('pnVisitsHead')}</Head>
      {rows([{ icon: 'w-eye', label: t(here ? 'pnHereNow' : 'pnLastHere'), value: here ? undefined : x.seen_at ? at(x.seen_at) : '—' },
        ...x.opens.map((o, i) => ({ icon: 'w-history' as const, label: t('pnCame', { a: at(o.came) }), value: here && !i ? undefined : t('pnLeft', { b: clock(o.left) }) }))])}
      {x.phones.length ? <><Head>{t('pnPhones')}</Head>{rows(x.phones.map((d) => ({ icon: 'w-phone' as const, label: (lang === 'ar' ? '\u200f' : '') + [d.phone === 'Browser' || !d.phone ? '' : d.phone, d.web || d.phone === 'Browser' ? t('pnWebLogin') : d.phone ? '' : t('pnNoDevice'), d.place].filter(Boolean).map((w) => '\u2068' + w + '\u2069').join(' · '), value: at(d.at) })))}</> : null}
      <Head>{t('pnUse')}</Head>
      {rows(([['w-song', 'pnListens', x.plays, 'listens'], ['w-people', 'pnFollowing', x.following, 'following'], ['w-heart', 'pnLikes', x.likes, 'likes'], ['w-comment', 'pnComments', x.comments, 'comments'], ['w-report', 'pnReported2', x.reports, 'reports'], ['w-help', 'pnTickets', x.tickets, 'tickets']] as [IconName, any, number, Use][]).map(([icon, word, n, use]) => ({ icon, label: t(word), value: n2(n), ...(n ? { opens: true, onPress: () => onUse(use) } : {}) })))}
    </View>
  );
}
