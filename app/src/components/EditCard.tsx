// One thing about your Waves profile, typed in a card over the keyboard: your name, @username, bio or links. Its rule stands
// under the field, then what's wrong with it; Save puts it on the profile at once.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, TextInput, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { myArtist, saveBio, saveLinks, wholeLink, type Mine } from '../lib/myProfile';
import { sayWhy } from '../lib/sayWhy';
import { useSettings } from '../lib/settings';
import { cleanUsername } from '../lib/usernameCheck';
import { Icon, Press, T } from './ui';

export type What = 'name' | 'username' | 'bio' | 'links';
type State = '' | 'checking' | 'free' | 'taken' | 'invalid';
const BIO = 160, LINKS = 5;
export const bareLink = (l: string) => l.replace(/^https?:\/\//i, '');

export function EditCard({ what, mine, onTyped, onDone, dirty }: { what: What; /** What's there now (null: not read yet; nothing is saved over what was never read). */ mine: Mine | null; /** As it's typed: the large name and @username follow. */ onTyped: (v: string) => void; onDone: () => void; /** Whether something would be lost by leaving. */ dirty: { current: boolean } }) {
  const { t, colors, font, rtl, lang } = useSettings(); const account = useAccount(); const me = account.listener; const page = myArtist(me);
  const handle = what === 'username', links = what === 'links', bio = what === 'bio'; const short = handle || what === 'name';
  const was = handle ? (page ? page.username : me?.username) || '' : what === 'name' ? (page ? page.name : me?.name) || '' : bio ? mine?.author.bio || '' : '';
  const max = handle ? (page ? 24 : 10) : bio ? BIO : 30;
  const [text, setText] = useState(was); const [list, setList] = useState<string[]>(mine?.links?.length ? mine.links.map(bareLink) : ['']);
  const [state, setState] = useState<State>(''); const [after, setAfter] = useState(''); const [saving, setSaving] = useState(false); const [wrong, setWrong] = useState('');
  // Opened before the profile was read: what's there now, never over what's being typed.
  const read = useRef(Boolean(mine));
  useEffect(() => { if (read.current || !mine || short) return; read.current = true; if (bio) setText((v) => v || mine.author.bio || ''); else setList((l) => (l.some(Boolean) ? l : mine.links?.length ? mine.links.map(bareLink) : [''])); }, [mine]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (short) api<{ nameAfter: string; usernameAfter: string }>('/api/app/w/identity', { token: account.token }).then((r) => setAfter((handle ? r.usernameAfter : r.nameAfter) || '')).catch(() => {}); }, [short, handle, account.token]);
  const value = text.trim(); const same = value === was.trim();
  // Only the capitals changed: that's free any time.
  const small = value.toLowerCase() === was.toLowerCase();
  useEffect(() => {
    setWrong('');
    if (!handle || !value || small) { setState(''); return; }
    setState('checking'); let live = true;
    const id = setTimeout(() => {
      api<any>('/api/app/w/identity?u=' + encodeURIComponent(value), { token: account.token })
        .then((r) => { if (live) setState(r.mine ? '' : r.available ? 'free' : r.reason === 'invalid' ? 'invalid' : 'taken'); }).catch(() => { if (live) setState(''); });
    }, 350);
    return () => { live = false; clearTimeout(id); };
  }, [value, handle]); // eslint-disable-line react-hooks/exhaustive-deps
  const typed = list.map((l) => l.trim()).filter(Boolean); const badLink = links && typed.some((l) => !wholeLink(l)); const whole = [...new Set(typed.map(wholeLink))];
  const changed = links ? whole.join('\n') !== (mine?.links || []).join('\n') || badLink : !same;
  const waiting = short && Boolean(after); const long = bio && text.length > BIO && text.length > was.length;
  const ready = changed && !saving && (short ? Boolean(value) && state !== 'taken' && state !== 'invalid' && state !== 'checking' && (!waiting || small) : Boolean(mine) && !long);
  dirty.current = changed && !waiting;
  const save = async () => {
    if (!ready) return; if (badLink) { setWrong(t('linkBad')); return; }
    setSaving(true); setWrong('');
    try {
      if (links) await saveLinks(account, whole); else if (bio) await saveBio(account, value);
      else if (page) await account.setInWaves(handle ? { username: value } : { name: value });
      else await (handle ? account.setUsername(value) : account.rename(value));
      dirty.current = false; onDone();
    } catch (e: any) { setWrong(sayWhy(e, t)); setSaving(false); }
  };
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const start = rtl ? 'right' as const : 'left' as const;
  const date = after ? new Date(after).toLocaleDateString(lang === 'ar' ? 'ar-u-nu-latn-ca-gregory' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  const problem = wrong || (state === 'taken' ? t('usernameNo') : state === 'invalid' ? t('usernameBad') : '');
  const rule = links ? t('linksPage') : bio ? t('bioShort') : waiting ? t(handle ? 'usernameWait' : 'nameWait', { date }) : t(handle ? 'usernameRule30' : 'nameRules');
  const web = Platform.OS === 'web' ? { outlineStyle: 'none' } : {}; const field = { flex: 1, minWidth: 0, color: waiting ? colors.muted : colors.text, ...font.semi, fontSize: 16.5, paddingVertical: 0, ...web } as any;
  const count = <T muted size={13} maxFontSizeMultiplier={1.2} style={long ? { color: colors.red } : undefined}>{text.length}/{max}</T>;
  const button = <Press haptic onPress={save} disabled={!ready} scaleTo={0.96} accessibilityLabel={t('save')} style={{ height: 42, borderRadius: 21, paddingHorizontal: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.solid, opacity: ready || saving ? 1 : 0.4 }}>{saving ? <ActivityIndicator size="small" color={colors.solidText} /> : <T weight="bold" size={15.5} maxFontSizeMultiplier={1.2} style={{ color: colors.solidText }}>{t('save')}</T>}</Press>;
  const label = t(links ? 'linkWord' : bio ? 'bioLabel' : handle ? 'usernameLabel' : 'name');
  return (
    <View style={{ borderRadius: 40, backgroundColor: colors.sheet, padding: 14, boxShadow: colors.dark ? undefined : '0px 6px 30px rgba(0,0,0,0.13)' } as any}>
      {short ? (
        <View style={{ height: 54, borderRadius: 27, backgroundColor: colors.inSheet, flexDirection: dir, alignItems: 'center', gap: 12, [rtl ? 'paddingRight' : 'paddingLeft']: 18, [rtl ? 'paddingLeft' : 'paddingRight']: 6 }}>
          <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' }}>
            {handle ? <T muted weight="semi" size={16.5}>@</T> : null}
            <TextInput autoFocus={!waiting} editable={!waiting} value={text} onChangeText={(v) => { const next = handle ? cleanUsername(v, max) : v.slice(0, max); setText(next); onTyped(next); }} autoCapitalize={handle ? 'none' : 'sentences'} autoCorrect={false} spellCheck={false} returnKeyType="done" onSubmitEditing={save} accessibilityLabel={label} selectionColor={colors.text} style={{ ...field, textAlign: handle ? 'left' : start }} />
          </View>
          {state === 'checking' ? <ActivityIndicator size="small" color={colors.muted} /> : state === 'free' ? <Icon name="w-check-b" size={18} /> : null}
          {waiting ? null : count}{button}
        </View>
      ) : bio ? (
        <View style={{ borderRadius: 27, backgroundColor: colors.inSheet, padding: 6 }}>
          <TextInput autoFocus multiline value={text} onChangeText={setText} maxLength={300} placeholder={t('bioPlaceholder')} placeholderTextColor={colors.muted} selectionColor={colors.text} accessibilityLabel={label}
            style={{ minHeight: 76, maxHeight: 170, paddingHorizontal: 12, paddingTop: 10, color: colors.text, ...font.medium, fontSize: 16.5, lineHeight: 23, textAlignVertical: 'top', textAlign: text ? undefined : start, writingDirection: 'auto', ...web } as any} />
          <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'flex-end', gap: 12 }}>{count}{button}</View>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {list.map((l, i) => {
            const no = Boolean(wrong) && Boolean(l.trim()) && !wholeLink(l);
            return (
              <View key={i} style={{ height: 50, borderRadius: 25, paddingHorizontal: 16, gap: 10, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.inSheet, borderWidth: 1.5, borderColor: no ? colors.red : 'transparent' }}>
                <Icon name="w-link" size={19} color={colors.muted} />
                <TextInput value={l} autoFocus={!l && i === list.length - 1} onChangeText={(v) => { setWrong(''); setList((x) => x.map((y, k) => (k === i ? v.replace(/\s/g, '') : y))); }} placeholder="example.com" placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} keyboardType="url" textContentType="URL" maxLength={200} returnKeyType="done" selectionColor={colors.text} accessibilityLabel={label} style={{ ...field, textAlign: 'left' }} />
                {l || list.length > 1 ? <Press onPress={() => { setWrong(''); setList((x) => { const next = x.filter((_, k) => k !== i); return next.length ? next : ['']; }); }} hitSlop={10} accessibilityLabel={t('removeWord')}><Icon name="w-close" size={18} color={colors.muted} /></Press> : null}
              </View>
            );
          })}
          <View style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6, minHeight: 42 }}>
            {list.length < LINKS && list.every((l) => l.trim()) ? <Press onPress={() => setList((x) => [...x, ''])} hitSlop={8} style={{ flexDirection: dir, alignItems: 'center', gap: 7 }}><Icon name="w-plus" size={20} /><T weight="semi" size={15.5}>{t('addLink')}</T></Press> : <View />}
            {button}
          </View>
        </View>
      )}
      <View style={{ flexDirection: dir, alignItems: 'flex-start', gap: 6, paddingHorizontal: 12, paddingTop: 10 }}>
        {problem ? <Icon name="w-warning" size={16} color={colors.red} /> : null}
        <T size={13.5} muted={!problem} weight={problem ? 'semi' : 'regular'} style={{ flex: 1, lineHeight: 18, textAlign: start }}>{problem || rule}</T>
      </View>
    </View>
  );
}
