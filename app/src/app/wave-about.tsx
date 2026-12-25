// Your bio or your links in Waves, each on a page of its own like the name and @username (see wave-name.tsx).
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, Press, T } from '../components/ui';
import { MenuSheet, ToastHost } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { mineNow, myPath, saveBio, saveLinks, wholeLink, type Mine } from '../lib/myProfile';
import { sayWhy } from '../lib/sayWhy';
import { useSettings } from '../lib/settings';

const MAX = 160, LINKS = 5;
const bare = (l: string) => l.replace(/^https?:\/\//i, '');
export default function WaveAbout() {
  const { what } = useLocalSearchParams<{ what: string }>();
  const links = what === 'links';
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const kept = mineNow(account);
  const [was, setWas] = useState<Mine | null>(kept);
  const [bio, setBio] = useState(kept?.author.bio || '');
  const [list, setList] = useState<string[]>(kept?.links?.length ? kept.links.map(bare) : ['']);
  const [saving, setSaving] = useState(false);
  const [wrong, setWrong] = useState('');
  const [leaving, setLeaving] = useState(false);
  // Opened before the profile was: what's there now (never over what's being typed).
  useEffect(() => {
    if (was || !account.listener) return;
    // Nothing can be saved over what was never read: when it can't be, that's said, and it's asked for again.
    let live = true; let again: ReturnType<typeof setTimeout> | undefined; const path = myPath(account.listener);
    const read = () => api<Mine>(path, { token: account.token }).then((r) => { if (!live) return; setWrong(''); setWas(r); setBio((b) => b || r.author.bio || ''); setList((l) => (l.some(Boolean) ? l : r.links?.length ? r.links.map(bare) : [''])); }).catch((e) => { if (live) { setWrong(sayWhy(e, t)); again = setTimeout(read, 4000); } });
    read();
    return () => { live = false; clearTimeout(again); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const typed = list.map((l) => l.trim()).filter(Boolean);
  const bad = typed.some((l) => !wholeLink(l));
  const before = was?.links || [];
  const now = [...new Set(typed.map(wholeLink))];
  const changed = links ? now.join('\n') !== before.join('\n') || bad : bio.trim() !== (was?.author.bio || '').trim();
  const long = !links && bio.length > MAX && bio.length > (was?.author.bio || '').length;
  const ready = Boolean(was) && changed && !saving && !long;
  const save = async () => {
    if (!ready) return;
    if (links && bad) { setWrong(t('linkBad')); return; }
    setSaving(true); setWrong('');
    try { if (links) await saveLinks(account, now); else await saveBio(account, bio.trim()); router.back(); }
    catch (e: any) { setWrong(sayWhy(e, t)); setSaving(false); }
  };
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const start = rtl ? 'right' as const : 'left' as const;
  const box = { borderRadius: 12, backgroundColor: colors.raised, borderWidth: 1, borderColor: 'transparent' };
  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top + 8, paddingHorizontal: 16 }}>
      <View style={{ flexDirection: dir, justifyContent: 'space-between', alignItems: 'center', height: 40 }}>
        <Press onPress={() => (changed && was ? setLeaving(true) : router.back())} hitSlop={10}><T size={16}>{t('cancel')}</T></Press>
        <Press onPress={save} disabled={!ready} hitSlop={10}>{saving ? <ActivityIndicator size="small" /> : <T weight="bold" size={16} style={{ color: colors.brandInk, opacity: ready ? 1 : 0.4 }}>{t('save')}</T>}</Press>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        <T weight="bold" size={24} style={{ marginTop: 22, textAlign: start }}>{links ? t('linksLabel') : t('bioLabel')}</T>
        <T muted size={14.5} style={{ marginTop: 10, marginBottom: 18, lineHeight: 21, textAlign: start }}>{links ? t('linksPage') : t('bioShort')}</T>
        {links ? (
          <View style={{ gap: 10 }}>
            {list.map((l, i) => {
              const no = Boolean(wrong) && Boolean(l.trim()) && !wholeLink(l);
              return (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, paddingHorizontal: 14, ...box, ...(no ? { borderColor: colors.red } : {}) }}>
                  <Icon name="link-outline" size={18} color={colors.muted} />
                  <TextInput value={l} autoFocus={!l && i === list.length - 1} onChangeText={(v) => { setWrong(''); setList((x) => x.map((y, k) => (k === i ? v.replace(/\s/g, '') : y))); }} placeholder="example.com" placeholderTextColor={colors.faint}
                    autoCapitalize="none" autoCorrect={false} keyboardType="url" textContentType="URL" maxLength={200} returnKeyType="done" selectionColor={colors.brandInk} accessibilityLabel={t('linkWord')}
                    style={{ flex: 1, color: colors.text, fontFamily: font.medium, fontSize: 16, paddingVertical: 0, textAlign: 'left', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
                  {l || list.length > 1 ? <Press onPress={() => { setWrong(''); setList((x) => { const next = x.filter((_, k) => k !== i); return next.length ? next : ['']; }); }} hitSlop={10} accessibilityLabel={t('removeWord')}><Icon name="close-circle" size={20} color={colors.muted} /></Press> : null}
                </View>
              );
            })}
            {list.length < LINKS && list.every((l) => l.trim()) ? (
              <Press onPress={() => setList((x) => [...x, ''])} style={{ flexDirection: dir, alignItems: 'center', gap: 8, height: 46, paddingHorizontal: 4 }}><Icon name="add-circle" size={22} color={colors.blueInk} /><T weight="bold" size={15.5} style={{ color: '#20b8f0' }}>{t('addLink')}</T></Press>
            ) : null}
          </View>
        ) : (
          <>
            <TextInput autoFocus multiline value={bio} onChangeText={setBio} maxLength={300} placeholder={t('bioPlaceholder')} placeholderTextColor={colors.faint} selectionColor={colors.brandInk} accessibilityLabel={t('bioLabel')}
              style={{ minHeight: 116, padding: 14, ...box, ...(long ? { borderColor: colors.red } : {}), color: colors.text, fontFamily: font.medium, fontSize: 16.5, lineHeight: 23, textAlignVertical: 'top', textAlign: bio ? undefined : start, writingDirection: 'auto', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
            <T muted size={13} style={{ marginTop: 9, textAlign: rtl ? 'left' : 'right', ...(long ? { color: colors.red } : {}) }}>{bio.length}/{MAX}</T>
          </>
        )}
        {wrong ? <View style={{ flexDirection: dir, alignItems: 'center', gap: 6, marginTop: 14 }}><Icon name="warning" size={15} color={colors.red} /><T size={14} style={{ color: colors.red, flex: 1, textAlign: start }}>{wrong}</T></View> : null}
      </ScrollView>
      <MenuSheet open={leaving} onClose={() => setLeaving(false)} title={t('discardAsk')} items={[{ icon: 'exit-outline', label: t('discardWord'), danger: true, onPress: () => router.back() }]} />
      <ToastHost />
    </View>
  );
}
