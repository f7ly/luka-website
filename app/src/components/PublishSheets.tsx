// What opens from the page a wave is posted from (and from Edit post): who can watch, the place, the rest of the choices, and
// where it's shared.
import { useEffect, useState } from 'react';
import { Platform, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { useAccount } from '../lib/account';
import { api, peek } from '../lib/api';
import { useSettings } from '../lib/settings';
import type { IconName } from './icons';
import { MainButton, SearchBox } from './kit';
import { Avatar, Icon, Press, T } from './ui';
import type { Vis } from './WaveSheets';

/** A row in one of these: its icon, its words, what it's set to. */
export function SheetRow({ icon, label, value, picked, arrow, tall = 54, faint, onPress }: { icon: IconName; label: string; value?: string; picked?: boolean; arrow?: boolean; tall?: number; faint?: boolean; onPress: () => void }) {
  const { colors, rtl } = useSettings();
  return (
    <Press onPress={onPress} scaleTo={0.985} accessibilityLabel={value ? `${label}, ${value}` : label} accessibilityState={picked === undefined ? undefined : { selected: picked }} style={{ minHeight: tall, paddingHorizontal: 20, paddingVertical: 6, gap: 15, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' }}>
      <Icon name={icon} size={25} color={faint ? colors.muted : colors.text} />
      <T weight="semi" size={16.5} numberOfLines={1} style={{ flex: 1, color: faint ? colors.muted : colors.text, textAlign: rtl ? 'right' : 'left' }}>{label}</T>
      {value ? <T muted size={14.5} numberOfLines={1} style={{ flexShrink: 1, maxWidth: '46%' }}>{value}</T> : null}
      {picked ? <Check size={28} /> : arrow ? <Icon name="w-next-b" flip size={17} color={colors.faint} /> : null}
    </Press>
  );
}
export function Check({ size }: { size: number }) { const { colors } = useSettings(); return <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.solid }}><Icon name="w-check-b" size={size * 0.57} color={colors.solidText} /></View>; }

type Face = { id: number; name: string; avatar?: string };
/** Who can watch: four big ones, with the faces of whoever that is. */
export function WhoTiles({ value, onPick }: { value: Vis; onPick: (v: Vis) => void }) {
  const { t, colors, rtl } = useSettings(); const { token, listener } = useAccount();
  const roads = { followers: `/api/app/people/${listener?.id}/followers`, friends: '/api/app/w/close-friends' };
  const facesOf = (r: any): Face[] => (r?.people || r?.friends || []).filter((p: any) => p?.name).slice(0, 3);
  const [faces, setFaces] = useState<{ followers: Face[]; friends: Face[] }>(() => ({ followers: facesOf(peek<any>(roads.followers, token)), friends: facesOf(peek<any>(roads.friends, token)) }));
  useEffect(() => { let on = true; (['followers', 'friends'] as const).forEach((k) => { api<any>(roads[k], { token }).then((r) => { if (on) setFaces((f) => ({ ...f, [k]: facesOf(r) })); }).catch(() => {}); }); return () => { on = false; }; }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  const tiles: [Vis, string, string, IconName, Face[]][] = [
    ['everyone', t('everyone'), t('visEveryoneHint'), 'w-globe', []], ['followers', t('followersOnly'), t('visFollowersHint'), 'w-people', faces.followers],
    ['friends', t('closeFriends'), t('visFriendsHint'), 'w-star', faces.friends], ['me', t('onlyMe'), '', 'w-lock', []],
  ];
  return (
    <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 9, paddingHorizontal: 12, paddingTop: 6 }}>
      {tiles.map(([k, label, hint, icon, list]) => {
        const on = value === k; const ground = on ? colors.solid : colors.card; const ink = on ? colors.solidText : colors.text;
        return (
          <Press key={k} haptic onPress={() => onPick(k)} scaleTo={0.97} accessibilityLabel={label} accessibilityHint={hint || undefined} accessibilityState={{ selected: on }} style={{ flexGrow: 1, flexBasis: '46%', minHeight: 124, borderRadius: 32, padding: 17, justifyContent: 'space-between', alignItems: rtl ? 'flex-end' : 'flex-start', backgroundColor: ground }}>
            <View style={{ height: 44, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' }}>
              {list.length ? list.map((p, i) => <View key={p.id} style={{ borderRadius: 22, borderWidth: 3, borderColor: ground, [rtl ? 'marginRight' : 'marginLeft']: i ? -13 : -3 }}><Avatar name={p.name} uri={p.avatar || undefined} size={38} /></View>) : <Icon name={icon} size={35} color={ink} />}
            </View>
            <T weight="bold" size={17} numberOfLines={1} style={{ color: ink }}>{label}</T>
          </Press>
        );
      })}
    </View>
  );
}

const PLACES = '/api/app/w/places?q=';
/** Asked for as the page opens, so the places are there when they're wanted. */
export const nearFirst = (token?: string | null) => { api(PLACES, { token: token as any }).catch(() => {}); };
export function LocationPicker({ value, recent, onPick }: { value: string; recent: string[]; onPick: (v: string) => void }) {
  const { t, colors } = useSettings(); const { height: H } = useWindowDimensions(); const { token } = useAccount();
  const [q, setQ] = useState(''); const typed = q.trim();
  const [near, setNear] = useState<{ here: string[]; places: { name: string }[] }>(() => peek<any>(PLACES, token) || { here: [], places: [] });
  useEffect(() => { let on = true; const id = setTimeout(() => { api<typeof near>(PLACES + encodeURIComponent(typed), { token }).then((r) => { if (on) setNear(r); }).catch(() => {}); }, typed ? 260 : 0); return () => { on = false; clearTimeout(id); }; }, [typed, token]);
  const like = (p: string) => !typed || p.toLowerCase().includes(typed.toLowerCase());
  const names = [...new Set([typed || value, ...near.here, ...recent.filter(like), ...near.places.map((p) => p.name)].filter(Boolean))].slice(0, 12);
  return (
    <>
      <SearchBox value={q} onChange={setQ} maxLength={60} returnKeyType="done" onSubmitEditing={() => { if (typed) onPick(typed); }} placeholder={t('searchLocation')} style={{ marginHorizontal: 14, marginBottom: 8, backgroundColor: colors.card }} />
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 1, maxHeight: H * 0.42 }}>
        {names.map((p) => <SheetRow key={p} tall={60} icon="w-place" label={p} picked={p === value} onPress={() => onPick(p)} />)}
        {typed ? null : <SheetRow tall={60} icon="w-block" label={t('noLocation')} picked={!value} onPress={() => onPick('')} />}
      </ScrollView>
    </>
  );
}

