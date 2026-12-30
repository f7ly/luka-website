// The rest of the panel: reports, verification, the log, and the app's and the website's own switches.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, View } from 'react-native';
import { api, API_BASE } from '../../lib/api';
import { by, PANEL, sure, useDo, usePanel } from '../../lib/panel';
import { useSettings } from '../../lib/settings';
import { ago } from '../../lib/social';
import { Band, MenuRow } from '../kit';
import { Icon, Press, T } from '../ui';
import { MenuSheet, Sheet, toast } from '../WaveSheets';
import { EDGE, Field, Head, n2, None, Pill, Plate, Row, Two, useDir, type Who } from './parts';

export const pageTo = (page: string, more: Record<string, string> = {}) => router.push({ pathname: '/panel-page', params: { page, ...more } });
export function PanelMore({ foot, counts }: { foot: number; counts?: { verify: number; waves: number } }) {
  const { t } = useSettings();
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: foot }}>
      <MenuRow icon="w-clip" label={t('pnWaves')} onPress={() => pageTo('waves')} />
      <MenuRow icon="w-mic" label={t('pnArtists')} onPress={() => pageTo('artists')} />
      <MenuRow icon="w-shield" label={t('pnVerification')} value={counts?.verify ? n2(counts.verify) : undefined} onPress={() => pageTo('verify')} />
      <MenuRow icon="w-report" label={t('pnReports')} value={counts?.waves ? n2(counts.waves) : undefined} onPress={() => pageTo('reports')} />
      <MenuRow icon="w-licence" label={t('rights')} onPress={() => pageTo('rights')} />
      <MenuRow icon="w-bell" label={t('pnAlert')} onPress={() => pageTo('alert')} />
      <Band />
      <MenuRow icon="w-history" label={t('pnActivity')} onPress={() => pageTo('activity')} />
      <MenuRow icon="w-gear" label={t('pnSite')} onPress={() => pageTo('site')} />
    </ScrollView>
  );
}

