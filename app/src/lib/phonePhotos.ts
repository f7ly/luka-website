// The phone's photos in the phone's own order: what was saved to it last comes first, whenever it was taken
// (a picture from last year saved today is the newest). That order is the one inside its album of everything.
import { Platform } from 'react-native';
import Storage, { readNow } from './storage';

export type PhoneAlbum = { id: string; title: string; assetCount: number; type?: string };
const KEY = 'luka.recentsAlbum'; const WAIT = 1500;
const SAVED = /^(recently saved|المحفوظ)/i; const ALL = /^(recents|الأحدث|الأخيرة|كل الصور|camera roll|all photos)$/i;
/** The phone's own Favorites. */
const LIKED = /^(favou?rites|المفضلة|المفضّلة)$/i; const liked = (a: PhoneAlbum) => a.type !== 'album' && LIKED.test(a.title.trim());
let albums: PhoneAlbum[] = []; let everything = ''; let reading: Promise<PhoneAlbum[]> | null = null;
export const albumsNow = () => albums;

/** Which album holds everything: the phone's own, never one somebody made with the same name. */
export function allOf(list: PhoneAlbum[], total = 0) {
  const own = list.filter((a) => a.type === 'smartAlbum');
  // In a language not listed here: only one that really has as many as the whole phone.
  return (own.find((a) => ALL.test(a.title.trim())) || (total ? own.find((a) => a.assetCount >= total && !SAVED.test(a.title.trim())) : undefined))?.id || '';
}
/** Favorites first, Recently Saved after it, then the biggest; the one with everything is Recents already. */
export const inOrder = (list: PhoneAlbum[], all: string) => list.filter((a) => a.assetCount > 0 && a.id !== all)
  .sort((a, b) => Number(liked(b)) - Number(liked(a)) || Number(SAVED.test(b.title.trim())) - Number(SAVED.test(a.title.trim())) || b.assetCount - a.assetCount);

/** The albums, read once at a time. */
export function readAlbums(ML: any): Promise<PhoneAlbum[]> {
  reading ||= ML.getAlbumsAsync({ includeSmartAlbums: true }).then(async (list: PhoneAlbum[]) => {
    const all = Platform.OS === 'android' ? '' : allOf(list) || allOf(list, (await ML.getAssetsAsync({ first: 1, mediaType: ['photo', 'video'] }).catch(() => null))?.totalCount || 0); if (all && all !== everything) Storage.setItem(KEY, all).catch(() => {});
    everything = all; albums = inOrder(list, all); return albums;
  }).finally(() => { reading = null; });
  return reading!;
}
async function allId(ML: any) {
  if (Platform.OS === 'android') return '';
  everything ||= readNow(KEY) || ''; if (everything) return everything;
  // The very first time only: not waited for long.
  await Promise.race([readAlbums(ML).catch(() => []), new Promise((done) => setTimeout(done, WAIT))]);
  return everything;
}
/** Newest saved first. `album`: one of the phone's, or none for everything. `from`: where the page before was read. */
export async function readPhotos(ML: any, ask: { first: number; after?: string; album?: string; from?: string; mediaType?: string[]; mediaSubtypes?: string[] }) {
  const { album, from, ...rest } = ask; const source = from ?? (album || await allId(ML));
  const read = (id: string) => ML.getAssetsAsync({ mediaType: ['photo', 'video'], ...rest, ...(id ? { album: id } : {}), ...(Platform.OS === 'android' ? { sortBy: [[ML.SortBy.modificationTime, false]] } : {}) });
  try { return { ...(await read(source)), from: source }; } catch (problem) {
    // Kept from another phone: that album isn't here.
    if (album || !source || rest.after) throw problem;
    everything = ''; return { ...(await read('')), from: '' };
  }
}
