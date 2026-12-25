// Back from Telegram: the pass it brought opens the account, then home. Nothing to press here.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAccount } from '../lib/account';
import { useSettings } from '../lib/settings';
import { takeTicket } from '../lib/telegram';

export default function Telegram() {
  const { t } = useSettings(); const account = useAccount(); const { pass, no } = useLocalSearchParams<{ pass?: string; no?: string }>();
  const done = useRef(false);
  useEffect(() => {
    if (!account.ready || done.current) return;
    done.current = true;
    const away = (said = '') => router.replace({ pathname: '/welcome', params: said ? { said } : {} });
    (async () => {
      const ticket = await takeTicket();
      if (no === 'left') { away(); return; }
      if (!pass || !ticket) { away(t(no === 'failed' ? 'telegramFailed' : 'telegramLate')); return; }
      try {
        const more = await account.signInWithTelegram(ticket, pass);
        if (more) router.replace({ pathname: '/account', params: { email: more.login, ticket: more.ticket, to: more.sentTo, digits: String(more.digits), home: '1' } }); else router.replace('/');
      } catch (e: any) { away(e?.message || t('somethingWrong')); }
    })();
  }, [account.ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#fff" /></View>;
}
