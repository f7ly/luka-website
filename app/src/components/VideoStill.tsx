// A video's picture where it has no cover of its own, and a draft's cover.
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { fileAt } from '../lib/clipFiles';
import { useSettings } from '../lib/settings';
import { coverOf, madeCover } from '../lib/videoCovers';
import { stillAt } from '../lib/waveEdit';
import type { Draft } from '../lib/waveDraft';
import { Icon } from './ui';

const FULL = { width: '100%', height: '100%' } as const;
/** Fills its parent; a small mark until (or unless) there's a picture. */
export function VideoStill({ uri, at = 0.5, opacity = 1 }: { uri: string; at?: number; opacity?: number }) {
  const { colors } = useSettings(); const [still, setStill] = useState(() => madeCover(uri, at));
  useEffect(() => { let on = true; setStill(madeCover(uri, at)); if (uri) coverOf(uri, at).then((x) => { if (on) setStill(x); }); return () => { on = false; }; }, [uri, at]);
  if (still) return <Image source={{ uri: still }} style={{ ...FULL, opacity }} contentFit="cover" transition={180} />;
  return <View style={{ ...FULL, alignItems: 'center', justifyContent: 'center' }}><Icon name="play" size={26} color={colors.muted} /></View>;
}
/** A draft's: the one picked for it, its first photo, or a moment out of its video. */
export function DraftCover({ draft, opacity = 1 }: { draft: Draft; opacity?: number }) {
  const [lost, setLost] = useState(''); const picked = (draft.cover || '').split('#')[0];
  if (picked && lost !== picked) return <Image source={{ uri: picked }} style={{ ...FULL, opacity }} contentFit="cover" onError={() => setLost(picked)} />;
  const e = draft.edits; const from = e?.clips?.[0]?.a ?? e?.trimStart ?? 0; const to = e?.clips?.[0]?.b || e?.trimEnd || draft.media[0]?.duration || from + 1;
  const place = fileAt(draft.media, stillAt(from, to)); const file = draft.media[place.i];
  if (!file) return null;
  return file.type === 'photo' ? <Image source={{ uri: file.uri }} style={{ ...FULL, opacity }} contentFit="cover" /> : <VideoStill uri={file.uri} at={place.at} opacity={opacity} />;
}