export type Choice = { icon: IconName; label: string; on: boolean; set: (on: boolean) => void };
/** On or off, side by side: filled while on. */
export function Choices({ items }: { items: Choice[] }) {
  const { colors, rtl } = useSettings();
  return (
    <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12 }}>
      {items.map((x) => (
        <Press key={x.label} haptic onPress={() => x.set(!x.on)} scaleTo={0.94} accessibilityRole="switch" accessibilityLabel={x.label} accessibilityState={{ checked: x.on }} style={{ flex: 1, alignItems: 'center', gap: 8 }}>
          <View style={{ width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', backgroundColor: x.on ? colors.solid : colors.card }}><Icon name={x.icon} size={28} color={x.on ? colors.solidText : colors.muted} /></View>
          <T weight="semi" size={12.5} numberOfLines={2} maxFontSizeMultiplier={1.2} style={{ textAlign: 'center', color: x.on ? colors.text : colors.muted }}>{x.label}</T>
        </Press>
      ))}
    </View>
  );
}

/** Which of your two names it goes up under: by picture and @username, as the names may be alike. */
export function PostAs({ items, value, onPick }: { items: { name: string; username?: string; avatar?: string }[]; value: number; onPick: (i: number) => void }) {
  const { t, colors, rtl } = useSettings(); const dir = rtl ? 'row-reverse' as const : 'row' as const;
  return (
    <View style={{ flexDirection: dir, alignItems: 'center', gap: 9, paddingHorizontal: 14, paddingTop: 12 }}>
      <T weight="semi" size={15.5} style={{ paddingHorizontal: 5 }}>{t('postAs')}</T>
      {items.map((x, i) => {
        const on = i === value;
        return (
          <Press key={i} haptic onPress={() => onPick(i)} scaleTo={0.95} accessibilityLabel={`${x.name}${x.username ? ', @' + x.username : ''}`} accessibilityState={{ selected: on }} style={{ height: 50, borderRadius: 25, flexShrink: 1, gap: 9, flexDirection: dir, alignItems: 'center', [rtl ? 'paddingRight' : 'paddingLeft']: 6, [rtl ? 'paddingLeft' : 'paddingRight']: 18, backgroundColor: on ? colors.solid : colors.card }}>
            <Avatar name={x.name} uri={x.avatar || undefined} size={38} /><T weight="bold" size={14.5} numberOfLines={1} style={{ flexShrink: 1, color: on ? colors.solidText : colors.text }}>{x.username ? '@' + x.username : x.name}</T>
          </Press>
        );
      })}
    </View>
  );
}

/** Words for whoever can't see the picture: VoiceOver reads them on the wave. */
export function AltWords({ value, onChange, onDone }: { value: string; onChange: (v: string) => void; onDone: () => void }) {
  const { t, colors, font, rtl } = useSettings();
  return (
    <View style={{ paddingHorizontal: 14, gap: 12 }}>
      <TextInput autoFocus value={value} onChangeText={onChange} maxLength={500} multiline placeholder={t('altHint')} placeholderTextColor={colors.muted} accessibilityLabel={t('altWord')}
        style={{ minHeight: 124, borderRadius: 24, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 14, backgroundColor: colors.card, color: colors.text, ...font.regular, fontSize: 16, lineHeight: 23, textAlign: rtl ? 'right' : 'left', textAlignVertical: 'top', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any} />
      <MainButton label={t('done')} onPress={onDone} style={{ height: 56, borderRadius: 28 }} />
    </View>
  );
}