// ---- Reports: waves, stories and comments someone reported, and who asks to have theirs back. ----
type WaveRow = { id: number; poster: string; caption: string; author: string; status: string; reports: number; reasons: string };
type Safety = { appeals: { id: number; author: string; words: string; poster?: string; media?: string; at: string }[]; stories: { id: number; author: string; poster: string; caption: string; why: string; at: string }[]; comments: { id: number; waveId: number; author: string; body: string; why: string; at: string }[]; storyComments?: { id: number; author: string; body: string; why: string }[] };
export function PanelReports({ foot }: { foot: number }) {
  const { t, rtl } = useSettings(); const w = usePanel<{ waves: WaveRow[] }>(by('app/waves'), 30); const s = usePanel<Safety>(by('app/safety'), 30); const { run } = useDo(); const [gone, setGone] = useState<string[]>([]);
  if (!w.data || !s.data) return <None load again={(w.failed || s.failed) && (() => { w.load(); s.load(); })} />;
  const act = async (key: string, path: string, body: unknown, said: string) => { if (!(await run(by(path), 'PATCH', body))) return; setGone((g) => [...g, key]); toast(said); w.load(); s.load(); };
  const REASON: Record<string, any> = { spam: 'reportSpam', abuse: 'reportAbuse', nudity: 'reportNudity', violence: 'reportViolence', rights: 'reportRights', other: 'reportOther', fake: 'reportFake' }; const why = (v: string) => String(v || '').split(/[،,]\s*/).filter(Boolean).map((x) => (REASON[x] ? t(REASON[x]) : x)).join(rtl ? '، ' : ', ');
  const card = (key: string, art: string, title: string, under: string, text: string, open: (() => void) | undefined, no: [string, () => void], yes: [string, () => void]) => gone.includes(key) ? null : <Plate key={key}><Row {...(art ? { art } : { who: { name: title } })} title={title} under={under} onPress={open} />{text ? <T size={16} numberOfLines={4} style={{ marginTop: 6 }}>{text}</T> : null}<Two><Pill flex quiet label={yes[0]} onPress={yes[1]} /><Pill flex label={no[0]} onPress={no[1]} /></Two></Plate>;
  const cards = [
    ...s.data.appeals.map((x) => card('a' + x.id, x.poster || '', x.author, t('pnAppeal'), x.words, () => router.push({ pathname: '/wave', params: { id: String(x.id) } }), [t('pnPutBack'), () => act('a' + x.id, 'app/waves/' + x.id, { status: 'live' }, t('pnDone'))], [t('pnStays'), () => act('a' + x.id, 'app/waves/' + x.id, { appeal: false }, t('pnDone'))])),
    ...w.data.waves.filter((x) => x.reports || x.status === 'review').map((x) => card('w' + x.id, x.poster, x.author, why(x.reasons) || t('pnReported'), x.caption, () => router.push({ pathname: '/wave', params: { id: String(x.id) } }), [t('pnRemove'), () => act('w' + x.id, 'app/waves/' + x.id, { status: 'removed' }, t('pnDeleted'))], [t('pnKeep'), () => act('w' + x.id, 'app/waves/' + x.id, { status: 'live' }, t('pnDone'))])),
    ...s.data.stories.map((x) => card('s' + x.id, x.poster, x.author, t('pnStory') + (x.why ? ' · ' + why(x.why) : ''), x.caption, undefined, [t('pnRemove'), () => act('s' + x.id, 'app/safety/story/' + x.id, { remove: true }, t('pnDeleted'))], [t('pnKeep'), () => act('s' + x.id, 'app/safety/story/' + x.id, { remove: false }, t('pnDone'))])),
    ...s.data.comments.map((x) => card('c' + x.id, '', x.author, t('pnComment') + (x.why ? ' · ' + why(x.why) : ''), x.body, () => router.push({ pathname: '/wave', params: { id: String(x.waveId) } }), [t('pnRemove'), () => act('c' + x.id, 'app/safety/comment/' + x.id, { remove: true }, t('pnDeleted'))], [t('pnKeep'), () => act('c' + x.id, 'app/safety/comment/' + x.id, { remove: false }, t('pnDone'))])),
    ...(s.data.storyComments || []).map((x) => card('sc' + x.id, '', x.author, t('pnStory') + ' · ' + t('pnComment') + (x.why ? ' · ' + why(x.why) : ''), x.body, undefined, [t('pnRemove'), () => act('sc' + x.id, 'app/safety/story-comment/' + x.id, { remove: true }, t('pnDeleted'))], [t('pnKeep'), () => act('sc' + x.id, 'app/safety/story-comment/' + x.id, { remove: false }, t('pnDone'))])),
  ].filter(Boolean);
  return <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: EDGE, paddingTop: 10, gap: 12, paddingBottom: foot }}>{cards.length ? cards : <None word={t('pnClear')} />}</ScrollView>;
}

