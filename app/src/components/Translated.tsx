// "See translation" under words in another language; a tap shows them in yours, another puts them away.
import { View } from 'react-native';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { foreign, translate, useSaid } from '../lib/translate';
import { toast } from './WaveSheets';
import { Press, T } from './ui';

export function Translated({ text, size = 14, color, faint, link = true }: { text: string; size?: number; color?: string; faint?: string; /** Without the line to tap (it's in a menu): only shows once asked. */ link?: boolean }) {
  const { t, lang, rtl } = useSettings(); const { token } = useAccount(); const said = useSaid(text, lang);
  if (!said?.on && (!link || !token || !foreign(text, lang))) return null;
  const go = () => { translate(text, lang, token).catch((e) => toast(e?.message || t('somethingWrong'))); };
  return (
    <View style={{ gap: 3, alignItems: rtl ? 'flex-end' : 'flex-start' }}>
      {said?.on && said.text ? <T size={size} style={{ lineHeight: size * 1.45, writingDirection: 'auto' as any, ...(color ? { color } : {}) }}>{said.text}</T> : null}
      <Press onPress={go} hitSlop={6}><T weight="bold" muted={!faint} size={size - 2} style={faint ? { color: faint } : undefined}>{t(said?.busy ? 'translating' : said?.on ? 'hideTranslation' : 'seeTranslation')}</T></Press>
    </View>
  );
}
