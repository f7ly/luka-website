// Story settings over the story they were opened from (or over the story being made): closing them, you're back on it.
import { Night } from '../lib/settings';
import WaveSettings from './wave-settings';

export default function StorySettings() { return <Night><WaveSettings over /></Night>; }
