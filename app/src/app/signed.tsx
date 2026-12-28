// Back from Google, Telegram or Discord: the pass it brought opens the account (or connects it). Nothing to press here.
import { goHome } from '../lib/goBack';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { toast } from '../components/WaveSheets';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { setJoining, takeTry, tellProof, WAY } from '../lib/ways';

export default function Signed() {
  const { t, colors } = useSettings(); const account = useAccount(); const { pass, no } = useLocalSearchParams<{ pass?: string; no?: string }>();
  const done = useRef(false);
  useEffect(() => {
    if (!account.ready || done.current) return;
    done.current = true;
    (async () => {
      const one = await takeTry(); const link = one?.link || (!one && Boolean(account.token));
      const away = (said = '') => {
        if (!link) { router.replace({ pathname: '/welcome', params: said ? { said } : {} }); return; }
        if (router.canGoBack()) router.back(); else router.replace({ pathname: '/wave-settings', params: { page: 'security' } });
        // The sheet that asked says it itself.
        if (said && !(one?.prove && tellProof(said))) setTimeout(() => toast(said), 350);
      };
      if (no === 'left') { away(); return; }
      if (!pass || !one) { away(no === 'failed' && one ? t('wayFailed', { way: WAY[one.way].name }) : t('wayLate')); return; }
      try {
        const asks = (await account.withWay('finish', { ticket: one.ticket, pass })) || null;
        if (asks?.proved) { away(); tellProof(''); }
        else if (asks?.connected) away(t('wayConnected', { way: WAY[one.way].name }));
        else if (asks?.needCode) router.replace({ pathname: '/account', params: { email: asks.login, ticket: asks.ticket, to: asks.sentTo, digits: String(asks.digits), by: asks.by || '', can: (asks.can || []).join(','), toPhone: asks.to?.phone || '', toEmail: asks.to?.email || '', home: '1' } });
        else if (asks) { setJoining({ ticket: one.ticket, asks }); router.replace('/join' as any); } else goHome();
      } catch (e: any) { away(e?.message || t('somethingWrong')); }
    })();
  }, [account.ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return <View style={{ flex: 1, backgroundColor: colors.page, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.text} /></View>;
}
