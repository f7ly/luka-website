// Your stories saved to this phone's Photos as they're posted, if you turned that on (each phone has its own Photos).
import Storage, { readNow } from './storage';

const KEY = 'luka.story.toPhotos';
export const savesStories = () => readNow(KEY) === '1';
/** On only once the phone lets things be added to Photos. False: it doesn't. */
export async function saveStories(on: boolean): Promise<boolean> {
  if (on) {
    try { const { granted } = await require('expo-media-library/legacy').requestPermissionsAsync(true); if (!granted) return false; } catch { return false; }
    await Storage.setItem(KEY, '1');
  } else await Storage.removeItem(KEY);
  return true;
}
/** One into Photos. It never holds up the posting, nor stops it. */
export async function storyToPhotos(uri: string) {
  try { await require('expo-media-library/legacy').saveToLibraryAsync(/^file:/.test(uri) ? uri : 'file://' + uri); } catch { /* it's still posted */ }
}