// ---- Verification. ----
type Check = { key: string; state: 'good' | 'look' | 'bad'; said: string; link?: string; name?: string; n?: number; subscribers?: number | null; at?: string };
type Ask = { id: number; kind: 'ask' | string; status: string; at: string; was?: string; who: Who & { username: string }; photo: boolean; checks: Check[] };
type List = { open: boolean; requests: { id: number; kind: string; at: string; who: Who & { username: string } }[] };
const WHY = [['id', 'pnWhyId'], ['young', 'pnWhyYoung'], ['links', 'pnWhyLinks'], ['unknown', 'pnWhyUnknown'], ['own', 'pnWhyOwn']] as const;
export function PanelVerify({ foot, first }: { foot: number; first?: number }) {
  const { t, colors } = useSettings(); const dir = useDir(); const { data, failed, load } = usePanel<List>(by('verify'), 20); const { run, busy, token } = useDo();
  const [id, setId] = useState(first || 0); const one = usePanel<Ask>(id ? by('verify/' + id) : '', 120); const [photo, setPhoto] = useState(''); const [seeing, setSeeing] = useState(false); const [no, setNo] = useState(false); const [own, setOwn] = useState(false); const [words, setWords] = useState('');
  useEffect(() => { setPhoto(''); }, [id]);
  // The picture opens with a link good for a minute, and every opening is written down.
  const look = async () => { setSeeing(true); try { const r = await api<{ url: string }>(by('verify/' + id + '/photo'), { method: 'POST', body: {}, token, keep: false }); const at = API_BASE + r.url.replace('/api/admin/', PANEL + '/x/'); const got = await fetch(at, { headers: { authorization: `Bearer ${token}` } }); if (!got.ok) throw new Error(); const blob = await got.blob(); setPhoto(await new Promise<string>((ok, bad) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = bad; f.readAsDataURL(blob); })); } catch (e: any) { toast(e?.message || t('somethingWrong')); } finally { setSeeing(false); } };
  const decide = async (body: object) => { const r = await run(by('verify/' + id + '/decide'), 'POST', body); if (!r) return; toast(t('pnDone')); setId(0); setNo(false); setOwn(false); setWords(''); load(); };
  if (!id) return data ? (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: foot }}>
      <MenuRow label={t('pnEveryone')} on={data.open} onSwitch={async (on) => { if (await run(by('verify/open'), 'POST', { on })) load(); }} />
      <View style={{ paddingHorizontal: EDGE }}><Head>{t('pnRequests')}</Head>{data.requests.length ? data.requests.map((r) => <Row key={r.id} who={r.who} title={r.who.name} under={'\u2066@' + r.who.username + '\u2069'} end={<T muted size={13.5}>{ago(r.at)}</T>} onPress={() => setId(r.id)} />) : <None />}</View>
    </ScrollView>) : <None load again={failed && load} />;
  const a = one.data; if (!a) return <None load again={one.failed && one.load} />;
  const NAMES: Record<string, string> = { name: t('pnChName'), broke: t('pnChBroke'), since: t('pnChSince'), youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', spotify: 'Spotify' };
  const said = (c: Check) => (c.said === 'near' ? t('pnNear', { name: c.name || '' }) : c.said === 'shared' ? t('pnShared', { name: c.name || '' }) : c.said === 'channel' && c.subscribers != null ? t('pnSubs', { n: n2(c.subscribers) }) : c.said === 'since' ? new Date(c.at || '').toLocaleDateString('en-GB') : c.said === 'broke' || c.said === 'reported' ? n2(c.n || 0) : c.said === 'none' ? t('pnNone') : c.link ? c.link.replace('https://', '') : '');
  return (
    <>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: EDGE, paddingBottom: foot }}>
        <Row who={a.who} title={a.who.name} under={'\u2066@' + a.who.username + '\u2069'} end={<T muted size={13.5}>{ago(a.at)}</T>} onPress={() => router.push({ pathname: '/panel-person', params: { id: String(a.who.id) } })} />
        {a.kind === 'ask' ? null : <T weight="medium" size={16} style={{ marginTop: 8 }}>{t('pnRenamed')}{a.was ? ' · ' + a.was : ''}</T>}
        {a.photo ? photo ? <Image source={{ uri: photo }} style={{ width: '100%', aspectRatio: 1.5, borderRadius: 18, marginTop: 14, backgroundColor: colors.raised }} contentFit="contain" /> : <Press onPress={look} disabled={seeing} scaleTo={0.985} style={{ marginTop: 14, height: 150, borderRadius: 18, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center', gap: 8 }}>{seeing ? <ActivityIndicator color={colors.text} /> : <><Icon name="w-eye" size={28} /><T weight="semi" size={16}>{t('pnIdPhoto')}</T></>}</Press> : null}
        <View style={{ marginTop: 14 }}>{a.checks.map((c, i) => <Press key={c.key + i} disabled={!c.link} onPress={() => { if (c.link) Linking.openURL(c.link).catch(() => {}); }} scaleTo={0.985} style={{ flexDirection: dir, alignItems: 'center', gap: 12, minHeight: 60, borderTopWidth: i ? 0.5 : 0, borderColor: colors.line }}><View style={{ flex: 1 }}><T weight="semi" size={16}>{NAMES[c.key] || c.key}</T><T muted size={14} numberOfLines={1}>{said(c)}</T></View><T weight="semi" size={14} style={{ color: c.state === 'good' ? colors.text : colors.muted }}>{t(c.state === 'good' ? 'pnGood' : c.state === 'bad' ? 'pnBad' : 'pnLook')}</T></Press>)}</View>
        <Two><Pill flex busy={busy} tall={52} label={t(a.kind === 'ask' ? 'pnAccept' : 'pnKeepBadge')} onPress={() => (a.kind === 'ask' ? sure(t('pnAdult'), t('pnAdultYes'), t('cancel'), () => decide({ yes: true, ageOk: true }), false) : decide({ yes: true }))} />{a.kind === 'ask' ? <Pill flex quiet tall={52} label={t('pnRefuse')} onPress={() => setNo(true)} /> : null}</Two>
      </ScrollView>
      <MenuSheet open={no} onClose={() => setNo(false)} title={t('pnRefuse')} items={WHY.map(([k, w]) => ({ label: t(w), onPress: () => (k === 'own' ? setOwn(true) : decide({ yes: false, reason: k })) }))} />
      <Sheet open={own} onClose={() => setOwn(false)} title={t('pnWhyOwn')}><Field label={t('pnWhyOwn')} value={words} onChangeText={setWords} multiline maxLength={200} /><Pill tall={52} busy={busy} label={t('pnRefuse')} onPress={() => { if (words.trim()) decide({ yes: false, reason: 'own', words: words.trim() }); }} /></Sheet>
    </>
  );
}

// ---- What was done, and by whom. ----
const DID: Record<string, [string, string]> = { updated: ['Changed', 'عدّل'], added: ['Added', 'أضاف'], created: ['Added', 'أضاف'], deleted: ['Deleted', 'حذف'], uploaded: ['Uploaded', 'رفع'], banned: ['Banned', 'أوقف'], unbanned: ['Lifted the ban of', 'رجّع'], gave: ['Gave', 'أعطى'], 'took back': ['Took', 'شال'], 'turned on': ['Turned on', 'شغّل'], 'turned off': ['Turned off', 'وقّف'] };
const WHAT: Record<string, [string, string]> = { song: ['a song', 'أغنية'], lyrics: ['lyrics', 'كلمات أغنية'], artist: ['an artist', 'فنان'], wave: ['a wave', 'Wave'], report: ['a report', 'بلاغ'], alert: ['a notification', 'تنبيه'], switch: ['a switch', 'مفتاح في التطبيق'], ticket: ['a ticket', 'تذكرة'], tickets: ['ticket settings', 'إعدادات التذاكر'], verification: ['verification', 'التوثيق'], file: ['a file', 'ملف'], media: ['a file', 'ملف'], 'app account': ['an account', 'حساب'], maintenance: ['maintenance', 'الصيانة'], setting: ['website settings', 'إعدادات الموقع'], content: ['the website’s work', 'أعمال الموقع'] };
export function PanelActivity({ foot }: { foot: number }) {
  const { lang, t } = useSettings(); const k = lang === 'ar' ? 1 : 0; const { data, failed, load } = usePanel<{ activity: { id: number; action: string; entity: string; entity_id: string; detail: string; created_at: string }[] }>(by('activity'), 20); if (!data) return <None load again={failed && load} />;
  // What a partner did says who first ("@name · …"); the dashboard's own line for the same thing is left out.
  const when = (v: string) => ago(/Z|[+-]\d\d:?\d\d$/.test(v) ? v : v.replace(' ', 'T') + 'Z');
  const rows = data.activity.filter((x, i, all) => x.detail?.startsWith('@') || !all.some((y) => y !== x && y.detail?.startsWith('@') && y.entity_id === x.entity_id && y.entity === x.entity && Math.abs(Date.parse(y.created_at) - Date.parse(x.created_at)) < 6000));
  return <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: EDGE, paddingBottom: foot }}>{rows.map((x) => { const m = String(x.detail || '').match(/^(@[\w.]+)\s*(?:[·→]\s*(.*))?$/s); return <Row key={x.id} who={{ name: m ? m[1].slice(1) : 'LuKa' }} title={[DID[x.action]?.[k] || x.action, WHAT[x.entity]?.[k] || x.entity, /^\d+$/.test(x.entity_id) && x.entity === 'ticket' ? '#' + x.entity_id : ''].filter(Boolean).join(' ')} under={m ? '\u2066' + m[1] + '\u2069' + (m[2] ? ' · ' + m[2] : '') : 'LuKa Studio'} end={<T muted size={13.5}>{when(x.created_at)}</T>} />; })}</ScrollView>;
}

