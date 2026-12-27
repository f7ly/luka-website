// Your own Waves profile, as the pages that change it need it: which one it is, what's on it now, and putting a change
// there at once on every page that shows it.
import { inWaves, type Listener, type useAccount } from './account';
import { api, keepAnswer, peek } from './api';

type Account = ReturnType<typeof useAccount>;
/** The artist whose Waves profile is this account's own (not one it only helps with). */
export const myArtist = (me?: Listener | null) => (me?.artist && !(me.artist as any).team ? inWaves(me.artist) : null);
/** Your picture: your own, or your artist page's when the picture is kept there (an account that runs a page has none itself). */
export const myPicture = (me?: Listener | null) => me?.avatar || myArtist(me)?.avatar || undefined;
/** Verified or not: your own mark, or the one on your artist page. */
export const myBadge = (me?: Listener | null) => me?.verified || myArtist(me)?.verified || false;
export const myPath = (me: Listener) => { const a = me.artist; return '/api/app/w/profile/' + (a ? 'artist/' + Number(a.id) : 'person/' + Number(me.id)); };
export type Mine = { author: { bio?: string }; links?: string[]; background?: string; private?: boolean };
export const mineNow = (account: Account) => (account.listener ? peek<Mine>(myPath(account.listener), account.token) || null : null);
export function putMine(account: Account, change: (was: any) => any) {
  if (!account.listener) return;
  const path = myPath(account.listener); const was = peek<any>(path, account.token);
  if (was) keepAnswer(path, account.token, change(was));
}
/** app.lukahere.com/@name, or by its number before a name is picked. */
export function myLink(me: Listener) {
  const a = myArtist(me); const name = a ? a.username : me.username;
  return 'https://app.lukahere.com' + (name ? '/@' + name : a ? '/a/' + a.id : '/u/' + me.id);
}
export async function saveBio(account: Account, bio: string) {
  if (myArtist(account.listener)) await account.setInWaves({ bio });
  else await api('/api/app/s/profile', { method: 'PATCH', body: { bio }, token: account.token });
  putMine(account, (d) => ({ ...d, author: { ...d.author, bio } }));
}
export async function saveLinks(account: Account, links: string[]) {
  await api('/api/app/w/settings', { method: 'PATCH', body: { links }, token: account.token });
  putMine(account, (d) => ({ ...d, links }));
}
/** What was typed as a whole link, or '' when it isn't one. */
export const wholeLink = (typed: string) => { const v = typed.trim(); if (!v) return ''; const l = /^https?:\/\//i.test(v) ? v : 'https://' + v; return /^https?:\/\/[^\s.]+(\.[^\s.]+)+$/i.test(l) && l.length <= 200 ? l : ''; };
