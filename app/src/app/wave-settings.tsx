// Waves settings and privacy, like TikTok's: a private account, who can comment, mention you,
// message you and use your waves in a duet or stitch, downloads, showing your liked waves, and
// comment filters (hide comments with words you choose).
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassIcon, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';

type S = { private: boolean; comments: string; mentions: string; messages: string; duets: string; downloads: boolean; show_liked: boolean; filter_words: string[]; filter_spam: boolean };

export default function WaveSettings() {
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [s, setS] = useState<S | null>(peek<{ settings: S }>('/api/app/w/settings', account.token)?.settings || null);
  const [word, setWord] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { api<{ settings: S }>('/api/app/w/settings', { token: account.token }).then((r) => setS(r.settings)).catch(() => {}); }, [account.token]);
  const save = (patch: Partial<S>) => {
    setS((x) => (x ? { ...x, ...patch } : x));
    api('/api/app/w/settings', { method: 'PATCH', body: patch, token: account.token }).catch(() => {});
  };
  if (!s) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  const section = (title: string) => <T muted weight="bold" size={12} style={{ marginTop: 22, marginBottom: 6, paddingHorizontal: 16 }}>{title}</T>;
  const toggle = (icon: any, label: string, hint: string, value: boolean, onChange: (v: boolean) => void) => (
    <View style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 }}>
      <Icon name={icon} size={20} />
      <View style={{ flex: 1, gap: 2 }}><T weight="medium" size={15}>{label}</T>{hint ? <T muted size={12}>{hint}</T> : null}</View>
      <Switch value={value} onValueChange={onChange} />
    </View>
  );
  const choice = (key: keyof S, icon: any, label: string, options: [string, string][]) => {
    const value = String(s[key]);
    return (
      <View>
        <Press onPress={() => setOpen(open === key ? null : (key as string))} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13 }}>
          <Icon name={icon} size={20} />
          <T weight="medium" size={15} style={{ flex: 1 }}>{label}</T>
          <T muted size={14}>{options.find(([k]) => k === value)?.[1] || ''}</T>
          <Icon name={open === key ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
        </Press>
        {open === key ? options.map(([k, l]) => (
          <Press key={k} onPress={() => { save({ [key]: k } as any); setOpen(null); }} style={{ flexDirection: dir, alignItems: 'center', paddingHorizontal: 48, paddingVertical: 11 }}>
            <T size={15} style={{ flex: 1 }}>{l}</T>
            {value === k ? <Icon name="checkmark" size={18} color="#fe2c55" /> : null}
          </Press>
        )) : null}
      </View>
    );
  };
  const who: [string, string][] = [['everyone', t('everyone')], ['followers', t('followersOnly')], ['none', t('noOne')]];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center' }}>
        <GlassIcon icon="chevron-back" flip onPress={() => router.back()} label={t('back')} />
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('privacyTitle')}</T>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 60 }}>
        {section(t('discoverability'))}
        {toggle('lock-closed-outline', t('privateAccount'), t('privateAccountHint'), s.private, (v) => save({ private: v }))}
        {toggle('heart-outline', t('showLikedWaves'), t('showLikedHint'), s.show_liked, (v) => save({ show_liked: v }))}
        {section(t('interactions'))}
        {choice('comments', 'chatbubble-outline', t('whoCanComment'), [['everyone', t('everyone')], ['followers', t('followersOnly')], ['off', t('noOne')]])}
        {choice('mentions', 'at-outline', t('whoCanMention'), who)}
        {choice('messages', 'paper-plane-outline', t('whoCanMessage'), [['everyone', t('everyone')], ['followers', t('peopleYouFollowOnly')], ['none', t('noOne')]])}
        {choice('duets', 'albums-outline', t('whoCanDuet'), who)}
        {toggle('download-outline', t('allowDownloads'), t('allowDownloadsWavesHint'), s.downloads, (v) => save({ downloads: v }))}
        {section(t('commentFilters'))}
        {toggle('shield-checkmark-outline', t('filterSpam'), t('filterSpamHint'), s.filter_spam, (v) => save({ filter_spam: v }))}
        <View style={{ paddingHorizontal: 16, gap: 8, marginTop: 6 }}>
          <T weight="medium" size={15}>{t('filterWords')}</T>
          <T muted size={12}>{t('filterWordsHint')}</T>
          <View style={{ flexDirection: dir, gap: 8 }}>
            <TextInput value={word} onChangeText={setWord} placeholder={t('addWord')} placeholderTextColor={colors.faint} maxLength={30}
              onSubmitEditing={() => { const w = word.trim(); if (w) { save({ filter_words: [...new Set([...s.filter_words, w.toLowerCase()])] }); setWord(''); } }}
              style={{ flex: 1, height: 40, paddingHorizontal: 12, borderRadius: 8, backgroundColor: colors.raised, color: colors.text, fontFamily: font.medium, fontSize: 14, outlineStyle: 'none' } as any} />
            <Press onPress={() => { const w = word.trim(); if (w) { save({ filter_words: [...new Set([...s.filter_words, w.toLowerCase()])] }); setWord(''); } }} style={{ paddingHorizontal: 14, height: 40, borderRadius: 8, backgroundColor: colors.text, justifyContent: 'center' }}>
              <T weight="bold" size={13} style={{ color: colors.bg }}>{t('add')}</T>
            </Press>
          </View>
          <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 6 }}>
            {s.filter_words.map((w) => (
              <Press key={w} onPress={() => save({ filter_words: s.filter_words.filter((x) => x !== w) })} style={{ flexDirection: dir, alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 30, borderRadius: 15, backgroundColor: colors.raised }}>
                <T size={13}>{w}</T><Icon name="close" size={13} color={colors.muted} />
              </Press>
            ))}
          </View>
        </View>
        {section(t('more'))}
        <Press onPress={() => router.push('/wave-activity')} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13 }}>
          <Icon name="notifications-outline" size={20} /><T weight="medium" size={15} style={{ flex: 1 }}>{t('activity')}</T><Icon name="chevron-forward" flip size={16} color={colors.muted} />
        </Press>
        <Press onPress={() => router.push({ pathname: '/wave', params: { list: 'saved' } })} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13 }}>
          <Icon name="bookmark-outline" size={20} /><T weight="medium" size={15} style={{ flex: 1 }}>{t('savedWaves')}</T><Icon name="chevron-forward" flip size={16} color={colors.muted} />
        </Press>
      </ScrollView>
    </View>
  );
}
