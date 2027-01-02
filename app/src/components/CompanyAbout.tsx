// At the foot of a company's page, where an artist's has questions: who they are, and whose the rights are.
import { View } from 'react-native';
import type { Artist } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { SIDE } from './MusicParts';
import { T } from './ui';

/** Who they are, and their own accounts and site. */
const COMPANIES: Record<string, { name: string; about: string; site?: string; links: [string, string][] }> = {
  rotana: { name: 'rotanaName', about: 'rotanaAbout', site: 'https://www.rotana.net', links: [
    ['YouTube', 'https://www.youtube.com/@rotanamusic'], ['Instagram', 'https://www.instagram.com/rotanamusic'], ['TikTok', 'https://www.tiktok.com/@rotanamusic'],
    ['Snapchat', 'https://www.snapchat.com/add/rotanamusic'], ['X', 'https://x.com/RotanaMusic'], ['Facebook', 'https://www.facebook.com/rotanamusic'],
  ] },
  musicalhaneen: { name: 'haneenName', about: 'haneenAbout', links: [
    ['YouTube', 'https://www.youtube.com/@MusicAlHaneen'], ['Instagram', 'https://www.instagram.com/musicalhaneentv'], ['TikTok', 'https://www.tiktok.com/@musicalhaneentv'],
    ['Snapchat', 'https://www.snapchat.com/add/musicalhaneentv'], ['X', 'https://x.com/musicalhaneen1'], ['Facebook', 'https://www.facebook.com/MusicAlhaneen'], ['Telegram', 'https://t.me/tvmusicalhaneen'],
  ] },
};
/** Singers with a page here: a few words about them, and their own accounts as their channel gives them. */
const SINGERS: Record<string, { about: string; links: [string, string][] }> = {
  aseelhameem: { about: 'aseelAbout', links: [['YouTube', 'https://www.youtube.com/@AseelHameem'], ['Instagram', 'https://www.instagram.com/aseelhameem'], ['TikTok', 'https://www.tiktok.com/@aseelhameem']] },
  falahshthein: { about: 'falahAbout', links: [['YouTube', 'https://www.youtube.com/@falahshthein'], ['Instagram', 'https://www.instagram.com/FalahShthein'], ['Snapchat', 'https://www.snapchat.com/add/FalahShthein'], ['X', 'https://x.com/FalahShthein']] },
  abdullahalmokhles: { about: 'mokhlesAbout', links: [['YouTube', 'https://www.youtube.com/@abdullahalmokhles'], ['Instagram', 'https://www.instagram.com/4b_yam'], ['TikTok', 'https://www.tiktok.com/@bnmkles'], ['Snapchat', 'https://www.snapchat.com/add/a-sh26']] },
  ghreebalmokles: { about: 'ghareebAbout', links: [['YouTube', 'https://www.youtube.com/@GhreebAlmokles'], ['Instagram', 'https://www.instagram.com/soot_alakdod_'], ['TikTok', 'https://www.tiktok.com/@soot.30'], ['Snapchat', 'https://www.snapchat.com/add/soot.alakdod'], ['X', 'https://x.com/soot_alakdod']] },
  alfarwan: { about: 'farwanAbout', links: [['YouTube', 'https://www.youtube.com/@Alfarwan'], ['Instagram', 'https://www.instagram.com/o.ui'], ['TikTok', 'https://www.tiktok.com/@q555h'], ['Snapchat', 'https://www.snapchat.com/add/q555h']] },
};
const companyOf = (artist: { username: string }) => COMPANIES[(artist.username || '').toLowerCase()];
/** Only on the marked page with that name. */
const singerOn = (artist: Pick<Artist, 'username' | 'verified'>) => (artist.verified && artist.verified !== 'music' ? SINGERS[(artist.username || '').toLowerCase()] : undefined);
/** Pages that say who they are, in the place of questions. */
export const hasAbout = (artist: Pick<Artist, 'username' | 'verified'>) => artist.verified === 'music' || Boolean(singerOn(artist));
/** Every singer's and company's page says whose the rights are, without being listed above. */
export const hasRights = (artist: Pick<Artist, 'username' | 'verified' | 'first' | 'owner'>) => hasAbout(artist) || (artist.first && !artist.owner);

/** The accounts under a page: a company's end with its own site, an artist's with ours. */
export function pageLinks(artist: Artist, website: string) {
  if (artist.verified === 'music') {
    const own = companyOf(artist); if (!own) return artist.links;
    return [...own.links.map(([label, url]) => ({ label, url })), ...(own.site ? [{ label: website, url: own.site }] : [])];
  }
  const theirs = singerOn(artist); if (theirs) return theirs.links.map(([label, url]) => ({ label, url }));
  return artist.links.length ? [...artist.links, { label: website, url: 'https://lukahere.com' }] : [];
}

export function CompanyAbout({ artist }: { artist: Pick<Artist, 'name' | 'username' | 'verified'> }) {
  const { t } = useSettings();
  const company = artist.verified === 'music'; const own = company ? companyOf(artist) : undefined; const name = own ? t(own.name as any) : artist.name; const about = own?.about ?? singerOn(artist)?.about;
  return (
    <View style={{ paddingHorizontal: SIDE, marginTop: 34, gap: 10 }}>
      {about ? <><T weight="bold" size={22}>{t('companyAbout')}</T><T size={15} style={{ lineHeight: 23, marginBottom: 10 }}>{t(about as any)}</T></> : null}
      <T weight="bold" size={about ? 17 : 22}>{t('companyRights')}</T>
      <T size={15} style={{ lineHeight: 23 }}>{t(company ? 'companyRightsText' : 'singerRightsText').replace('{name}', () => name)}</T>
      <T muted size={13}>{'\u00a9 ' + name}</T>
    </View>
  );
}
