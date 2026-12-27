// Change region: which city Waves' first tab shows. The one you're in (as the connection tells it), known ones, then all of
// them in order with letters at the side to jump by. Nobody's place or distance is ever shown.
import { useMemo, useRef, useState } from 'react';
import { Modal, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { citiesByLetter, cityNamed, findCities } from '../lib/cityList';
import { KNOWN_CITIES } from '../lib/saudiCities';
import { useSettings } from '../lib/settings';
import { currentCity, type City } from '../lib/waves';
import { Icon, Press, T } from './ui';

const ROW = 50; const HEAD = 30;
export function CitySheet({ open, onClose, picked, onPick }: { open: boolean; onClose: () => void; /** Chosen before; null: the one you're in. */ picked: City | null; onPick: (c: City | null) => void }) {
  return <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>{open ? <Inside onClose={onClose} picked={picked} onPick={onPick} /> : null}</Modal>;
}

function Inside({ onClose, picked, onPick }: { onClose: () => void; picked: City | null; onPick: (c: City | null) => void }) {
  const { t, colors, rtl, lang } = useSettings(); const insets = useSafeAreaInsets(); const dir = rtl ? 'row-reverse' as const : 'row' as const; const l = lang === 'ar' ? 'ar' as const : 'en' as const;
  const [q, setQ] = useState(''); const here = currentCity(); const scroll = useRef<ScrollView>(null as any) as any;
  const groups = useMemo(() => citiesByLetter(l), [l]); const found = useMemo(() => findCities(q), [q]);
  const listAt = useRef(0); const rail = useRef({ top: 0, height: 1 }); const railView = useRef<any>(null); const [on, setOn] = useState('');
  const take = (c: string[] | null) => { onPick(c ? { en: c[0], ar: c[1] } : null); onClose(); };
  const jump = (y: number) => {
    const i = Math.max(0, Math.min(groups.length - 1, Math.floor(((y - rail.current.top) / rail.current.height) * groups.length))); const g = groups[i]; if (!g || g.letter === on) return;
    setOn(g.letter); require('../lib/haptics').selectionAsync?.().catch?.(() => {});
    scroll.current?.scrollTo({ y: listAt.current + groups.slice(0, i).reduce((n, x) => n + HEAD + x.cities.length * ROW, 0), animated: false });
  };
  const text = { textAlign: rtl ? 'right' as const : 'left' as const };
  const row = (c: string[]) => (
    <Press key={c[0]} onPress={() => take(c)} accessibilityState={{ selected: picked?.en === c[0] }} style={{ height: ROW, flexDirection: dir, alignItems: 'center', paddingHorizontal: 18, borderBottomWidth: 0.5, borderBottomColor: colors.line }}>
      <T size={16} numberOfLines={1} style={[text, { flex: 1 }]}>{c[l === 'ar' ? 1 : 0]}</T>
      {picked?.en === c[0] ? <Icon name="checkmark" size={19} color={colors.brand} /> : null}
    </Press>
  );
  const title = (s: string) => <T muted weight="bold" size={13} style={[text, { paddingHorizontal: 18, marginTop: 18, marginBottom: 8 }]}>{s}</T>;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ height: 54, justifyContent: 'center', alignItems: 'center' }}>
        <T weight="bold" size={17}>{t('changeRegion')}</T>
        <Press onPress={onClose} hitSlop={10} accessibilityLabel={t('closeWord')} style={{ position: 'absolute', [rtl ? 'left' : 'right']: 14, width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={24} /></Press>
      </View>
      <View style={{ marginHorizontal: 16, height: 42, borderRadius: 21, backgroundColor: colors.raised, flexDirection: dir, alignItems: 'center', gap: 8, paddingHorizontal: 12 }}>
        <Icon name="search" size={18} color={colors.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder={t('findCity')} placeholderTextColor={colors.faint} autoCorrect={false} returnKeyType="search" accessibilityLabel={t('findCity')} style={{ flex: 1, height: 42, color: colors.text, fontSize: 16, textAlign: rtl ? 'right' : 'left' }} />
        {q ? <Press onPress={() => setQ('')} hitSlop={10} accessibilityLabel={t('closeWord')}><Icon name="close-circle" size={18} color={colors.muted} /></Press> : null}
      </View>
      <View style={{ flex: 1 }}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 30, paddingTop: 4 }}>
          {q.trim() ? (found.length ? found.map(row) : <T muted size={15} style={{ textAlign: 'center', marginTop: 50 }}>{t('noCityFound')}</T>) : (
            <>
              {title(t('myCityNow'))}
              <Press onPress={() => take(null)} accessibilityState={{ selected: !picked }} style={{ height: ROW, flexDirection: dir, alignItems: 'center', gap: 9, paddingHorizontal: 18 }}>
                <Icon name="location-outline" size={20} color={colors.text} />
                <T size={16} weight="medium" numberOfLines={1} style={[text, { flex: 1 }]}>{here ? here[l] : t('myCityNow')}</T>
                {!picked ? <Icon name="checkmark" size={19} color={colors.brand} /> : null}
              </Press>
              {title(t('knownCities'))}
              <View style={{ flexDirection: dir, flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, [rtl ? 'paddingLeft' : 'paddingRight']: 28 } as any}>
                {KNOWN_CITIES.map((n) => cityNamed(n)!).map((c) => (
                  <Press key={c[0]} onPress={() => take(c)} scaleTo={0.96} style={{ width: '31%', height: 42, borderRadius: 21, backgroundColor: picked?.en === c[0] ? colors.solid : colors.raised, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
                    <T weight="medium" size={14.5} numberOfLines={1} adjustsFontSizeToFit style={{ color: picked?.en === c[0] ? colors.solidText : colors.text }}>{c[0] === 'Medina' && l === 'ar' ? 'المدينة' : c[l === 'ar' ? 1 : 0]}</T>
                  </Press>
                ))}
              </View>
              {title(t('allCities'))}
              <View onLayout={(e) => { listAt.current = e.nativeEvent.layout.y; }}>
                {groups.map((g) => <View key={g.letter}><View style={{ height: HEAD, justifyContent: 'center', paddingHorizontal: 18, backgroundColor: colors.raised }}><T muted weight="bold" size={13} style={text}>{g.letter}</T></View>{g.cities.map(row)}</View>)}
              </View>
            </>
          )}
        </ScrollView>
        {q.trim() ? null : (
          <View accessible={false} onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
            onResponderGrant={(e) => { const y = e.nativeEvent.pageY; railView.current?.measureInWindow((_x: number, top: number, _w: number, h: number) => { rail.current = { top, height: h || 1 }; jump(y); }); }}
            onResponderMove={(e) => jump(e.nativeEvent.pageY)} onResponderRelease={() => setOn('')} onResponderTerminate={() => setOn('')}
            style={{ position: 'absolute', [rtl ? 'left' : 'right']: 0, top: 0, bottom: insets.bottom, width: 24, justifyContent: 'center' }}>
            <View ref={railView} collapsable={false} pointerEvents="none">{groups.map((g) => <View key={g.letter} style={{ height: 17, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={11} maxFontSizeMultiplier={1} style={{ color: g.letter === on ? colors.brand : colors.muted }}>{g.letter}</T></View>)}</View>
          </View>
        )}
        {on ? <View pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', top: '36%', width: 64, height: 64, borderRadius: 16, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={30}>{on}</T></View> : null}
      </View>
    </View>
  );
}
