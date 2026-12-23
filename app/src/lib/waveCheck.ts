// Checks a wave (or a draft) before it goes up: its files are on the phone and can be read, it isn't too
// long or too heavy, it's sharp enough, and its picture and words follow the rules.
import { Platform } from 'react-native';
import { api } from './api';
import type { Media } from './waveDraft';
import { MAX_WAVE_SECONDS } from './waves';

export type Finding = { key: 'missing' | 'empty' | 'long' | 'soft' | 'against'; stops: boolean; hits?: string[] };
const files = () => require('expo-file-system/legacy');

/** What's wrong with the files themselves (nothing: ready to go up). */
export async function checkFiles(media: Media[], seconds?: number): Promise<Finding[]> {
  const found: Finding[] = [];
  if (!media.length) return [{ key: 'missing', stops: true }];
  if (Platform.OS !== 'web') for (const m of media) {
    if (!/^file:/.test(m.uri)) continue;
    const info = await files().getInfoAsync(m.uri.split('#')[0], { size: true }).catch(() => null);
    if (!info?.exists) { found.push({ key: 'missing', stops: true }); break; }
    if (!Number(info.size)) { found.push({ key: 'empty', stops: true }); break; }
  }
  const v = media.find((m) => m.type === 'video');
  if (v && (seconds ?? v.duration) > MAX_WAVE_SECONDS + 1) found.push({ key: 'long', stops: true });
  if (media.some((m) => m.width && m.height && Math.min(m.width, m.height) < 480)) found.push({ key: 'soft', stops: false });
  return found;
}

/** Asks whether the picture and the words follow the rules ('later': it's checked once it's up instead). */
export async function checkRules(picture: string | null, words: string, token: string | null): Promise<{ state: 'ok' | 'against' | 'later'; hits?: string[] }> {
  if (!picture || Platform.OS === 'web') return { state: 'later' };
  try {
    const IM = require('expo-image-manipulator');
    const small = await IM.manipulateAsync(picture, [{ resize: { width: 480 } }], { compress: 0.6, format: IM.SaveFormat.JPEG, base64: true });
    return await api('/api/app/w/check', { method: 'POST', body: { picture: 'data:image/jpeg;base64,' + small.base64, words }, token });
  } catch { return { state: 'later' }; }
}
