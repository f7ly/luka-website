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
  luxuryksa: { name: 'luxuryName', about: 'luxuryAbout', site: 'https://www.luxuryksa.com', links: [
    ['YouTube', 'https://www.youtube.com/@LuxuryKSA'], ['Instagram', 'https://www.instagram.com/luxuryksa'], ['X', 'https://x.com/LuxuryKSA_'], ['Facebook', 'https://www.facebook.com/LuxuryEventsKSA'],
  ] },
};
/** Singers with a page here: a few words about them, and their own accounts as their channel gives them. */
const SINGERS: Record<string, { about: string; links: [string, string][] }> = {
  aseelhameem: { about: 'aseelAbout', links: [['YouTube', 'https://www.youtube.com/@AseelHameem'], ['Instagram', 'https://www.instagram.com/aseelhameem'], ['TikTok', 'https://www.tiktok.com/@aseelhameem']] },
  falahshthein: { about: 'falahAbout', links: [['YouTube', 'https://www.youtube.com/@falahshthein'], ['Instagram', 'https://www.instagram.com/FalahShthein'], ['Snapchat', 'https://www.snapchat.com/add/FalahShthein'], ['X', 'https://x.com/FalahShthein']] },
  abdullahalmokhles: { about: 'mokhlesAbout', links: [['YouTube', 'https://www.youtube.com/@abdullahalmokhles'], ['Instagram', 'https://www.instagram.com/4b_yam'], ['TikTok', 'https://www.tiktok.com/@bnmkles'], ['Snapchat', 'https://www.snapchat.com/add/a-sh26']] },
  ghreebalmokles: { about: 'ghareebAbout', links: [['YouTube', 'https://www.youtube.com/@GhreebAlmokles'], ['Instagram', 'https://www.instagram.com/soot_alakdod_'], ['TikTok', 'https://www.tiktok.com/@soot.30'], ['Snapchat', 'https://www.snapchat.com/add/soot.alakdod'], ['X', 'https://x.com/soot_alakdod']] },
  alfarwan: { about: 'farwanAbout', links: [['YouTube', 'https://www.youtube.com/@Alfarwan'], ['Instagram', 'https://www.instagram.com/o.ui'], ['TikTok', 'https://www.tiktok.com/@q555h'], ['Snapchat', 'https://www.snapchat.com/add/q555h']] },
  mohammedabdo: { about: 'abdoAbout', links: [['YouTube', 'https://www.youtube.com/@MohammedAbdoOfficial']] },
  rabehsaqer: { about: 'rabehAbout', links: [['YouTube', 'https://www.youtube.com/@RabehSaqer'], ['Instagram', 'https://www.instagram.com/RabehSaqer'], ['TikTok', 'https://www.tiktok.com/@rabehsaqer'], ['X', 'https://x.com/RabehSaqer']] },
  khalidabdulrahman: { about: 'khaledAbout', links: [['YouTube', 'https://www.youtube.com/@KhalidAbdulrahman'], ['Instagram', 'https://www.instagram.com/khalidkamn'], ['TikTok', 'https://www.tiktok.com/@singer.khalid'], ['Snapchat', 'https://www.snapchat.com/add/singer_khalid'], ['X', 'https://x.com/kuhp2222']] },
  ayed: { about: 'ayedAbout', links: [['TikTok', 'https://www.tiktok.com/@ayedofficial']] },
  aseelabubakr: { about: 'aseelAbAbout', links: [['YouTube', 'https://www.youtube.com/@Aseel_Abubakr'], ['Instagram', 'https://www.instagram.com/aseel.abubakr'], ['TikTok', 'https://www.tiktok.com/@aseel_abubakr'], ['X', 'https://x.com/Aseel_abubakr']] },
  artist: { about: 'rakanAbout', links: [['YouTube', 'https://www.youtube.com/@RakanKhalidOfficial']] },
  sultanalmurshed: { about: 'sultanAbout', links: [['YouTube', 'https://www.youtube.com/@sultanalmurshedl4899']] },
  abbasibrahim: { about: 'abbasAbout', links: [] },
  jawadalali: { about: 'jawadAbout', links: [['YouTube', 'https://www.youtube.com/@Jawadalaliyoutube']] },
  ibrahimalhakmi: { about: 'hakmiAbout', links: [['YouTube', 'https://www.youtube.com/@IbrahimAlHakmi'], ['Instagram', 'https://www.instagram.com/ibrahimal7akmi'], ['TikTok', 'https://www.tiktok.com/@ibrahimal7akmi'], ['X', 'https://x.com/ibrahimal7akmi']] },
  daliamubarak: { about: 'daliaAbout', links: [['YouTube', 'https://www.youtube.com/@Dalia'], ['Instagram', 'https://www.instagram.com/daliamubarakofficial'], ['TikTok', 'https://www.tiktok.com/@daliamubarakofficial'], ['Snapchat', 'https://www.snapchat.com/add/DaliaMubarak'], ['X', 'https://x.com/DaliaMubarak']] },
  zenaemad: { about: 'zenaAbout', links: [['YouTube', 'https://www.youtube.com/@ZenaEmadOfficial'], ['Instagram', 'https://www.instagram.com/zenaemaad'], ['TikTok', 'https://www.tiktok.com/@zenaemaaad'], ['X', 'https://x.com/zenaemaad']] },
  ahlam: { about: 'ahlamAbout', links: [['YouTube', 'https://www.youtube.com/@Ahlam'], ['Instagram', 'https://www.instagram.com/ahlamalshamsi'], ['TikTok', 'https://www.tiktok.com/@ahlamalshamsi'], ['Snapchat', 'https://www.snapchat.com/add/snapahlam'], ['X', 'https://x.com/AhlamAlShamsi']] },
  eidaalmenhali: { about: 'eidaAbout', links: [['YouTube', 'https://www.youtube.com/@EidaAlMenhali'], ['Instagram', 'https://www.instagram.com/Eida1AlMenhali'], ['TikTok', 'https://www.tiktok.com/@eida1almenhali'], ['X', 'https://x.com/Eida1Almenhali']] },
  shammahamdan: { about: 'shammaAbout', links: [['YouTube', 'https://www.youtube.com/@ShammaHamdan'], ['Instagram', 'https://www.instagram.com/shamma1hamdan'], ['X', 'https://x.com/Shamma_Hamdan']] },
  mehadhamad: { about: 'mehadAbout', links: [['YouTube', 'https://www.youtube.com/@mehadhamadofficial'], ['Instagram', 'https://www.instagram.com/mehadhamadofficial'], ['X', 'https://x.com/mehadhamad']] },
  hamadalameri: { about: 'hamadAbout', links: [['YouTube', 'https://www.youtube.com/@hamadalameri2868'], ['Instagram', 'https://www.instagram.com/hamadalameri111'], ['Snapchat', 'https://www.snapchat.com/add/hmdalameri1']] },
  aryam: { about: 'aryamAbout', links: [['YouTube', 'https://www.youtube.com/@aryamemarat'], ['Instagram', 'https://www.instagram.com/Aryamemarat'], ['Snapchat', 'https://www.snapchat.com/add/Aryamuae'], ['X', 'https://x.com/Aryam_UAE']] },
  dianahaddad: { about: 'dianaAbout', links: [['YouTube', 'https://www.youtube.com/@DianaHaddad'], ['Instagram', 'https://www.instagram.com/DianaHaddadofficial'], ['X', 'https://x.com/dianahaddad']] },
  fahadalkubaisi: { about: 'fahadAbout', links: [['YouTube', 'https://www.youtube.com/@fahadalkubaisi'], ['Instagram', 'https://www.instagram.com/ALKUBAISIOFFICIAL'], ['TikTok', 'https://www.tiktok.com/@alkubaisiofficial'], ['X', 'https://x.com/FahadAlkubaisi']] },
  eisaalkubaisi: { about: 'eisaAbout', links: [['YouTube', 'https://www.youtube.com/@EisaAlKubaisi']] },
  rashedalmajid: { about: 'rashedAbout', links: [['YouTube', 'https://www.youtube.com/@rashedalmajid'], ['Instagram', 'https://www.instagram.com/rashedtv'], ['TikTok', 'https://www.tiktok.com/@rashed_almajid'], ['X', 'https://x.com/RashedTV']] },
  mohammedalzailai: { about: 'zailaiAbout', links: [['YouTube', 'https://www.youtube.com/@alzelaai'], ['Instagram', 'https://www.instagram.com/alzelaai'], ['Snapchat', 'https://www.snapchat.com/add/alzela3i']] },
  monaamarsh: { about: 'monaAbout', links: [] },
  ibraheemalsul6an: { about: 'ibrahimSAbout', links: [['YouTube', 'https://www.youtube.com/@ibraheemalsul6an'], ['Instagram', 'https://www.instagram.com/alsul6anibraheem'], ['Snapchat', 'https://www.snapchat.com/add/alsul6an99'], ['X', 'https://x.com/ibrahimalsol6an']] },
  jaberalkaser: { about: 'jaberAbout', links: [['YouTube', 'https://www.youtube.com/@mesqa3'], ['TikTok', 'https://www.tiktok.com/@messqa3']] },
  mashael: { about: 'mashaelAbout', links: [['YouTube', 'https://www.youtube.com/@mashael'], ['Instagram', 'https://www.instagram.com/mashael_official'], ['X', 'https://x.com/masha3elstar']] },
  abdulmajeedabdullah: { about: 'majeedAbout', links: [['YouTube', 'https://www.youtube.com/@abdulmajeedabdullah'], ['Instagram', 'https://www.instagram.com/Abdulmajeedabdullah'], ['TikTok', 'https://www.tiktok.com/@abdulmajeedabdullah'], ['X', 'https://x.com/abdulmajeed6531']] },
  majidalmohandis: { about: 'majidAbout', links: [['YouTube', 'https://www.youtube.com/@majedmohandes'], ['Instagram', 'https://www.instagram.com/majidalmohandis'], ['TikTok', 'https://www.tiktok.com/@majidalmohandis'], ['X', 'https://x.com/majidalmohandis']] },
  essamkamal: { about: 'essamAbout', links: [['YouTube', 'https://www.youtube.com/@essamkamal'], ['Instagram', 'https://www.instagram.com/EssamKamall'], ['X', 'https://x.com/EssamKamall']] },
  sherine: { about: 'sherineAbout', links: [['YouTube', 'https://www.youtube.com/@sherine'], ['Instagram', 'https://www.instagram.com/sherine'], ['X', 'https://x.com/sherine']] },
  angham: { about: 'anghamAbout', links: [['YouTube', 'https://www.youtube.com/@Angham'], ['Instagram', 'https://www.instagram.com/Anghamofficial'], ['TikTok', 'https://www.tiktok.com/@angham'], ['X', 'https://x.com/Angham']] },
  bahaasultan: { about: 'bahaaAbout', links: [['YouTube', 'https://www.youtube.com/@BahaaSultan'], ['Instagram', 'https://www.instagram.com/bahaasultanofficial']] },
  hussainaljassmi: { about: 'jassmiAbout', links: [['YouTube', 'https://www.youtube.com/@HussainAlJassmi'], ['Instagram', 'https://www.instagram.com/7sainaljassmi'], ['TikTok', 'https://www.tiktok.com/@7sainaljassmi'], ['X', 'https://x.com/7sainaljassmi']] },
  balqees: { about: 'balqeesAbout', links: [['YouTube', 'https://www.youtube.com/@Balqees'], ['Instagram', 'https://www.instagram.com/balqeesfathi'], ['TikTok', 'https://www.tiktok.com/@balqeesfathi'], ['Snapchat', 'https://www.snapchat.com/add/balqeeesss'], ['X', 'https://x.com/balqeesfathi']] },
  ahmedalharmi: { about: 'harmiAbout', links: [['YouTube', 'https://www.youtube.com/@AhmedAlharmi'], ['X', 'https://x.com/ahmedalharmi']] },
  adelebrahim: { about: 'adelAbout', links: [['YouTube', 'https://www.youtube.com/@AdelEbrahim'], ['Instagram', 'https://www.instagram.com/adel_ebrahim'], ['X', 'https://x.com/3adel_ebrahim']] },
  mohamedalshehhi: { about: 'shehhiAbout', links: [['YouTube', 'https://www.youtube.com/@MohamedAlShehhi'], ['Instagram', 'https://www.instagram.com/malsh7i'], ['X', 'https://x.com/mallsh7i']] },
  esraaalaseel: { about: 'esraaAbout', links: [['YouTube', 'https://www.youtube.com/@esraalaseill']] },
  yaserabdalwahab: { about: 'yaserAbout', links: [['YouTube', 'https://www.youtube.com/@yaserabdalwahab'], ['Instagram', 'https://www.instagram.com/yaserabdalwahab'], ['Snapchat', 'https://www.snapchat.com/add/yaser_alwahab']] },
  essaalmarzoug: { about: 'marzougAbout', links: [['YouTube', 'https://www.youtube.com/@essalmarzoug'], ['Instagram', 'https://www.instagram.com/essa_almarzoug'], ['TikTok', 'https://www.tiktok.com/@eam209'], ['Snapchat', 'https://www.snapchat.com/add/d8belif2'], ['X', 'https://x.com/esa_almarzoug']] },
  nawal: { about: 'nawalAbout', links: [['YouTube', 'https://www.youtube.com/@Nawalofficialchannel'], ['Instagram', 'https://www.instagram.com/nawal'], ['X', 'https://x.com/nawalalq8iya']] },
  rashedalfares: { about: 'faresAbout', links: [['YouTube', 'https://www.youtube.com/@RashedAlFares'], ['Instagram', 'https://www.instagram.com/RashedAlFares'], ['X', 'https://x.com/rashedalfares']] },
  naifalbadr: { about: 'badrAbout', links: [['YouTube', 'https://www.youtube.com/@naifalbadr1']] },
  saadalfahad: { about: 'saadAbout', links: [] },
  ismailmubarak: { about: 'ismailAbout', links: [['YouTube', 'https://www.youtube.com/@IsmailMubarak'], ['Instagram', 'https://www.instagram.com/ismail_mubarak_official'], ['X', 'https://x.com/ismaeel_mubarak']] },
  naifalnaif: { about: 'naifAbout', links: [['YouTube', 'https://www.youtube.com/@naifalnaifSINGER'], ['Instagram', 'https://www.instagram.com/naif_alnaif'], ['X', 'https://x.com/naif_alnaif']] },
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
