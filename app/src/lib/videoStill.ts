// One picture out of a video, saved as a file (nothing when the phone can't).
import { Platform } from 'react-native';

export async function stillOf(uri: string, at: number, maxWidth = 720): Promise<string> {
  if (Platform.OS === 'web') return '';
  try {
    const { createVideoPlayer } = require('expo-video'); const { ImageManipulator, SaveFormat } = require('expo-image-manipulator'); const player = createVideoPlayer(uri);
    try { const [x] = await player.generateThumbnailsAsync([at], { maxWidth }); return x ? (await (await ImageManipulator.manipulate(x).renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })).uri : ''; } finally { player.release(); }
  } catch { return ''; }
}
