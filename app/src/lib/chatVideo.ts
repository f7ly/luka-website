// A video for a chat: picked (and trimmed) in the phone's own picker, small enough to go, with its first picture.
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { api } from './api';
import { sizeOf, UPLOAD_LIMIT } from './videoShrink';
import { put } from './waveUpload';

export type ChatVideo = { uri: string; poster: string; w: number; h: number; seconds: number; ext: 'mp4' | 'mov' };
const LONGEST = 180;
export async function pickChatVideo(tooBig: string): Promise<ChatVideo | null> {
  const IP: any = ImagePicker;
  const r = await IP.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsEditing: true, videoMaxDuration: LONGEST, videoExportPreset: IP.VideoExportPreset?.H264_1280x720 });
  const v = r.canceled ? null : r.assets?.[0]; if (!v) return null;
  if (await sizeOf(v.uri) > UPLOAD_LIMIT) throw new Error(tooBig);
  let poster = '';
  if (Platform.OS !== 'web') try {
    const { createVideoPlayer } = require('expo-video'); const { ImageManipulator, SaveFormat } = require('expo-image-manipulator'); const player = createVideoPlayer(v.uri);
    try { const [x] = await player.generateThumbnailsAsync([0.1], { maxWidth: 720 }); if (x) poster = (await (await ImageManipulator.manipulate(x).renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })).uri; } finally { player.release(); }
  } catch { /* goes without one */ }
  return { uri: v.uri, poster, w: v.width || 0, h: v.height || 0, seconds: Math.round((Number(v.duration) || 0) / (Platform.OS === 'web' ? 1 : 1000)), ext: /\.mov($|\?|#)/i.test(v.uri) ? 'mov' : 'mp4' };
}
/** Sends it up; what the message carries. */
export async function sendChatVideo(v: ChatVideo, token: string | null, onPart: (p: number) => void = () => {}) {
  const slot = (ext: string) => api<{ url: string; path: string }>('/api/app/s/message-upload', { method: 'POST', body: { ext }, token });
  const [film, face] = await Promise.all([slot(v.ext), v.poster ? slot('jpg') : null]);
  await Promise.all([put(film.url, { uri: v.uri, type: v.ext === 'mov' ? 'video/quicktime' : 'video/mp4' }, onPart), face ? put(face.url, { uri: v.poster, type: 'image/jpeg' }, () => {}) : null]);
  return { kind: 'video', path: film.path, ...(face ? { poster: face.path } : {}), w: v.w, h: v.h, seconds: v.seconds };
}
