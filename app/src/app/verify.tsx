// Asking to be verified: what it gives, the list of what's needed, the accounts, the ID and its photo, then where the request is
// and what was decided. The links are kept while it isn't sent; the photo of the ID never is.
import AsyncStorage from '../lib/storage';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeInLeft, FadeInRight } from 'react-native-reanimated';
import { IdCamera } from '../components/IdCamera';
import { IdCheck } from '../components/IdCheck';
import { Panel } from '../components/Panel';
import type { IconName } from '../components/icons';
import { Icon, Press, T } from '../components/ui';
import { Big, Cards, Cross, Foot, Head, Line, SealedFace, SITE_LOOK, Tick, useLook, VERIFY, WRONG, type Asked, type Verify } from '../components/VerifyParts';
import { toast } from '../components/WaveSheets';
import { inWaves, useAccount } from '../lib/account';
import { absolute as absoluteUrl, api, peek } from '../lib/api';
import { goBack } from '../lib/goBack';
import type { WordKey } from '../lib/i18n';
import { forget, sendVerify, type IdKind, type IdPhoto } from '../lib/idPhoto';
import { myArtist } from '../lib/myProfile';
import { dayAndTime, dayMonthYear, monthYear, shortDate } from '../lib/saudiDate';
import { useSettings } from '../lib/settings';
import { cleanLinks, linkOn, SITES, type Site } from '../lib/verifyLinks';

type Step = 'start' | 'list' | 'links' | 'id' | 'camera' | 'check' | 'state';
const IDS: [IdKind, IconName, WordKey][] = [['national', 'w-id-card', 'idNational'], ['residence', 'w-house', 'idResidence'], ['passport', 'w-passport', 'idPassport'], ['licence', 'w-licence', 'idLicence']];
const WHY: Record<string, [IconName, WordKey, WordKey | '']> = { id: ['w-id-card', 'whyId', 'whyIdMore'], links: ['w-link', 'whyLinks', 'whyLinksMore'], young: ['w-id-card', 'whyYoung', 'whyYoungMore'], unknown: ['w-link', 'whyUnknown', 'whyUnknownMore'], late: ['w-clock', 'whyLate', 'whyLateMore'] };

