// The app's look: black on white or white on black, the phone's own letters. What's picked is always the opposite of the page.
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
  /** A round button standing over a picture at the top of a page. */ veil: string;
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
  /** Switches that are on, the dot on them, and the ground of one that's off (its dot is white). */
  on: string; onDot: string; off: string;
  /** A sheet from the bottom, a card in it, and a button in it. */
  sheet: string; card: string; inSheet: string;
  /** The wide line between two groups of a menu. */
  band: string;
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
  surface: '#17181c',
  raised: '#1d1f24',
  text: '#ffffff',
  muted: '#8e9199',
  faint: '#5f626a',
  line: 'rgba(255,255,255,0.1)',
  glass: 'rgba(40,42,48,0.55)', veil: 'rgba(16,17,20,0.62)',
  glassEdge: 'rgba(255,255,255,0.16)',
  accent: '#ffffff',
  accentText: '#000000',
  danger: '#ffffff',
  brand: '#ffffff', brandInk: '#ffffff', brandOver: '#ffffff', brandSoft: 'rgba(255,255,255,0.16)', brandText: '#000000', over: '#ffffff', overText: '#000000', red: '#ffffff', blue: '#ffffff', blueInk: '#ffffff',
  mine: '#ffffff', mineText: '#000000', solid: '#ffffff', solidText: '#000000', solidInk: '#ffffff', on: '#ffffff', theme: '', page: '#000000', art: '', artColor: '', onDot: '#000000', off: '#3a3c43', sheet: '#17181c', card: '#24262c', inSheet: '#2a2c32', band: '#111215',
};

export const light: Palette = {
  dark: false,
  bg: '#ffffff',
  surface: '#f5f6f8',
  raised: '#eff0f3',
  text: '#000000',
  muted: '#73767e',
  faint: '#a6a9b1',
  line: 'rgba(0,0,0,0.09)',
  glass: 'rgba(255,255,255,0.6)', veil: 'rgba(255,255,255,0.72)',
  glassEdge: 'rgba(255,255,255,0.9)',
  accent: '#000000',
  accentText: '#ffffff',
  danger: '#000000',
  brand: '#000000', brandInk: '#000000', brandOver: '#ffffff', brandSoft: 'rgba(0,0,0,0.08)', brandText: '#ffffff', over: '#ffffff', overText: '#000000', red: '#000000', blue: '#000000', blueInk: '#000000',
  mine: '#000000', mineText: '#ffffff', solid: '#000000', solidText: '#ffffff', solidInk: '#000000', on: '#000000', theme: '', page: '#ffffff', art: '', artColor: '', onDot: '#ffffff', off: '#d9dade', sheet: '#ffffff', card: '#ebedf0', inSheet: '#e7e8eb', band: '#f0f1f4',
};

// The phone's own letters (SF Pro, and SF Arabic), by weight. A browser may not have them, so it's given Inter and Plex.
export type Weight = 'regular' | 'medium' | 'semi' | 'bold';
export type Letters = { fontFamily: string; fontWeight?: '400' | '500' | '600' | '700' };
const letters = (n: '400' | '500' | '600' | '700'): Letters => (Platform.OS === 'web' ? { fontFamily: `Inter${n}, Plex${n}, system-ui, sans-serif` } : { fontFamily: 'System', fontWeight: n });
export const fonts: Record<Weight, Letters> = { regular: letters('400'), medium: letters('500'), semi: letters('600'), bold: letters('700') };

/** The letters of the older words written on waves and stories: they stay as they were written. */
export const wordsFont = (rtl: boolean) => (rtl ? 'Cairo_700Bold' : Platform.OS === 'web' ? 'SpaceGrotesk_700Bold, Cairo_700Bold, system-ui, sans-serif' : 'SpaceGrotesk_700Bold');

export const spring = { damping: 16, stiffness: 220, mass: 0.7 };
/** A button's: over once there's nothing left to see of it (an iPhone draws what's on it coarsely until then). */
export const pressSpring = { ...spring, energyThreshold: 1e-3 };
/** A like that's on, on every ground. */
export const LIKED = '#FF3347';
/** The dot of messages waiting in another account of yours. */
export const UNREAD_ELSEWHERE = '#FF3347';
/** Words waiting to be written, over a picture. */
export const OVER_FAINT = 'rgba(255,255,255,0.62)';
