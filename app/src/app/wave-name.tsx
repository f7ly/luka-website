// Your name or @username in Waves, on a page of its own, like TikTok's: what the rule is, the field, whether it's free as
// you type, and Save.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { myArtist } from '../lib/myProfile';
import { api } from '../lib/api';
import { sayWhy } from '../lib/sayWhy';
import { useSettings } from '../lib/settings';
import { cleanUsername } from '../lib/usernameCheck';

type State = '' | 'checking' | 'free' | 'taken' | 'invalid';
export default function WaveName() {
  const { what } = useLocalSearchParams<{ what: string }>();
  const handle = what === 'username';
  const { t, colors, font, rtl, lang } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const me = account.listener;
  const page = myArtist(me);
  const was = (handle ? (page ? page.username : me?.username) : page ? page.name : me?.name) || '';
  const max = handle ? (page ? 24 : 10) : 30;
  const [text, setText] = useState(was);
  const [state, setState] = useState<State>('');
  const [after, setAfter] = useState('');
  const [saving, setSaving] = useState(false);
  const [wrong, setWrong] = useState('');
  useEffect(() => { api<{ nameAfter: string; usernameAfter: string }>('/api/app/w/identity', { token: account.token }).then((r) => setAfter((handle ? r.usernameAfter : r.nameAfter) || '')).catch(() => {}); }, [handle, account.token]);
  const value = text.trim();
  // Only the capitals changed: that's free any time.
  const same = value === was;
  const small = value.toLowerCase() === was.toLowerCase();
  useEffect(() => {
    setWrong('');
    if (!handle || !value || small) { setState(''); return; }
    setState('checking');
    let live = true;
    const id = setTimeout(() => {
      api<any>('/api/app/w/identity?u=' + encodeURIComponent(value), { token: account.token })
        .then((r) => { if (live) setState(r.mine ? '' : r.available ? 'free' : r.reason === 'invalid' ? 'invalid' : 'taken'); }).catch(() => { if (live) setState(''); });
    }, 350);
    return () => { live = false; clearTimeout(id); };
  }, [value, handle]); // eslint-disable-line react-hooks/exhaustive-deps
  const waiting = Boolean(after);
  const bad = state === 'taken' || state === 'invalid';
  const ready = Boolean(value) && !same && !bad && state !== 'checking' && !saving && (!waiting || small);
  const save = async () => {
    if (!ready) return;
    setSaving(true);
    try {
      if (page) await account.setInWaves(handle ? { username: value } : { name: value });
      else await (handle ? account.setUsername(value) : account.rename(value));
      router.back();
    } catch (e: any) { setWrong(sayWhy(e, t)); } finally { setSaving(false); }
  };
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const start = rtl ? 'right' as const : 'left' as const;
  const date = after ? new Date(after).toLocaleDateString(lang === 'ar' ? 'ar-u-nu-latn-ca-gregory' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  const problem = wrong || (state === 'taken' ? t('usernameNo') : state === 'invalid' ? t('usernameBad') : '');
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top + 8, paddingHorizontal: 16 }}>
      <View style={{ flexDirection: dir, justifyContent: 'space-between', alignItems: 'center', height: 40 }}>
        <Press onPress={() => router.back()} hitSlop={10}><T size={16}>{t('cancel')}</T></Press>
        <Press onPress={save} disabled={!ready} hitSlop={10}>{saving ? <ActivityIndicator size="small" /> : <T weight="bold" size={16} style={{ color: colors.brandInk, opacity: ready ? 1 : 0.4 }}>{t('save')}</T>}</Press>
      </View>
      <T weight="bold" size={24} style={{ marginTop: 22, textAlign: start }}>{handle ? t('usernameLabel') : t('name')}</T>
      <T muted size={14.5} style={{ marginTop: 10, lineHeight: 21, textAlign: start }}>{waiting ? t(handle ? 'usernameWait' : 'nameWait', { date }) : t(handle ? 'usernameRule30' : 'nameRules')}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18, height: 50, borderRadius: 10, paddingHorizontal: 14, backgroundColor: colors.raised, borderWidth: 1, borderColor: problem ? colors.red : 'transparent' }}>
        <TextInput autoFocus={!waiting} editable={!waiting} value={text} onChangeText={(v) => setText(handle ? cleanUsername(v, max) : v.slice(0, max))} autoCapitalize={handle ? 'none' : 'sentences'} autoCorrect={false} spellCheck={false} returnKeyType="done" onSubmitEditing={save}
          accessibilityLabel={handle ? t('usernameLabel') : t('name')} selectionColor={colors.brandInk}
          style={{ flex: 1, color: waiting ? colors.muted : colors.text, fontFamily: font.medium, fontSize: 16.5, paddingVertical: 0, textAlign: handle ? 'left' : start, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
        {state === 'checking' ? <ActivityIndicator size="small" color={colors.muted} /> : state === 'free' ? <Icon name="checkmark" size={20} color="#20c55e" /> : null}
        {text && !waiting ? <Press onPress={() => setText('')} hitSlop={10} accessibilityLabel={t('clear')}><Icon name="close-circle" size={20} color={colors.muted} /></Press> : null}
      </View>
      <View style={{ flexDirection: dir, justifyContent: 'space-between', marginTop: 9 }}>
        {handle ? <T muted weight="bold" size={13}>{value ? '@' + value : ''}</T> : <View />}
        <T muted size={13}>{text.length}/{max}</T>
      </View>
      {problem ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 6, marginTop: 14 }}><Icon name="warning" size={15} color={colors.red} /><T size={14} style={{ color: colors.red, flex: 1, textAlign: start }}>{problem}</T></View> : null}
    </View>
  );
}
