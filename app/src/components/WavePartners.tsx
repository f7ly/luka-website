// A wave made together: everyone's name on it, and the card that asks you to join one.
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { patchWave, type Wave } from '../lib/waves';
import { Sheet, toast } from './WaveSheets';
import { Avatar, Icon, Press, T, VerifiedBadge } from './ui';

/** "LuKa and Sara", or "LuKa and 2 others". */
export const partnersName = (wave: Wave, t: (k: any, v?: any) => string) => {
  const p = wave.partners || [];
  return !p.length ? wave.author.name : p.length === 1 ? t('nameAndName', { a: wave.author.name, b: p[0].name }) : t('taggedMany', { name: wave.author.name, n: p.length });
};

export function PartnersSheet({ wave, open, onClose }: { wave: Wave; open: boolean; onClose: () => void }) {
  const { t, rtl, colors } = useSettings();
  const account = useAccount(); const me = Number(account.listener?.id) || 0;
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const off = (id: number) => {
    const had = { partners: wave.partners, partnersAsked: wave.partnersAsked };
    patchWave(wave.id, { partners: (wave.partners || []).filter((p) => p.id !== id), partnersAsked: (wave.partnersAsked || []).filter((p) => p.id !== id) });
    if (id === me) onClose();
    api(`/api/app/w/waves/${wave.id}/partners/${id}`, { method: 'DELETE', token: account.token }).catch((e: any) => { patchWave(wave.id, had); toast(e?.message || t('somethingWrong')); });
  };
  const line = (p: { id: number; artistId?: number; name: string; username?: string; avatar?: string; verified?: boolean }, note: string, can: boolean) => (
    <Press key={p.id + note} onPress={() => { onClose(); router.push({ pathname: '/wave-profile', params: p.artistId ? { kind: 'artist', id: String(p.artistId) } : { kind: 'person', id: String(p.id) } }); }} style={{ flexDirection: dir, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <Avatar name={p.name} uri={p.avatar || undefined} size={46} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: dir, alignItems: 'center', gap: 4 }}><T weight="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>{p.verified ? <VerifiedBadge of={p} tone={p.verified} size={13} /> : null}</View>
        <T muted size={12} style={{ textAlign: rtl ? 'right' : 'left' }}>{note}</T>
      </View>
      {can ? <Press onPress={() => off(p.id)} hitSlop={8} style={{ paddingHorizontal: 10, height: 34, justifyContent: 'center' }}><T weight="bold" size={13} style={{ color: colors.red }}>{p.id === me ? t('stepOut') : t('remove')}</T></Press> : null}
    </Press>
  );
  return (
    <Sheet open={open} onClose={onClose} title={t('madeTogether')}>
      <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 380 }}>
        {line(wave.author as any, t('madeIt'), false)}
        {(wave.partners || []).map((p) => line(p, p.username ? '@' + p.username : t('partnerWord'), wave.mine || p.id === me))}
        {(wave.partnersAsked || []).map((p) => line(p, t('waitingForThem'), true))}
      </ScrollView>
      <View style={{ height: 4, backgroundColor: colors.bg, opacity: 0 }} />
    </Sheet>
  );
}

/** On a wave you're asked to share: accept or not. */
export function JoinCard({ wave, top }: { wave: Wave; top: number }) {
  const { t } = useSettings();
  const account = useAccount();
  const [busy, setBusy] = useState(false);
  if (!wave.askedToJoin) return null;
  const answer = (yes: boolean) => {
    if (busy) return; setBusy(true);
    const me = account.listener;
    api(`/api/app/w/waves/${wave.id}/partners`, { method: yes ? 'POST' : 'DELETE', token: account.token })
      .then(() => { patchWave(wave.id, { askedToJoin: false, ...(yes && me ? { partners: [...(wave.partners || []), { id: Number(me.id), name: me.name, username: (me as any).username || '', avatar: (me as any).avatar || '' }] } : {}) }); toast(yes ? t('youShareIt') : t('inviteDeclined')); })
      .catch((e: any) => toast(e?.message || t('somethingWrong'))).finally(() => setBusy(false));
  };
  return <AskCard wave={wave} top={top} title={t('asksToShare', { name: wave.author.name })} hint={t('asksToShareHint')} icon="people" busy={busy} answer={answer} />;
}
/** On a wave you're about to be tagged in, when Settings says to ask you first. */
export function TagCard({ wave, top }: { wave: Wave; top: number }) {
  const { t } = useSettings(); const account = useAccount(); const [busy, setBusy] = useState(false);
  if (!wave.askedToTag || wave.askedToJoin) return null;
  const answer = (yes: boolean) => {
    if (busy) return; setBusy(true); const me = account.listener;
    api(`/api/app/w/waves/${wave.id}/tagged`, { method: yes ? 'POST' : 'DELETE', token: account.token })
      .then(() => patchWave(wave.id, { askedToTag: false, ...(yes && me ? { people: [...(wave.people || []), { id: Number(me.id), name: me.name, username: me.username || '', avatar: me.avatar || '' }] } : {}) }))
      .catch((e: any) => toast(e?.message || t('somethingWrong'))).finally(() => setBusy(false));
  };
  return <AskCard wave={wave} top={top} title={t('asksToTag', { name: wave.author.name })} icon="person" busy={busy} answer={answer} />;
}
function AskCard({ wave, top, title, hint, icon, busy, answer }: { wave: Wave; top: number; title: string; hint?: string; icon: any; busy: boolean; answer: (yes: boolean) => void }) {
  const { t, rtl, colors } = useSettings();
  return (
    <Animated.View entering={FadeInDown.springify().damping(16)} exiting={FadeOut.duration(160)} style={{ position: 'absolute', top, left: 16, right: 16, borderRadius: 18, backgroundColor: 'rgba(20,20,24,0.92)', padding: 16, gap: 12 }}>
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 12 }}>
        <Avatar name={wave.author.name} uri={wave.author.avatar || undefined} size={42} />
        <View style={{ flex: 1, gap: 2 }}>
          <T weight="bold" size={15} style={{ color: '#fff' }}>{title}</T>
          {hint ? <T size={12} style={{ color: 'rgba(255,255,255,0.65)' }}>{hint}</T> : null}
        </View>
        <Icon name={icon} size={20} color="#fff" />
      </View>
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 10, opacity: busy ? 0.6 : 1 }}>
        <Press onPress={() => answer(true)} style={{ flex: 1, height: 42, borderRadius: 21, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={14} style={{ color: colors.brandText }}>{t('acceptWord')}</T></Press>
        <Press onPress={() => answer(false)} style={{ flex: 1, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' }}><T weight="bold" size={14} style={{ color: '#fff' }}>{t('noThanks')}</T></Press>
      </View>
    </Animated.View>
  );
}
