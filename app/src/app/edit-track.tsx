// Edit track (like SoundCloud): Track info, Advanced and Permissions for your own song.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, Share, TextInput, View } from 'react-native';
import { Switch } from '../components/Switch';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Cover, Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';

type Edit = { id: number; title: string; description: string; genre: string; caption: string; record_label: string; explicit: number; allow_comments: number; allow_downloads: number; private: number; private_code: string | null; publish_at: string | null; artwork_url: string; released_at: string | null };
type Tab = 'info' | 'advanced' | 'permissions';
const GENRES = ['', 'Khaleeji', 'Arabic Pop', 'Tarab', 'Shailat', 'Hip-hop & Rap', 'R&B', 'Pop', 'Electronic', 'Acoustic', 'Instrumental', 'Other'];

export default function EditTrack() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [tab, setTab] = useState<Tab>('info');
  const [data, setData] = useState<Edit | null>(null);
  const [when, setWhen] = useState('');
  const [busy, setBusy] = useState(false);

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));
  useEffect(() => {
    api<{ track: Edit }>(`/api/app/s/edit/${Number(id)}`, { token: account.token })
      .then((r) => { setData(r.track); if (r.track.publish_at) { const d = new Date(r.track.publish_at); setWhen(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`); } })
      .catch((e) => { Alert.alert(e?.message || t('somethingWrong')); leave(); });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <View style={{ flex: 1, backgroundColor: colors.page, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.muted} /></View>;
  const set = (patch: Partial<Edit>) => setData({ ...data, ...patch });
  const schedule = Boolean(when);

  const save = async () => {
    let publishAt: string | null = null;
    if (schedule) {
      const m = when.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?$/);
      const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 0), Number(m[5] || 0)) : null;
      if (!d || d.getTime() < Date.now()) { Alert.alert(t('scheduleBad')); return; }
      publishAt = d.toISOString();
    }
    setBusy(true);
    try {
      await api(`/api/app/s/edit/${data.id}`, { method: 'PATCH', token: account.token, body: {
        title: data.title, description: data.description, genre: data.genre, caption: data.caption, record_label: data.record_label,
        explicit: Boolean(data.explicit), allow_comments: Boolean(data.allow_comments), allow_downloads: Boolean(data.allow_downloads),
        private: Boolean(data.private), publish_at: publishAt, released_at: data.released_at,
      } });
      leave();
    } catch (e: any) { Alert.alert(e?.message || t('somethingWrong')); }
    finally { setBusy(false); }
  };

  const field = (label: string, value: string, onChange: (v: string) => void, opts: { placeholder?: string; multiline?: boolean; required?: boolean } = {}) => (
    <View style={{ gap: 6 }}>
      <T muted size={13}>{label}{opts.required ? ' *' : ''}</T>
      <TextInput value={value} onChangeText={onChange} placeholder={opts.placeholder} placeholderTextColor={colors.faint} multiline={opts.multiline}
        style={{ minHeight: opts.multiline ? 90 : 46, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: colors.raised, color: colors.text, ...font.medium, fontSize: 15, textAlignVertical: opts.multiline ? 'top' : 'center', writingDirection: 'auto' } as any} />
    </View>
  );
  const toggle = (label: string, hint: string, on: boolean, onChange: (v: boolean) => void) => (
    <View style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <View style={{ flex: 1, gap: 3 }}><T weight="bold" size={15}>{label}</T><T muted size={12}>{hint}</T></View>
      <Switch value={on} onValueChange={onChange} />
    </View>
  );
  const choice = (label: string, hint: string, on: boolean, onPress: () => void) => (
    <Press onPress={onPress} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 10 }}>
      <View style={{ flex: 1, gap: 3 }}><T weight="bold" size={15}>{label}</T><T muted size={12}>{hint}</T></View>
      <Icon name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? colors.text : colors.faint} />
    </Press>
  );
  const card = { borderRadius: 16, backgroundColor: colors.raised, padding: 14, gap: 4 };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 16, paddingBottom: 10, flexDirection: dir, alignItems: 'center', justifyContent: 'space-between' }}>
        <Press onPress={() => leave()} hitSlop={10}><T size={16}>{t('cancel')}</T></Press>
        <T weight="bold" size={17}>{t('editTrack')}</T>
        <View style={{ width: 50 }} />
      </View>
      <View style={{ flexDirection: dir, marginHorizontal: 16, padding: 3, borderRadius: 12, backgroundColor: colors.raised }}>
        {([['info', t('trackInfo')], ['advanced', t('advanced')], ['permissions', t('permissions')]] as const).map(([key, label]) => (
          <Press key={key} onPress={() => setTab(key)} style={{ flex: 1, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === key ? colors.bg : 'transparent' }}>
            <T weight={tab === key ? 'bold' : 'medium'} size={13}>{label}</T>
          </Press>
        ))}
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 110 }} keyboardShouldPersistTaps="handled">
        {tab === 'info' ? (
          <>
            <View style={{ flexDirection: dir, alignItems: 'center', gap: 14 }}>
              <Cover uri={data.artwork_url} size={96} radius={10} />
              <Press onPress={() => router.push({ pathname: '/studio-track', params: { id: String(data.id) } })} style={{ paddingHorizontal: 16, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.faint, justifyContent: 'center' }}>
                <T weight="bold" size={14}>{t('replaceFileCover')}</T>
              </Press>
            </View>
            {field(t('songTitle'), data.title, (v) => set({ title: v }), { required: true })}
            <View style={{ gap: 6 }}>
              <T muted size={13}>{t('genre')}</T>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {GENRES.filter(Boolean).map((g) => (
                  <Press key={g} onPress={() => set({ genre: data.genre === g ? '' : g })} style={{ paddingHorizontal: 12, height: 32, borderRadius: 16, justifyContent: 'center', borderWidth: 1, borderColor: data.genre === g ? colors.text : colors.line, backgroundColor: data.genre === g ? colors.solid : 'transparent' }}>
                    <T size={13} style={{ color: data.genre === g ? colors.solidText : colors.text }}>{g}</T>
                  </Press>
                ))}
              </ScrollView>
            </View>
            {field(t('description'), data.description, (v) => set({ description: v }), { multiline: true, placeholder: t('descriptionHint') })}
            {field(t('caption'), data.caption, (v) => set({ caption: v }), { placeholder: t('captionHint') })}
            <View style={card}>
              <T weight="bold" size={15} style={{ marginBottom: 4 }}>{t('privacy')}</T>
              {choice(t('public'), t('publicHint'), !data.private, () => set({ private: 0 }))}
              {choice(t('privateTrack'), t('privateHint'), Boolean(data.private), () => set({ private: 1 }))}
              {data.private && data.private_code ? (
                <Press onPress={() => Share.share({ message: `https://app.lukahere.com/f/${data.id}?k=${data.private_code}` })} style={{ marginTop: 6 }}><T weight="bold" size={13}>{t('copyPrivateLink')}</T></Press>
              ) : null}
            </View>
            <View style={card}>
              {toggle(t('scheduleRelease'), t('scheduleHint'), schedule, (on) => setWhen(on ? new Date(Date.now() + 864e5).toISOString().slice(0, 10) + ' 20:00' : ''))}
              {schedule ? field(t('releaseDay'), when, setWhen, { placeholder: '2026-12-31 20:00' }) : null}
            </View>
          </>
        ) : tab === 'advanced' ? (
          <>
            {field(t('recordLabel'), data.record_label, (v) => set({ record_label: v }), { placeholder: t('recordLabelHint') })}
            {field(t('releaseDate'), data.released_at || '', (v) => set({ released_at: v }), { placeholder: '2026-12-08' })}
            <View style={card}>{toggle(t('explicit'), t('explicitHint'), Boolean(data.explicit), (v) => set({ explicit: v ? 1 : 0 }))}</View>
          </>
        ) : (
          <View style={card}>
            {toggle(t('allowDownloads'), t('allowDownloadsHint'), Boolean(data.allow_downloads), (v) => set({ allow_downloads: v ? 1 : 0 }))}
            {toggle(t('allowComments'), t('allowCommentsHint'), Boolean(data.allow_comments), (v) => set({ allow_comments: v ? 1 : 0 }))}
          </View>
        )}
      </ScrollView>

      <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 12 }}>
        <Press onPress={save} disabled={busy} style={{ height: 50, borderRadius: 25, backgroundColor: colors.solid, alignItems: 'center', justifyContent: 'center' }}>
          {busy ? <ActivityIndicator color={colors.solidText} /> : <T weight="bold" size={16} style={{ color: colors.solidText }}>{t('save')}</T>}
        </Press>
      </View>
    </KeyboardAvoidingView>
  );
}
