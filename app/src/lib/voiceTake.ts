import { RecordingPresets, type RecordingOptions } from 'expo-audio';

/** One microphone, the whole of the voice. */
export const VOICE: RecordingOptions = { ...RecordingPresets.HIGH_QUALITY, sampleRate: 48000, numberOfChannels: 1, bitRate: 128000 };
