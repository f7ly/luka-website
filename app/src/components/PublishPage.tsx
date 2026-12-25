// The last page before a wave goes up: its words are written on the picture itself, with who's in it, where, who can watch
// and the rest down the side, and Post along the foot.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useSettings } from '../lib/settings';
import { OVER_FAINT } from '../lib/theme';
import { CaptionHelp } from './CaptionHelp';
import { Round } from './EditorParts';
import { SHADE } from './EditorSheets';
import type { IconName } from './icons';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

export type PublishTool = { icon: IconName; label: string; name: string; on?: boolean; onPress: () => void };
type Who = { id?: number; name: string; avatar?: string; verified?: any };

export function PublishPage({ who, title, onTitle, caption, onCaption, tools, cover, onCover, onBack, onDraft, onPost, post, posting, warning, onWarning }: {
  who: Who; title: string; onTitle: (s: string) => void; caption: string; onCaption: (next: string) => void; tools: PublishTool[];
  /** The one picked, if any. */ cover: string | null; onCover: () => void; onBack: () => void; onDraft: () => void; onPost: () => void; post: string; posting: string; /** Something to look at before it goes up. */ warning?: string; onWarning: () => void;
}) {
  const { t, colors, font, rtl } = useSettings(); const insets = useSafeAreaInsets(); const { height: H } = useWindowDimensions();
  const dir = rtl ? 'row-reverse' as const : 'row' as const; const foot = Math.max(insets.bottom - 4, 16);
  // One field at a time: leaving one for the other isn't leaving.
  const [field, setField] = useState<'' | 'title' | 'caption'>(''); const [roomy, setRoomy] = useState(false);
  const words = useRef<any>(null); const typing = Boolean(field) || roomy;
  // (A moment later: a suggestion being pressed takes the field away first in the browser, and must still be there.)
  const leaving = useRef<any>(0); const left = (f: string) => { clearTimeout(leaving.current); leaving.current = setTimeout(() => setField((x) => (x === f ? '' : x)), Platform.OS === 'web' ? 220 : 0); };
  const at = (f: 'title' | 'caption') => { clearTimeout(leaving.current); setField(f); };
  useEffect(() => () => clearTimeout(leaving.current), []);
  const done = () => { setRoomy(false); setField(''); Keyboard.dismiss(); };
  const insert = (mark: string) => { onCaption((caption && !/\s$/.test(caption) ? caption + ' ' : caption) + mark); setTimeout(() => words.current?.focus(), 50); };
  const ink = { color: colors.text, textAlign: rtl ? 'right' as const : 'left' as const, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as any;
  return (
    <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(140)} pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.4)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.85)', 'rgba(0,0,0,0.85)']} locations={[0, 0.18, 0.45, 0.88, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      {typing ? <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(140)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: roomy ? 'rgba(0,0,0,0.82)' : 'rgba(0,0,0,0.45)' }}><Pressable onPress={done} accessibilityLabel={t('done')} style={{ flex: 1 }} /></Animated.View> : null}
      <KeyboardAvoidingView pointerEvents="box-none" behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <View pointerEvents="box-none" style={{ flexShrink: 1, justifyContent: 'flex-end', paddingTop: insets.top + 60, [rtl ? 'marginRight' : 'marginLeft']: 18, [rtl ? 'marginLeft' : 'marginRight']: typing ? 18 : 90, paddingBottom: typing ? 12 : foot + 78 }}>
          {warning && !typing ? (
            <Press onPress={onWarning} accessibilityLabel={t('checksWord') + ', ' + warning} style={{ alignSelf: rtl ? 'flex-end' : 'flex-start', minHeight: 36, borderRadius: 18, paddingHorizontal: 13, paddingVertical: 7, marginBottom: 12, gap: 8, flexDirection: dir, alignItems: 'center', backgroundColor: colors.veil }}>
              <Icon name="w-alert" size={17} color={colors.text} /><T weight="semi" size={13.5} numberOfLines={3} style={{ flexShrink: 1, textAlign: rtl ? 'right' : 'left' }}>{warning}</T>
            </Press>
          ) : null}
          <View pointerEvents="none" style={{ flexDirection: dir, alignItems: 'center', gap: 8 }}>
            <View style={{ borderRadius: 19, borderWidth: 1.5, borderColor: colors.text }}><Avatar name={who.name} uri={who.avatar || undefined} size={34} /></View>
            <View style={[SHADE, { flexShrink: 1 }]}><T weight="bold" size={16} numberOfLines={1}>{who.name}</T></View>
            {who.verified ? <VerifiedBadge of={who as any} tone={who.verified} size={17} /> : null}
          </View>
          <TextInput value={title} onChangeText={onTitle} onFocus={() => at('title')} onBlur={() => left('title')} maxLength={90} placeholder={t('waveTitle')} placeholderTextColor={OVER_FAINT} accessibilityLabel={t('waveTitle')} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => words.current?.focus()}
            style={{ marginTop: 8, height: 34, paddingVertical: 0, ...font.bold, fontSize: 23, letterSpacing: rtl ? 0 : -0.7, ...ink }} />
          <TextInput ref={words} value={caption} onChangeText={onCaption} onFocus={() => at('caption')} onBlur={() => left('caption')} multiline maxLength={2200} placeholder={t('sayMore')} placeholderTextColor={OVER_FAINT} accessibilityLabel={t('sayMore')}
            style={{ flexShrink: 1, marginTop: 5, paddingVertical: 0, paddingTop: 2, minHeight: 26, ...(roomy ? { height: H * 0.42 } : { maxHeight: typing ? 132 : 92 }), ...(Platform.OS === 'web' && !roomy ? { height: Math.min(typing ? 132 : 92, 24 + 22 * (caption.split('\n').length - 1 + Math.floor(caption.length / 38))) } : {}), ...font.regular, fontSize: 15.5, lineHeight: 22, textAlignVertical: 'top', ...ink }} />
          {typing ? <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 1, maxHeight: 190 }}><CaptionHelp caption={caption} onChange={(next) => { onCaption(next); words.current?.focus(); }} /></ScrollView> : null}
          <View style={{ flexDirection: dir, gap: 8, marginTop: 11 }}>
            <Round icon="w-hash" label={t('hashtags')} size={38} glyph={19} onPress={() => insert('#')} />
            <Round icon="w-at" label={t('mention')} size={38} glyph={19} onPress={() => insert('@')} />
            <Round icon={roomy ? 'w-contract' : 'w-expand'} label={t('moreRoom')} size={38} glyph={19} onPress={() => { if (roomy) done(); else { setRoomy(true); words.current?.focus(); } }} />
          </View>
        </View>
      </KeyboardAvoidingView>
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 6, left: 16, right: 16, height: 42, flexDirection: dir, alignItems: 'center', justifyContent: 'space-between' }}>
        <Round icon="w-back-b" flip label={t('back')} onPress={typing ? done : onBack} />
        {typing ? <Press onPress={done} hitSlop={6} accessibilityLabel={t('done')} style={{ height: 42, borderRadius: 21, paddingHorizontal: 20, justifyContent: 'center', backgroundColor: colors.over }}><T weight="bold" size={15} style={{ color: colors.overText }}>{t('done')}</T></Press> : (
          <View style={{ flexDirection: dir, gap: 8 }}>
            <Press onPress={onCover} hitSlop={6} scaleTo={0.95} accessibilityLabel={t('coverWord')} style={{ height: 42, borderRadius: 21, paddingHorizontal: 16, gap: 8, flexDirection: dir, alignItems: 'center', backgroundColor: colors.veil }}>
              {cover ? <Image source={{ uri: cover }} style={{ width: 20, height: 26, borderRadius: 5 }} contentFit="cover" /> : null}<T weight="semi" size={15}>{t('coverWord')}</T>
            </Press>
            <Round icon="w-tray" label={t('saveDraft')} onPress={onDraft} off={Boolean(posting)} />
          </View>
        )}
      </View>
      {typing ? null : (
        <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)} pointerEvents="box-none" style={{ position: 'absolute', bottom: foot + 100, [rtl ? 'left' : 'right']: 6, width: 74, alignItems: 'center', gap: H < 700 ? 8 : 14 }}>
          {tools.map((x) => (
            <Press key={x.label} onPress={x.onPress} scaleTo={0.92} accessibilityLabel={x.name === x.label ? x.label : `${x.label}, ${x.name}`} style={{ width: 74, alignItems: 'center', gap: 4 }}>
              <View style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: x.on ? colors.over : colors.veil }}><Icon name={x.icon} size={22} color={x.on ? colors.overText : colors.text} /></View>
              <View style={SHADE}><T weight="semi" size={11.5} numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ textAlign: 'center' }}>{x.name}</T></View>
            </Press>
          ))}
        </Animated.View>
      )}
      {typing ? null : (
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: foot }}>
          <Press haptic onPress={onPost} disabled={Boolean(posting)} scaleTo={0.97} accessibilityLabel={post} style={{ height: 58, borderRadius: 29, gap: 8, flexDirection: dir, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.over }}>
            {posting ? <ActivityIndicator color={colors.overText} /> : <Icon name="w-send" size={21} color={colors.overText} />}<T weight="bold" size={17} numberOfLines={1} style={{ color: colors.overText, flexShrink: 1 }}>{posting || post}</T>
          </Press>
        </View>
      )}
    </Animated.View>
  );
}
