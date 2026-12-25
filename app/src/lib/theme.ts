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
  /** Buttons and marks, the same as words or icons on the page, and over a picture or a video. */
  brand: string; brandInk: string; brandOver: string; brandSoft: string;
  /** What's written on `brand`; the same button on what is always dark (a camera, an editor, over a video), and its words. */
  brandText: string; over: string; overText: string;
  /** A like, a delete, a warning. */
  red: string;
  /** The second action colour, and as words or icons on the page. */
  blue: string; blueInk: string;
  /** Your own bubble in a chat. */
  mine: string; mineText: string;
  /** The strong button (black on light, white on dark), and what's written on it. */
  solid: string; solidText: string; /** The same as words or an icon on the page. */ solidInk: string;
  /** Switches that are on. */
  on: string;
  /** Which theme it is; empty for the phone's own dark and light. */
  theme: string;
  /** Behind a whole page: clear where the theme has a drawing (it's under the page, see Backdrop), else the ground. */
  page: string;
  /** The drawing's name and its colour; empty: none. */
  art: string; artColor: string;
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
  danger: '#ffffff',
  brand: '#ffffff', brandInk: '#ffffff', brandOver: '#ffffff', brandSoft: 'rgba(255,255,255,0.16)', brandText: '#000000', over: '#ffffff', overText: '#000000', red: '#ffffff', blue: '#20b8f0', blueInk: '#20b8f0',
  mine: '#ffffff', mineText: '#000000', solid: '#ffffff', solidText: '#000000', solidInk: '#ffffff', on: '#8e9198', theme: '', page: '#000000', art: '', artColor: '',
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
  danger: '#111111',
  brand: '#111111', brandInk: '#111111', brandOver: '#ffffff', brandSoft: 'rgba(17,17,17,0.1)', brandText: '#ffffff', over: '#ffffff', overText: '#000000', red: '#111111', blue: '#20b8f0', blueInk: '#20b8f0',
  mine: '#111111', mineText: '#f6f6f7', solid: '#111111', solidText: '#f6f6f7', solidInk: '#111111', on: '#3a3d44', theme: '', page: '#f6f6f7', art: '', artColor: '',
};

// In the browser an Arabic word in an English line is drawn with the app's own Arabic font, not whatever the computer has.
const web = Platform.OS === 'web';
const latin = (name: string, arabic: string) => (web ? `${name}, ${arabic}, system-ui, sans-serif` : name);
export const fonts = {
  latin: { regular: latin('SpaceGrotesk_400Regular', 'Cairo_400Regular'), medium: latin('SpaceGrotesk_500Medium', 'Cairo_600SemiBold'), bold: latin('SpaceGrotesk_700Bold', 'Cairo_700Bold') },
  arabic: { regular: 'Cairo_400Regular', medium: 'Cairo_600SemiBold', bold: 'Cairo_700Bold' },
};

export const spring = { damping: 16, stiffness: 220, mass: 0.7 };
