// Links from before: what you asked to see less of is a part of Content preferences.
import { Redirect } from 'expo-router';

export default function WaveLess() { return <Redirect href={{ pathname: '/wave-settings', params: { page: 'content' } }} />; }
