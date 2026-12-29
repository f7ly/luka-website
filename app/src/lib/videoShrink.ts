// Any video goes in: 4K, 120 fps, HDR, a long one. What goes up is 1080p (what stories and waves are
// watched at), because each file can be at most about 48 MB. The phone converts it itself as it's
// picked once more in its own picker (and trims it to a minute if it's longer). If it's still too
// big after that (a long, very busy video), it can be made shorter (still 1080p) or kept whole at 720p.
// Photos go up to 4K on their longest side.
import { Alert, Platform } from 'react-native';

export const UPLOAD_LIMIT = 48 * 1024 * 1024;
export type Picked = { uri: string; width: number; height: number; duration: number };
type T = (key: any, vars?: Record<string, string | number>) => string;

/** Does this video need converting before it goes up? Only when it can't go up as it is (too heavy
 *  or too long): a short 4K clip or a screen recording goes up as it is, at its own sharpness. */
export function needsShrink(v: { duration?: number }, size: number, maxSeconds: number) {
  return size > UPLOAD_LIMIT || (Number(v.duration) || 0) > maxSeconds + 0.5;
}

export async function sizeOf(uri: string) {
  if (Platform.OS === 'web') return 0;
  try { return Number((await require('expo-file-system/legacy').getInfoAsync(uri.split('#')[0], { size: true }))?.size) || 0; } catch { return 0; }
}

async function convert(maxSeconds: number, trim: boolean, small: boolean): Promise<Picked | null> {
  const IP = require('expo-image-picker');
  const r = await IP.launchImageLibraryAsync({
    mediaTypes: ['videos'], quality: 1, allowsEditing: trim, videoMaxDuration: trim ? maxSeconds : 0,
    videoExportPreset: small ? IP.VideoExportPreset.H264_1280x720 : IP.VideoExportPreset.HEVC_1920x1080,
  });
  const v = r.canceled ? null : r.assets?.[0];
  if (!v) return null;
  return { uri: v.uri, width: v.width || (small ? 720 : 1080), height: v.height || (small ? 1280 : 1920), duration: Math.min(maxSeconds, (Number(v.duration) || 0) / 1000 || maxSeconds) };
}

/** Asks, opens the phone's picker to convert, checks the result; calls `done` with a video that fits. */
export function shrinkVideo(t: T, why: 'long' | 'big' | 'sharp', maxSeconds: number, done: (v: Picked) => void) {
  const run = async (trim: boolean, small: boolean, seconds = maxSeconds) => {
    try {
      const v = await convert(seconds, trim, small);
      if (!v) return;
      const size = await sizeOf(v.uri);
      if (size > UPLOAD_LIMIT && !small) {
        // Still heavy: shorter at the same sharpness, or all of it a step down.
        const fits = Math.max(5, Math.floor((v.duration * UPLOAD_LIMIT) / size * 0.92));
        Alert.alert(t('stillTooBig'), t('stillTooBigHint', { n: fits }), [
          { text: t('cancel'), style: 'cancel' },
          { text: t('makeShorter', { n: fits }), onPress: () => run(true, false, fits) },
          { text: t('keepAll720'), onPress: () => run(v.duration > maxSeconds, true) },
        ]);
        return;
      }
      if (size > UPLOAD_LIMIT) { Alert.alert(t('stillTooBig'), t('pickShorter')); return; }
      done(v);
    } catch (problem: any) {
      require('./errors').reportError(problem, { place: 'video convert' });
      Alert.alert(t('convertFailed'));
    }
  };
  const title = why === 'long' ? t('longVideoTrim') : why === 'sharp' ? t('sharpVideo') : t('bigVideoShrink');
  Alert.alert(title, '', [
    { text: t('cancel'), style: 'cancel' },
    { text: t('trimIt'), onPress: () => run(why === 'long', false) },
  ]);
}

/** A video longer than allowed: straight into the phone's trimmer, no question first (a heavy one goes up in pieces). */
export function trimVideo(maxSeconds: number, done: (v: Picked) => void, failed: () => void) {
  convert(maxSeconds, true, false).then((v) => { if (v) done(v); }).catch((problem) => { require('./errors').reportError(problem, { place: 'video trim' }); failed(); });
}

/** Too heavy to go up: no message, just a small buzz (the tile shows it's over the limit). */
export function heavyBuzz() {
  try { require('./haptics').notificationAsync(require('./haptics').NotificationFeedbackType.Warning); } catch { /* no buzz */ }
}

/** The badge drawn on a gallery tile that is over the limit. */
export const HEAVY_LABEL = '+48MB';

/** A photo sized for posting: up to 4K on its longest side, as a JPEG. */
export async function photoFor(uri: string, width: number, height: number, longest = 3840) {
  if (Platform.OS === 'web') return { uri, width, height };
  const IM = require('expo-image-manipulator');
  const long = Math.max(width, height);
  const resize = long > longest ? [{ resize: width >= height ? { width: longest } : { height: longest } }] : [];
  const out = await IM.manipulateAsync(uri, resize, { compress: 0.93, format: IM.SaveFormat.JPEG });
  return { uri: out.uri as string, width: out.width as number, height: out.height as number };
}
