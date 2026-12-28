// A tap on the mark of any profile: what the account is, since when it's verified, and where else it is.
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { api } from '../lib/api';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { shortDate } from '../lib/saudiDate';
import type { Site } from '../lib/verifyLinks';
import { Panel } from './Panel';
import { Press, T } from './ui';
import { BigSeal, Cards, Line, SITE_LOOK, useLook } from './VerifyParts';

export type Mark = { kind: 'person' | 'artist' | 'official'; at: string | null; accounts: Site[] };
/** What stands behind a mark, in a card. */
export function MarkCard({ mark, dark }: { mark: Mark; dark?: boolean }) {
  const { t, lang } = useSettings(); const look = useLook(); const said = (v: string) => <T size={15} numberOfLines={2} style={{ color: look.soft, flexShrink: 1, maxWidth: 190 }}>{v}</T>;
  return (
    <Cards dark={dark}>
      <Line icon="w-person" title={t(mark.kind === 'official' ? 'labelOfficial' : mark.kind === 'artist' ? 'labelArtist' : 'personWord')} />
      {mark.at ? <Line icon="w-clock" title={t('verifiedWord')} end={said(shortDate(mark.at, lang))} /> : null}
      {mark.accounts.length ? <Line icon="w-link" title={t('accountsWord')} end={said(mark.accounts.map((s) => t(SITE_LOOK[s].name)).join(lang === 'ar' ? '، ' : ', '))} /> : null}
    </Cards>
  );
}
export function VerifiedSheet({ mark, onClose }: { mark: Mark | null; onClose: () => void }) {
  const { t } = useSettings(); const last = useRef<Mark | null>(null); if (mark) last.current = mark; const shown = mark || last.current;
  return (
    <Panel wide open={Boolean(mark)} onClose={onClose}>
      {shown ? <View style={{ paddingTop: 16 }}>
        <View style={{ alignItems: 'center' }}><BigSeal size={64} /></View>
        <T weight="bold" size={28} style={{ lineHeight: 34, marginTop: 16, marginBottom: 22, textAlign: 'center', paddingHorizontal: 20 }}>{t('accountIsVerified')}</T>
        <MarkCard mark={shown} dark />
        <Press onPress={onClose} hitSlop={12} scaleTo={0.96} style={{ alignSelf: 'center', marginTop: 20, marginBottom: 12 }}><T weight="semi" size={17}>{t('closeWord')}</T></Press>
      </View> : null}
    </Panel>
  );
}
/** Opens it for an account; where the server has nothing to say, nothing opens. */
export function useMark() {
  const { token } = useAccount(); const [mark, setMark] = useState<Mark | null>(null); const asking = useRef(false);
  const open = (id?: number) => { if (!id || asking.current) return; asking.current = true; api<Mark>('/api/app/verify/of/' + id, { token }).then(setMark).catch(() => {}).finally(() => { asking.current = false; }); };
  return { open, sheet: <VerifiedSheet mark={mark} onClose={() => setMark(null)} /> };
}
