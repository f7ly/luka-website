// Edit post, like TikTok: change the title, description, cover, location, who can view and the
// other options of a wave already posted, then Save.
import { goBack } from '../lib/goBack';
import { spanOf } from '../lib/waveClips';
import { AltField } from '../components/AltField';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useVideoPlayer } from 'expo-video';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { Switch } from '../components/Switch';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CaptionHelp } from '../components/CaptionHelp';
import { TagPeople, type Tagged } from '../components/TagPeople';
import { CoverPicker } from '../components/CoverPicker';
import { LocationPicker, WhoTiles } from '../components/PublishSheets';
import { Sheet, toast } from '../components/WaveSheets';
import { Icon, Press, T } from '../components/ui';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { keepPosted } from '../lib/justPosted';
import { oneWave, patchWave, stashedWave, type Wave } from '../lib/waves';

type Vis = 'everyone' | 'followers' | 'friends' | 'me';

export default function WaveEdit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, colors, font, rtl } = useSettings();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [wave, setWave] = useState<Wave | null>(() => stashedWave(Number(id)));
  const [title, setTitle] = useState(''); const [caption, setCaption] = useState(''); const [location, setLocation] = useState('');
  const [visibility, setVisibility] = useState<Vis>('everyone');
  const [comments, setComments] = useState(true); const [alt, setAlt] = useState(''); const [downloads, setDownloads] = useState(true); const [ai, setAi] = useState(false);
  const [cover, setCover] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'' | 'location' | 'visibility' | 'more' | 'people'>('');
  const [saving, setSaving] = useState(false);
  const [tagged, setTagged] = useState<Tagged[]>([]); const [dropPoll, setDropPoll] = useState(false);
  const [reuse, setReuse] = useState(true);
  const [covering, setCovering] = useState(false);
  const player = useVideoPlayer(wave && wave.kind !== 'photo' ? wave.video : null, (p) => { p.muted = true; });
  const captionRef = useRef<any>(null);
  const filled = useRef(false);
  useEffect(() => { oneWave(Number(id), account.token).then((r) => setWave((w) => w || r.wave)).catch((e: any) => { if (!stashedWave(Number(id))) { toast(e?.message || t('somethingWrong')); goBack(); } }); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!wave || filled.current) return;
    filled.current = true;
    setTagged([...(wave.people || []), ...(wave.peopleAsked || [])]); setTitle(wave.title || ''); setCaption(wave.caption || ''); setLocation(wave.location || '');
    setVisibility(wave.visibility || 'everyone'); setComments(wave.allowComments); setAlt(wave.alt || ''); setDownloads(wave.allowDownload !== false); setAi(Boolean(wave.ai)); setReuse(wave.allowReuse !== false);
  }, [wave]);

  const pickCover = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [3, 4], quality: 0.9 } as any);
    if (!r.canceled && r.assets?.[0]) setCover(r.assets[0].uri);
  };
  const save = async () => {
    if (!wave || saving) return;
    setSaving(true);
    try {
      const body: any = { alt: alt.trim(), title: title.trim(), caption: caption.trim(), location: location.trim(), visibility, allowComments: comments, allowDownload: downloads, allowReuse: reuse, ai, people: tagged.map((p) => p.id), ...(dropPoll ? { poll: null } : {}) };
      if (cover) {
        const slots = await api<{ poster: { url: string; path: string } }>('/api/app/w/upload', { method: 'POST', body: { ext: 'jpg' }, token: account.token });
        const sent = await fetch(slots.poster.url, { method: 'PUT', headers: { 'content-type': 'image/jpeg', 'x-upsert': 'true' }, body: await (await fetch(cover)).blob() });
        if (!sent.ok) throw new Error(t('uploadFailed'));
        body.poster = slots.poster.path;
      }
      await api(`/api/app/w/waves/${wave.id}`, { method: 'PATCH', body, token: account.token });
      // The cover's own address from here on (the picture on the phone stands in for it), and the words' new hashtags.
      const now = (await oneWave(wave.id, account.token).catch(() => null))?.wave; if (cover) keepPosted(now?.poster, cover);
      patchWave(wave.id, { alt: body.alt, title: body.title, caption: body.caption, location: body.location, visibility, allowComments: comments, allowDownload: downloads, allowReuse: reuse, ai, ...(now ? { people: now.people || [], peopleAsked: now.peopleAsked || [] } : { people: tagged as any }), ...(dropPoll ? { poll: null } : {}), ...(now ? { tags: now.tags, poster: now.poster, state: now.state } : {}) });
      goBack();
    } catch (problem: any) { setSaving(false); toast(problem?.message || t('somethingWrong')); }
  };

  if (!wave) return <View style={{ flex: 1, backgroundColor: colors.page, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator /></View>;
  const visLabel = visibility === 'everyone' ? t('everyoneCanView') : visibility === 'followers' ? t('followersCanView') : visibility === 'friends' ? t('friendsCanView') : t('onlyYouCanView');
  const visIcon = visibility === 'everyone' ? 'earth-outline' : visibility === 'followers' ? 'people-outline' : visibility === 'friends' ? 'star-outline' : 'lock-closed-outline';
  const row = (icon: any, label: string, value: string, onPress: () => void) => (
    <Press onPress={onPress} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 14 }}>
      <Icon name={icon} size={21} />
      <T weight="medium" size={15} style={{ flex: 1 }} numberOfLines={1}>{label}</T>
      {value ? <T muted size={13} numberOfLines={1} style={{ maxWidth: 140 }}>{value}</T> : null}
      <Icon name="chevron-forward" size={16} color={colors.faint} flip />
    </Press>
  );
  const insert = (mark: string) => { setCaption((c) => (c && !/\s$/.test(c) ? c + ' ' : c) + mark); setTimeout(() => captionRef.current?.focus(), 50); };
  const coverUri = cover || wave.poster || (wave.kind === 'photo' ? wave.video : '');
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, flexDirection: dir, alignItems: 'center' }}>
        <Press onPress={() => goBack()} hitSlop={10} style={{ width: 60 }}><Icon name="chevron-back" size={28} flip /></Press>
        <T weight="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>{t('editPost')}</T>
        <View style={{ width: 60 }} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: insets.bottom + 110 }}>
        <View style={{ flexDirection: dir, gap: 12 }}>
          <View style={{ flex: 1 }}>
            <TextInput value={title} onChangeText={setTitle} placeholder={t('waveTitle')} placeholderTextColor={colors.faint} maxLength={90}
              style={{ color: colors.text, ...font.bold, fontSize: 18, paddingVertical: 6, writingDirection: 'auto', outlineStyle: 'none' } as any} />
            <TextInput ref={captionRef} value={caption} onChangeText={setCaption} placeholder={t('waveDescription')} placeholderTextColor={colors.faint} multiline maxLength={2200}
              style={{ minHeight: 96, color: colors.text, ...font.medium, fontSize: 15, textAlignVertical: 'top', writingDirection: 'auto', outlineStyle: 'none' } as any} />
          </View>
          <Press onPress={() => (wave.kind === 'photo' ? pickCover() : setCovering(true))} style={{ width: 96, height: 128, borderRadius: 8, overflow: 'hidden', backgroundColor: '#111' }}>
            {coverUri ? <Image source={{ uri: coverUri }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : null}
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingVertical: 4, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center' }}>
              <T weight="bold" size={11} style={{ color: '#fff' }}>{t('editCover')}</T>
            </View>
          </Press>
        </View>
        <CaptionHelp caption={caption} onChange={setCaption} />
        <View style={{ flexDirection: dir, gap: 8, marginVertical: 8 }}>
          {[['#', t('hashtags')], ['@', t('mention')]].map(([mark, label]) => (
            <Press key={mark} onPress={() => insert(mark)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, height: 32, borderRadius: 6, backgroundColor: colors.surface }}>
              <T weight="bold" size={14}>{mark}</T><T weight="medium" size={13}>{label}</T>
            </Press>
          ))}
        </View>
        <View style={{ height: 0.5, backgroundColor: colors.line, marginVertical: 6 }} />
        {row('person-outline', t('tagPeople'), tagged.length > 1 ? t('taggedMany', { name: tagged[0].name, n: tagged.length - 1 }) : tagged[0]?.name || '', () => setSheet('people'))}
        {row('location-outline', t('location'), location, () => setSheet('location'))}
        {row(visIcon, visLabel, '', () => setSheet('visibility'))}
        {wave.poll && !dropPoll ? row('stats-chart-outline', t('removePoll'), '', () => setDropPoll(true)) : null}
        {row('ellipsis-horizontal', t('waveMoreOptions'), '', () => setSheet('more'))}
      </ScrollView>
      <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 14 }}>
        <Press onPress={save} disabled={saving} style={{ height: 50, borderRadius: 25, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}>
          {saving ? <ActivityIndicator color={colors.brandText} /> : <T weight="bold" size={16} style={{ color: colors.brandText }}>{t('save')}</T>}
        </Press>
      </View>
      {wave.kind !== 'photo' ? <CoverPicker open={covering} uri={wave.video} player={player} {...spanOf(wave.duration, wave.edits)} ratio={wave.height && wave.width ? wave.height / wave.width : 16 / 9} onClose={() => setCovering(false)} onGallery={pickCover} onDone={(uri) => setCover(uri)} /> : null}
      <Sheet flush open={sheet === 'people'} onClose={() => setSheet('')} title={t('tagPeople')}>
        <TagPeople value={tagged} onChange={setTagged} onDone={() => setSheet('')} />
      </Sheet>
      <Sheet flush open={sheet === 'location'} onClose={() => setSheet('')} title={t('location')}>
        <LocationPicker value={location} recent={[]} onPick={(v) => { setLocation(v); setSheet(''); }} />
      </Sheet>
      <Sheet flush open={sheet === 'visibility'} onClose={() => setSheet('')} title={t('whoCanWatch')}>
        <WhoTiles value={visibility} onPick={(v) => { setVisibility(v); setSheet(''); }} />
      </Sheet>
      <Sheet open={sheet === 'more'} onClose={() => setSheet('')} title={t('waveMoreOptions')}>
        <AltField value={alt} onChange={setAlt} />
        {[[t('allowComments'), comments, setComments], [t('waveDownloads'), downloads, setDownloads], [t('reuseContent'), reuse, setReuse], [t('aiGenerated'), ai, setAi]].map(([label, on, set]: any) => (
          <View key={label} style={{ flexDirection: dir, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 }}>
            <T weight="medium" size={15} style={{ flex: 1 }}>{label}</T>
            <Switch value={on} onValueChange={set} />
          </View>
        ))}
      </Sheet>
    </KeyboardAvoidingView>
  );
}
