// While you write a description: hashtags and people right under it as you type # or @, like TikTok.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useAccount } from '../lib/account';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { short } from '../lib/waves';
import { Avatar, Press, T } from './ui';

type Suggest = { tags: { tag: string; count: number }[]; people: { id: number; artistId?: number; name: string; username: string; avatar: string }[] };

export function CaptionHelp({ caption, onChange }: { caption: string; onChange: (caption: string) => void }) {
  const { t, rtl } = useSettings();
  const account = useAccount();
  const dir = rtl ? 'row-reverse' as const : 'row' as const;
  const [suggest, setSuggest] = useState<Suggest | null>(null);
  // The word being typed at the end of the description, when it starts with # or @.
  const typing = (caption.match(/(^|\s)([#@][^\s#@]*)$/) || [])[2] || '';
  useEffect(() => {
    if (!typing) { setSuggest(null); return; }
    const q = typing.slice(1);
    const id = setTimeout(async () => {
      try {
        if (typing[0] === '#') {
          const r = q ? await api<any>('/api/app/w/search?q=' + encodeURIComponent('#' + q), { token: account.token }) : await api<any>('/api/app/w/discover', { token: account.token });
          setSuggest({ tags: (r.tags || []).slice(0, 8).map((x: any) => ({ tag: x.tag, count: Number(x.count || x.waves?.length || 0) })), people: [] });
        } else {
          const r = q ? await api<any>('/api/app/w/search?q=' + encodeURIComponent('@' + q), { token: account.token }) : await api<any>('/api/app/people/' + account.listener?.id + '/following', { token: account.token });
          setSuggest({ tags: [], people: (r.people || []).filter((p: any) => p.username).slice(0, 8) });
        }
      } catch { setSuggest({ tags: [], people: [] }); }
    }, 220);
    return () => clearTimeout(id);
  }, [typing]); // eslint-disable-line react-hooks/exhaustive-deps
  const complete = (word: string) => { onChange(caption.replace(/([#@][^\s#@]*)$/, word + ' ')); setSuggest(null); };
  if (!suggest) return null;
  return (
    <View style={{ marginTop: 4 }}>
      {suggest.tags.map((x) => (
        <Press key={'t' + x.tag} onPress={() => complete('#' + x.tag)} style={{ flexDirection: dir, alignItems: 'center', paddingVertical: 11, gap: 10 }}>
          <T weight="bold" size={15} style={{ flex: 1 }}>#{x.tag}</T>
          <T muted size={12}>{t('soundPosts', { n: short(x.count) })}</T>
        </Press>
      ))}
      {suggest.people.map((x) => (
        <Press key={'p' + x.id + '-' + (x.artistId || 0)} onPress={() => complete('@' + x.username)} style={{ flexDirection: dir, alignItems: 'center', paddingVertical: 8, gap: 10 }}>
          <Avatar name={x.name} uri={x.avatar || undefined} size={38} />
          <View style={{ flex: 1 }}>
            <T weight="bold" size={15} numberOfLines={1}>{x.name}</T>
            <T muted size={12} numberOfLines={1}>@{x.username}</T>
          </View>
        </Press>
      ))}
    </View>
  );
}
