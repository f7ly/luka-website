// At the foot of a company's page, where an artist's has questions: who they are, and whose the rights are.
import { View } from 'react-native';
import type { Artist } from '../lib/catalog';
import { useSettings } from '../lib/settings';
import { SIDE } from './MusicParts';
import { T } from './ui';

export function CompanyAbout({ artist }: { artist: Pick<Artist, 'name' | 'username'> }) {
  const { t } = useSettings();
  const rotana = (artist.username || '').toLowerCase() === 'rotana'; const name = rotana ? t('rotanaName') : artist.name;
  return (
    <View style={{ paddingHorizontal: SIDE, marginTop: 34, gap: 10 }}>
      {rotana ? <><T weight="bold" size={22}>{t('companyAbout')}</T><T size={15} style={{ lineHeight: 23, marginBottom: 10 }}>{t('rotanaAbout')}</T></> : null}
      <T weight="bold" size={rotana ? 17 : 22}>{t('companyRights')}</T>
      <T size={15} style={{ lineHeight: 23 }}>{t('companyRightsText').replace('{name}', () => name)}</T>
      <T muted size={13}>{'\u00a9 ' + name}</T>
    </View>
  );
}
