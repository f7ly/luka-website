// The website's look: black and graphite, frosted glass, Space Grotesk with Cairo for Arabic.
import { Platform } from 'react-native';

export type Palette = {
  dark: boolean;
  bg: string;
  surface: string;
  raised: string;
  text: string;
  muted: string;
  faint: string;
  line: string;
  glass: string;
  glassEdge: string;
  accent: string;
  accentText: string;
  danger: string;
};

export const dark: Palette = {
  dark: true,
  bg: '#000000',
  surface: '#0d0e10',
  raised: '#1a1c20',
  text: '#ffffff',
  muted: 'rgba(255,255,255,0.62)',
  faint: 'rgba(255,255,255,0.38)',
  line: 'rgba(255,255,255,0.1)',
  glass: 'rgba(40,42,48,0.55)',
  glassEdge: 'rgba(255,255,255,0.16)',
  accent: '#ffffff',
  accentText: '#0b0b0c',
  danger: '#ff6b6b',
};

export const light: Palette = {
  dark: false,
  bg: '#f6f6f7',
  surface: '#ffffff',
  raised: '#ececef',
  text: '#111111',
  muted: 'rgba(17,17,17,0.6)',
  faint: 'rgba(17,17,17,0.38)',
  line: 'rgba(17,17,17,0.1)',
  glass: 'rgba(255,255,255,0.6)',
  glassEdge: 'rgba(255,255,255,0.9)',
  accent: '#111111',
  accentText: '#ffffff',
  danger: '#d64545',
};

// In the browser an Arabic word in an English line is drawn with the app's own Arabic font, not whatever the computer has.
const web = Platform.OS === 'web';
const latin = (name: string, arabic: string) => (web ? `${name}, ${arabic}, system-ui, sans-serif` : name);
export const fonts = {
  latin: { regular: latin('SpaceGrotesk_400Regular', 'Cairo_400Regular'), medium: latin('SpaceGrotesk_500Medium', 'Cairo_600SemiBold'), bold: latin('SpaceGrotesk_700Bold', 'Cairo_700Bold') },
  arabic: { regular: 'Cairo_400Regular', medium: 'Cairo_600SemiBold', bold: 'Cairo_700Bold' },
};

export const spring = { damping: 16, stiffness: 220, mass: 0.7 };