export default function VerifyPage() {
  const { t, colors, lang, rtl } = useSettings(); const look = useLook(); const nav = useNavigation(); const account = useAccount(); const { token } = account;
  const person = account.listener?.artist ? inWaves(account.listener.artist) : account.listener; const me = Number(account.listener?.id) || 0; const face = person?.avatar ? absoluteUrl(person.avatar) : ''; const draft = 'luka.verify.' + me;
  const [data, setData] = useState<Verify | null>(() => peek<Verify>(VERIFY, token) || null); const [trying, setTrying] = useState(false);
  const [step, setStep] = useState<Step>('start'); const [way, setWay] = useState(1); const began = useRef(false);
  const [links, setLinks] = useState<Partial<Record<Site, string>>>({}); const [left, setLeft] = useState<Partial<Record<Site, boolean>>>({}); const [id, setId] = useState<IdKind>('national'); const [photo, setPhoto] = useState<IdPhoto | null>(null);
  const [covering, setCovering] = useState(false); const [busy, setBusy] = useState(false); const [details, setDetails] = useState(false); const photoNow = useRef<IdPhoto | null>(null); photoNow.current = photo;
  const asked = data?.asked || null; 
  // Verified: the page says so and since when. (The owner's accounts can still try asking: a long press on the picture.)
  const marked = Boolean(data?.marked && data.mark && !trying && (!data.again || !asked || asked.status === 'yes'));

  const place = (d: Verify | null) => { if (!d || began.current) return; began.current = true; if (d.asked) { setStep('state'); setId((d.asked.idKind as IdKind) || 'national'); } };
  const load = useCallback(() => api<Verify>(VERIFY, { token }).then((d) => { setData(d); place(d); }).catch(() => {}), [token]); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusEffect(useCallback(() => { place(data); load(); const every = setInterval(load, 20000); return () => clearInterval(every); }, [load])); // eslint-disable-line react-hooks/exhaustive-deps
  // What was typed before, or what was sent the last time.
  const filled = useRef(false);
  useEffect(() => { if (!data || filled.current) return; filled.current = true; AsyncStorage.getItem(draft).then((v) => { const kept = v ? JSON.parse(v) : null; setLinks(kept || data.asked?.links || {}); }).catch(() => {}); }, [Boolean(data)]); // eslint-disable-line react-hooks/exhaustive-deps
  const drop = () => { forget(photoNow.current?.uri); setPhoto(null); };
  useEffect(() => () => forget(photoNow.current?.uri), []);

  const fixing = asked?.status === 'no' && Boolean(asked.fix?.length) && !asked.againAt; const known = fixing && asked!.ageOk && !asked!.fix!.includes('id');
  const good = cleanLinks(links); const linked = Object.keys(good.links).length > 0 && !good.wrong.length; const mailed = Boolean(data?.email);
  const go = (to: Step, forward = true) => { setWay(forward ? 1 : -1); setStep(to); };
  const back = () => {
    if (busy) return;
    if (step === 'check') { if (covering) return; drop(); go('camera', false); } else if (step === 'camera') go('id', false); else if (step === 'id') go(fixing && !asked!.fix!.includes('links') ? 'state' : 'list', false);
    else if (step === 'links') go(fixing ? 'state' : 'list', false); else if (step === 'list') go(asked ? 'state' : 'start', false); else goBack();
  };
  // A swipe back goes one step back, like the arrow; the page itself is only left from its first step.
  const first = step === 'start' || step === 'state';
  useEffect(() => { nav.setOptions({ gestureEnabled: first && !busy }); }, [first, busy]); // eslint-disable-line react-hooks/exhaustive-deps
  const backNow = useRef(back); backNow.current = back;
  useEffect(() => { const s = BackHandler.addEventListener('hardwareBackPress', () => { backNow.current(); return true; }); return () => s.remove(); }, []);

  const send = async (uri?: string) => {
    setBusy(true);
    try {
      const r = await sendVerify(token, good.links, known ? '' : id, uri); drop(); setCovering(false); AsyncStorage.removeItem(draft).catch(() => {});
      setData((d) => ({ ...(d as Verify), asked: r.asked })); go('state');
    } catch (e: any) { toast(e?.message || t('somethingWrong')); if (e?.status === 409) load(); } finally { setBusy(false); }
  };
  /** On to what's still missing. */
  const next = () => { if (!mailed) router.push('/change-email' as any); else if (!linked) go('links'); else if (known) send(); else go('id'); };
  const typed = (s: Site, v: string) => { const all = { ...links, [s]: v }; setLinks(all); AsyncStorage.setItem(draft, JSON.stringify(all)).catch(() => {}); };
  const withdraw = () => Alert.alert(t('withdrawAsk'), t('withdrawNote'), [{ text: t('cancel'), style: 'cancel' }, { text: t('withdrawWord'), onPress: async () => {
    setDetails(false); try { await api(VERIFY + '/withdraw', { method: 'POST', token }); setData((d) => ({ ...(d as Verify), asked: null })); go('start', false); load(); } catch (e: any) { toast(e?.message || t('somethingWrong')); load(); }
  } }]);
  const remind = async () => { setBusy(true); try { await api(VERIFY + '/remind', { method: 'POST', token }); setData((d) => ({ ...(d as Verify), asked: { ...d!.asked!, remind: true } })); } catch (e: any) { toast(e?.message || t('somethingWrong')); } finally { setBusy(false); } };

  const scroll = (children: React.ReactNode) => <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>{children}</ScrollView>;
  const words = { textAlign: rtl ? 'right' as const : 'left' as const };
  const benefit = (icon: IconName, title: string, more: string) => (
    <View key={title} style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 18, marginBottom: 22, alignItems: 'flex-start' }}><Icon name={icon} size={28} /><View style={{ flex: 1 }}><T weight="semi" size={17} style={words}>{title}</T><T size={15} style={{ lineHeight: 20, marginTop: 2, color: look.soft, ...words }}>{more}</T></View></View>
  );
  const step1 = () => <>
    <Head close onBack={goBack} />
    {scroll(<>
      <View style={{ marginTop: 18 }}><SealedFace uri={face} name={person?.name || ''} size={128} seal={44} /></View>
      <Big title={t('getVerified')} more={t('getVerifiedMore')} style={{ marginTop: 30 }} />
      <View style={{ marginTop: 44, marginHorizontal: 32 }}>{benefits()}</View>
    </>)}
    <Foot label={t('continue')} onPress={() => go('list')} second={t('notRightNow')} onSecond={goBack} />
  </>;
  const step2 = () => <>
    <Head onBack={back} />
    {scroll(<>
      <Big title={t('confirmItsYou')} more={t('twoMinutes')} style={{ marginTop: 20 }} />
      <Cards style={{ marginTop: 30 }}>
        <Line tall={68} icon="w-letter" title={t('emailLabel')} more={mailed ? '\u2066' + data!.email + '\u2069' : t('addEmail')} end={mailed ? <Tick /> : undefined} go={!mailed} onPress={mailed ? undefined : () => router.push('/change-email' as any)} />
        {data?.phoneOn ? <Line tall={68} icon="w-phone" title={t('phoneNumber')} more={data.phone ? '\u2066' + data.phone + '\u2069' : t('addWord2')} end={data.phone ? <Tick /> : undefined} go={!data.phone} onPress={data.phone ? undefined : () => router.push({ pathname: '/phone', params: { link: '1' } } as any)} /> : null}
        <Line tall={68} icon="w-link" title={t('yourAccounts')} more={linked ? Object.keys(good.links).map((s) => t(SITE_LOOK[s as Site].name)).join(lang === 'ar' ? '، ' : ', ') : t('addYourLinks')} end={linked ? <Tick /> : undefined} go={!linked} onPress={() => go('links')} />
        <Line tall={68} icon="w-id-card" title={t('yourId')} more={t(known ? 'ageConfirmed' : 'takeAPhoto')} end={known ? <Tick /> : undefined} go={!known} onPress={known ? undefined : () => (linked ? go('id') : go('links'))} />
      </Cards>
    </>)}
    <Foot busy={busy} label={t(mailed && linked && known ? 'send' : 'continue')} onPress={next} />
  </>;
  const step3 = () => <>
    <Head onBack={back} />
    {scroll(<>
      <Big title={t('yourAccounts')} more={t('addAtLeastOne')} style={{ marginTop: 20 }} />
      <Cards style={{ marginTop: 30 }}>{SITES.map((s) => { const v = links[s] || ''; const ok = Boolean(linkOn(s, v)); return (
        <View key={s} style={{ height: 62, paddingHorizontal: 16, gap: 16, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' }}>
          <View style={{ width: 30, alignItems: 'center' }}><Icon name={SITE_LOOK[s].icon} size={25} /></View>
          <Field value={v} onChange={(x) => typed(s, x)} hint={t(SITE_LOOK[s].hint)} onLeave={() => setLeft((l) => ({ ...l, [s]: true }))} onHere={() => setLeft((l) => ({ ...l, [s]: false }))} dim={look.dim} />
          {ok ? <Tick /> : v.trim() && left[s] ? <Cross /> : null}
        </View>); })}</Cards>
      {good.wrong.some((s) => left[s]) ? <T size={14} style={{ marginTop: 14, marginHorizontal: 24, lineHeight: 19, color: WRONG, ...words }}>{t('linkNotRight', { site: t(SITE_LOOK[good.wrong.find((s) => left[s])!].name) })}</T> : null}
    </>)}
    <Foot busy={busy} label={t('continue')} off={!linked} onPress={() => (known ? send() : mailed ? go('id') : go('list', false))} />
  </>;
  const step4 = () => <>
    <Head onBack={back} />
    {scroll(<>
      <Big title={t('chooseId')} more={t('onlyBirthDate')} style={{ marginTop: 20 }} />
      <Cards style={{ marginTop: 30 }}>{IDS.map(([k, icon, name]) => <Line key={k} tall={62} icon={icon} title={t(name)} choice={id === k} onPress={() => setId(k)} end={<View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: id === k ? 7 : 2, borderColor: id === k ? colors.solidInk : look.ring }} />} />)}</Cards>
      <View style={{ marginTop: 25, marginHorizontal: 24, gap: 10, flexDirection: rtl ? 'row-reverse' : 'row' }}><Icon name="w-lock" size={18} color={look.soft} /><T size={14} style={{ flex: 1, lineHeight: 19, color: look.soft, ...words }}>{t('idPrivacy')}</T></View>
    </>)}
    <Foot label={t('takePhoto2')} onPress={() => go('camera')} />
  </>;
  const stage = (a: Asked) => { const rows: [string, string, 'done' | 'now' | 'later'][] = [[t('stageSent'), dayAndTime(a.sentAt, lang), 'done'], [t('stageReview'), t('usuallyTwoDays'), 'now'], [t('stageDecision'), '', 'later']]; return (
    <View style={{ marginTop: 46, marginHorizontal: 20, borderRadius: 20, paddingTop: 20, paddingHorizontal: 18, paddingBottom: 18, backgroundColor: look.card }}>{rows.map(([title, more, at], i) => (
      <View key={title} style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 16 }}>
        <View style={{ width: 24, alignItems: 'center' }}>
          <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: at === 'done' ? colors.solidInk : 'transparent', borderWidth: at === 'done' ? 0 : 2, borderColor: at === 'now' ? colors.solidInk : look.later }}>{at === 'done' ? <Icon name="w-check-b" size={15} color={colors.dark ? '#000' : '#fff'} /> : at === 'now' ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.solidInk }} /> : null}</View>
          {i < 2 ? <View style={{ width: 2, height: 34, marginVertical: 4, backgroundColor: at === 'done' ? colors.solidInk : look.later }} /> : null}
        </View>
        <View style={{ flex: 1 }}><T weight="semi" size={16.5} style={{ lineHeight: 24, color: at === 'later' ? look.soft : colors.text, ...words }}>{title}</T>{more ? <T size={14} style={{ color: look.soft, ...words }}>{more}</T> : null}</View>
      </View>))}</View>); };
  const step7 = (a: Asked) => <>
    <Head title={t('verification')} onBack={goBack} />
    {scroll(<>
      <View style={{ marginTop: 28 }}><SealedFace uri={face} name={person?.name || ''} size={96} /></View><Big title={t('requestIsIn')} more={t('youllGetNote')} style={{ marginTop: 26 }} />
      {stage(a)}<Cards style={{ marginTop: 40 }}><Line icon="w-id-card" title={t('requestDetails')} go onPress={() => setDetails(true)} /></Cards>
    </>)}
    <Foot label={t('done')} onPress={goBack} />
    <Panel open={details} onClose={() => setDetails(false)} head={<T weight="bold" size={20} style={{ textAlign: 'center', marginTop: 14, marginBottom: 16 }}>{t('requestDetails')}</T>}>
      <ScrollView bounces={false} style={{ flexGrow: 0 }}>
        <Cards dark style={{ marginHorizontal: 14 }}>{[<Line key="at" icon="w-clock" title={t('stageSent')} more={dayAndTime(a.sentAt, lang)} />, ...SITES.filter((s) => a.links[s]).map((s) => <Line key={s} icon={SITE_LOOK[s].icon} title={t(SITE_LOOK[s].name)} more={'\u2066' + a.links[s] + '\u2069'} />), a.idKind ? <Line key="id" icon={IDS.find(([k]) => k === a.idKind)?.[1] || 'w-id-card'} title={t(IDS.find(([k]) => k === a.idKind)?.[2] || 'yourId')} /> : null]}</Cards>
        <Press onPress={withdraw} hitSlop={8} scaleTo={0.97} style={{ alignSelf: 'center', paddingVertical: 20 }}><T weight="semi" size={16.5} style={{ color: WRONG }}>{t('withdrawRequest')}</T></Press>
      </ScrollView>
    </Panel>
  </>;
  const step9 = (a: Asked) => {
    const own = a.reason === 'own' || !WHY[a.reason || '']; const [icon, title, more] = own ? ['w-info' as IconName, 'whyOwn' as WordKey, '' as const] : WHY[a.reason!]; const fix = a.againAt ? [] : a.fix || []; const waited = !fix.length && !a.againAt;
    const fine = [['w-letter', t('emailLabel'), true], ['w-link', t('yourAccounts'), !fix.includes('links') && a.reason !== 'links'], ['w-id-card', t('yourId'), a.ageOk && !fix.includes('id')]] as [IconName, string, boolean][];
    return <>
      <Head title={t('verification')} onBack={goBack} />
      {scroll(<>
        <View style={{ marginTop: 28 }}><SealedFace uri={face} name={person?.name || ''} size={96} seal={34} grey /></View>
        <Big title={t('notThisTime')} more={a.againAt ? t('applyAgainOn', { date: shortDate(a.againAt, lang) }) : waited ? t('sys_verifyAgain') : t(fix.length > 1 ? 'twoThingsToFix' : 'oneThingToFix')} style={{ marginTop: 26 }} />
        <Cards title={t('whyWord')} style={{ marginTop: a.againAt ? 50 : 40 }}><Line tall={68} icon={icon} title={own ? a.words || t('whyOwn') : t(title)} more={own || !more ? undefined : t(more)} end={<Cross />} /></Cards>
        {fix.length ? <Cards title={t('whatsFine')} style={{ marginTop: 18 }}>{fine.filter(([, , ok]) => ok).map(([i, name]) => <Line key={name} tall={54} icon={i} title={name} end={<Tick />} />)}</Cards>
          : <Cards style={{ marginTop: 24 }}><Line icon="w-id-card" title={t('yourIdPhoto')} end={<T size={15} style={{ color: look.soft }}>{t('deletedWord')}</T>} /></Cards>}
      </>)}
      {fix.length ? <Foot busy={busy} label={t('fixAndSend')} onPress={() => (fix.includes('links') ? go('links') : linked && mailed ? go('id') : go('list'))} second={t('contactSupport')} onSecond={() => router.push('/support' as any)} />
        : waited ? <Foot label={t('applyAgain')} onPress={() => go('list')} second={t('contactSupport')} onSecond={() => router.push('/support' as any)} />
          : <Foot busy={busy} off={a.remind} label={t(a.remind ? 'reminderSet' : 'remindMe')} onPress={remind} second={t('contactSupport')} onSecond={() => router.push('/support' as any)} />}
    </>;
  };
  const benefits = () => <>{benefit('w-sure', t('benefitMark'), t('benefitMarkMore'))}{benefit('w-search', t('benefitFind'), t('benefitFindMore'))}{benefit('w-lock', t('benefitSafe'), t('benefitSafeMore'))}</>;
  const done = () => { const { kind, at, month, accounts } = data!.mark!; const page = myArtist(account.listener); return <>
    <Head title={t('verification')} onBack={goBack} />
    {scroll(<>
      <Press onPress={() => {}} onLongPress={data?.again ? () => { setTrying(true); go(asked && asked.status !== 'yes' ? 'state' : 'start'); } : undefined} scaleTo={1} accessibilityRole="image" accessibilityLabel={person?.name || ''} style={{ marginTop: 28, alignSelf: 'center' }}><SealedFace uri={face} name={person?.name || ''} size={128} seal={44} tone={page?.verified || account.listener?.verified || true} owner={Boolean(page?.owner)} /></Press>
      <Big title={t('youAreVerified')} more={at ? t('verifiedOn', { date: dayMonthYear(at, lang) }) : month ? t('verifiedSince', { date: monthYear(month, lang) }) : undefined} style={{ marginTop: 30 }} />
      <Cards style={{ marginTop: 34 }}>{[
        <Line key="who" icon="w-at" title={t('usernameLabel')} end={<T size={15} numberOfLines={1} style={{ color: look.soft, flexShrink: 1 }}>{'\u2066@' + (person?.username || '') + '\u2069'}</T>} />,
        <Line key="kind" icon="w-person" title={t('account')} end={<T size={15} style={{ color: look.soft }}>{t(kind === 'official' ? 'labelOfficial' : kind === 'company' ? 'labelCompany' : kind === 'artist' ? 'labelArtist' : 'personWord')}</T>} />,
        accounts.length ? <Line key="links" icon="w-link" title={t('accountsWord')} end={<T size={15} numberOfLines={2} style={{ color: look.soft, flexShrink: 1, maxWidth: 190 }}>{accounts.map((s) => t(SITE_LOOK[s].name)).join(lang === 'ar' ? '، ' : ', ')}</T>} /> : null]}</Cards>
      <View style={{ marginTop: 34, marginHorizontal: 32 }}>{benefits()}</View>
    </>)}
    <Foot label={t('done')} onPress={goBack} />
  </>; };

  const body = !data ? <><Head onBack={goBack} /><ActivityIndicator color={colors.muted} style={{ marginTop: 120 }} /></> : marked ? done()
    : !data.can ? <><Head title={t('verification')} onBack={goBack} /><Big title={t('notVerified')} more={t('yourAccountIsNotVerified')} style={{ marginTop: 120 }} /></>
      : step === 'camera' ? <IdCamera onClose={back} onPhoto={(p) => { setPhoto(p); go('check'); }} /> : step === 'check' && photo ? <IdCheck key={photo.uri} photo={photo} onUse={send} onRetake={() => { if (!busy) { drop(); setCovering(false); go('camera', false); } }} onCovering={setCovering} />
        : step === 'links' ? step3() : step === 'id' ? step4() : step === 'list' ? step2() : step === 'state' && asked?.status === 'open' ? step7(asked) : step === 'state' && asked?.status === 'no' ? step9(asked) : step1();
  const from = (way > 0) !== rtl ? FadeInRight : FadeInLeft;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page, ...(step === 'camera' ? {} : { maxWidth: 620, width: '100%', alignSelf: 'center' }) }}>
      {first ? <View style={{ flex: 1 }}>{body}</View> : <Animated.View key={step} entering={from.duration(200).withInitialValues({ opacity: 0, transform: [{ translateX: ((way > 0) !== rtl ? 1 : -1) * 28 }] })} style={{ flex: 1 }}>{body}</Animated.View>}
    </KeyboardAvoidingView>
  );
}

function Field({ value, onChange, hint, onLeave, onHere, dim }: { value: string; onChange: (v: string) => void; hint: string; onLeave: () => void; onHere: () => void; dim: string }) {
  const { colors, font, rtl } = useSettings();
  return <TextInput value={value} onChangeText={onChange} onBlur={onLeave} onFocus={onHere} placeholder={hint} placeholderTextColor={dim} accessibilityLabel={hint} autoCapitalize="none" autoCorrect={false} spellCheck={false} keyboardType="url" textContentType="URL" returnKeyType="done" maxLength={300} numberOfLines={1}
    style={{ flex: 1, minWidth: 0, height: 62, paddingVertical: 0, fontSize: 16.5, color: colors.text, ...(value ? font.medium : font.regular), textAlign: rtl && !value ? 'right' : 'left', writingDirection: value ? 'ltr' : rtl ? 'rtl' : 'ltr', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />;
}
