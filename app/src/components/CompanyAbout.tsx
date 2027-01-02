// At the foot of a company's page, where an artist's has questions: who they are, and whose the rights are.
import { View } from 'react-native';
import type { Artist } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { SIDE } from './MusicParts';
import { T } from './ui';

const isRotana = (artist: { username: string }) => (artist.username || '').toLowerCase() === 'rotana';
/** Their own accounts. */
const ROTANA = [
  ['YouTube', 'https://www.youtube.com/@rotanamusic'], ['Instagram', 'https://www.instagram.com/rotanamusic'], ['TikTok', 'https://www.tiktok.com/@rotanamusic'],
  ['Snapchat', 'https://www.snapchat.com/add/rotanamusic'], ['X', 'https://x.com/RotanaMusic'], ['Facebook', 'https://www.facebook.com/rotanamusic'],
].map(([label, url]) => ({ label, url }));

/** The accounts under a page: a company's end with its own site, an artist's with ours. */
export function pageLinks(artist: Artist, website: string) {
  if (artist.verified === 'music') return isRotana(artist) ? [...ROTANA, { label: website, url: 'https://www.rotana.net' }] : artist.links;
  return artist.links.length ? [...artist.links, { label: website, url: 'https://lukahere.com' }] : [];
}

export function CompanyAbout({ artist }: { artist: Pick<Artist, 'name' | 'username'> }) {
  const { t } = useSettings();
  const rotana = isRotana(artist); const name = rotana ? t('rotanaName') : artist.name;
  return (
    <View style={{ paddingHorizontal: SIDE, marginTop: 34, gap: 10 }}>
      {rotana ? <><T weight="bold" size={22}>{t('companyAbout')}</T><T size={15} style={{ lineHeight: 23, marginBottom: 10 }}>{t('rotanaAbout')}</T></> : null}
      <T weight="bold" size={rotana ? 17 : 22}>{t('companyRights')}</T>
      <T size={15} style={{ lineHeight: 23 }}>{t('companyRightsText').replace('{name}', () => name)}</T>
      <T muted size={13}>{'\u00a9 ' + name}</T>
    </View>
  );
}