// ---- The app's switches, the website's maintenance screen, and what went wrong. ----
export function PanelSite({ foot }: { foot: number }) {
  const { t } = useSettings(); const site = usePanel<{ maintenance: boolean }>(PANEL + '/site', 60); const conf = usePanel<{ flags: Record<string, boolean> }>(by('app/config'), 60); const errs = usePanel<{ errors: { id: number; message: string; place: string; count: number; last_at: string }[] }>(by('app/errors'), 60); const { run } = useDo();
  if (!site.data || !conf.data) return <None load again={(site.failed || conf.failed) && (() => { site.load(); conf.load(); })} />;
  const maintain = (on: boolean) => sure(t(on ? 'pnMaintOn' : 'pnMaintOff'), t('pnYesWord'), t('cancel'), async () => { if (await run(PANEL + '/site', 'PUT', { maintenance: on })) { site.set({ maintenance: on }); toast(t('pnDone')); } }, false);
  const flip = (k: string, on: boolean) => { const go = async () => { if (await run(by('app/config'), 'PATCH', { flags: { [k]: on } })) { conf.set({ ...conf.data!, flags: { ...conf.data!.flags, [k]: on } }); toast(t('pnDone')); } }; if (on) go(); else sure(t('pnPause'), t('pnYesWord'), t('cancel'), go); };
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: foot }}>
      <MenuRow label={t('pnMaint')} on={site.data.maintenance} onSwitch={maintain} />
      <Band />
      {([['live', 'pnSwLive'], ['wavesPosting', 'pnSwWaves'], ['messages', 'pnSwMessages'], ['signups', 'pnSwSignups']] as const).map(([k, w]) => <MenuRow key={k} label={t(w)} on={conf.data!.flags?.[k] !== false} onSwitch={(on) => flip(k, on)} />)}
      {errs.data?.errors.length ? <View style={{ paddingHorizontal: EDGE }}><Head>{t('pnErrors')}</Head><View style={{ gap: 12 }}>{errs.data.errors.slice(0, 30).map((e) => <Plate key={e.id}><T weight="medium" size={14.5} numberOfLines={3} style={{ writingDirection: 'ltr', textAlign: 'left' }}>{e.message}</T><T muted size={13} style={{ marginTop: 4 }}>{n2(e.count)} · {ago(e.last_at)}</T><Two><Pill flex quiet label={t('pnFixed')} onPress={async () => { if (await run(by('app/errors/' + e.id), 'DELETE')) errs.load(); }} /></Two></Plate>)}</View></View> : null}
    </ScrollView>
  );
}
