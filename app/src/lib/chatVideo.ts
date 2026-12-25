// A video for a chat: picked (and trimmed) in the phone's own picker, small enough to go, with its first picture.
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { api } from './api';
import { sizeOf, UPLOAD_LIMIT } from './videoShrink';
import { frontOf } from './videoFront';
import { stillOf } from './videoStill';
import { put, type Trip } from './waveUpload';

export type ChatVideo = { uri: string; poster: string; w: number; h: number; seconds: number; ext: 'mp4' | 'mov' };
const LONGEST = 180;
export async function pickChatVideo(tooBig: string): Promise<ChatVideo | null> {
  const IP: any = ImagePicker;
  const r = await IP.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsEditing: true, videoMaxDuration: LONGEST, videoExportPreset: IP.VideoExportPreset?.H264_1280x720 });
  const v = r.canceled ? null : r.assets?.[0]; if (!v) return null;
  if (await sizeOf(v.uri) > UPLOAD_LIMIT) throw new Error(tooBig);
  const poster = await stillOf(v.uri, 0.1);
  return { uri: v.uri, poster, w: v.width || 0, h: v.height || 0, seconds: Math.round((Number(v.duration) || 0) / (Platform.OS === 'web' ? 1 : 1000)), ext: /\.mov($|\?|#)/i.test(v.uri) ? 'mov' : 'mp4' };
}
/** Sends it up; what the message carries. */
export async function sendChatVideo(v: ChatVideo, token: string | null, onPart: (p: number) => void = () => {}, go?: Trip) {
  const slot = (ext: string) => api<{ url: string; path: string }>('/api/app/s/message-upload', { method: 'POST', body: { ext }, token });
  const [film, face, ready] = await Promise.all([slot(v.ext), v.poster ? slot('jpg') : null, frontOf(v.uri)]);
  try { await Promise.all([put(film.url, { uri: ready.uri, type: v.ext === 'mov' ? 'video/quicktime' : 'video/mp4' }, onPart, go), face ? put(face.url, { uri: v.poster, type: 'image/jpeg' }, () => {}, go) : null]); } finally { ready.done(); }
  return { kind: 'video', path: film.path, ...(face ? { poster: face.path } : {}), w: v.w, h: v.h, seconds: v.seconds };
}
/** One picked from the pictures in the chat itself. */
export async function videoFrom(uri: string, w: number, h: number, seconds: number, tooBig: string): Promise<ChatVideo> {
  if (seconds > LONGEST + 1 || (await sizeOf(uri)) > UPLOAD_LIMIT) throw new Error(tooBig);
  return { uri, poster: await stillOf(uri, 0.1), w, h, seconds: Math.round(seconds), ext: /\.mov($|\?|#)/i.test(uri) ? 'mov' : 'mp4' };
}
