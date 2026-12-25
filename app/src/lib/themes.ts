// The app's themes. Each one is a few colours; the rest (muted words, lines, glass, the red and the greens) is worked out
// from them so that every word stays readable on every ground the app draws. The phone's own dark and light stay as they are.
import { dark, light, type Palette } from './theme';

type Seed = { /** Its name is `theme_<id>` in i18n.ts. */ id: string; dark: boolean; bg: string; surface: string; raised: string; text: string; /** Buttons: dark enough for white words. */ brand: string; /** Seasons: the colour its drawing is in (assets/themes/<id>.webp). */ art?: string };

export const COLOURS: Seed[] = [
  { id: 'peach', dark: false, bg: '#fff1e8', surface: '#fffaf6', raised: '#ffdfcc', text: '#3b1a0c', brand: '#c8481a' },
  { id: 'mint', dark: false, bg: '#e6f7ee', surface: '#f7fdfa', raised: '#c9ecd9', text: '#0b2c1f', brand: '#0b7a52' },
  { id: 'khuzama', dark: false, bg: '#f2ecff', surface: '#fbf9ff', raised: '#e0d3ff', text: '#23134a', brand: '#7040d8' },
  { id: 'fairuz', dark: false, bg: '#e2f5f8', surface: '#f6fcfd', raised: '#c2e8ee', text: '#06303a', brand: '#0a7488' },
  { id: 'saffron', dark: false, bg: '#fff6da', surface: '#fffcf1', raised: '#fbe6a6', text: '#36270a', brand: '#946000' },
  { id: 'sharbat', dark: false, bg: '#ffeaf2', surface: '#fff8fb', raised: '#ffd0e2', text: '#42102a', brand: '#cf2a73' },
  { id: 'layl', dark: true, bg: '#0a1226', surface: '#111c38', raised: '#1c2b50', text: '#eef3ff', brand: '#3568e0' },
  { id: 'annabi', dark: true, bg: '#21070f', surface: '#310d19', raised: '#471626', text: '#ffeef2', brand: '#c42a50' },
  { id: 'zumurrud', dark: true, bg: '#04190f', surface: '#0a2819', raised: '#123c28', text: '#eafff4', brand: '#0f8053' },
  { id: 'aubergine', dark: true, bg: '#170a25', surface: '#231137', raised: '#351c50', text: '#f7efff', brand: '#8d42d6' },
  { id: 'gahwa', dark: true, bg: '#1a110a', surface: '#281b11', raised: '#3b2a1c', text: '#fff4e8', brand: '#a5601f' },
  { id: 'jamr', dark: true, bg: '#191512', surface: '#25201c', raised: '#38302a', text: '#fff3ec', brand: '#c94a12' },
];
export const SEASONS: Seed[] = [
  { id: 'ramadan', dark: true, bg: '#140f2e', surface: '#1f1843', raised: '#2e2560', text: '#f6f0ff', brand: '#7a4fd0', art: '#f0c878' },
  { id: 'eid', dark: false, bg: '#fff3f6', surface: '#fffafb', raised: '#ffdbe5', text: '#41101f', brand: '#c2336a', art: '#c2336a' },
  { id: 'national', dark: true, bg: '#04241a', surface: '#0a3326', raised: '#124736', text: '#ecfff6', brand: '#0c8455', art: '#8fe0b4' },
  { id: 'founding', dark: false, bg: '#f8eddc', surface: '#fdf8ef', raised: '#eed9bb', text: '#3a1f0c', brand: '#8a4b22', art: '#8a4b22' },
  { id: 'winter', dark: true, bg: '#0c1f30', surface: '#142c43', raised: '#1f3f5c', text: '#eff8ff', brand: '#2a76b8', art: '#d6ecfa' },
  { id: 'rain', dark: true, bg: '#101a24', surface: '#192733', raised: '#263846', text: '#eef5fa', brand: '#3f7396', art: '#9cc4e4' },
  { id: 'desert', dark: false, bg: '#fdf0dd', surface: '#fffaf2', raised: '#f8dcb6', text: '#40230a', brand: '#ad5512', art: '#c06a22' },
  { id: 'sea', dark: false, bg: '#e4f4fb', surface: '#f7fcff', raised: '#c4e4f2', text: '#062c40', brand: '#0f6f9e', art: '#0f6f9e' },
  { id: 'moon', dark: true, bg: '#0d1022', surface: '#171b33', raised: '#262b4a', text: '#f2f3ff', brand: '#5c66c4', art: '#cfd4f2' },
  { id: 'stars', dark: true, bg: '#080b1c', surface: '#12152d', raised: '#201f47', text: '#f3f1ff', brand: '#6f56dc', art: '#b9b6ff' },
  { id: 'palms', dark: false, bg: '#eef6e4', surface: '#fafdf5', raised: '#d6e9c2', text: '#1a300f', brand: '#3f7a2c', art: '#3f7a2c' },
  { id: 'roses', dark: false, bg: '#fff0f1', surface: '#fffafa', raised: '#ffd8dc', text: '#430f18', brand: '#c23a50', art: '#c23a50' },
];
export const THEMES: Seed[] = [...COLOURS, ...SEASONS];
/** How strongly the drawing is laid over the ground. The words are worked out on both. */
export const ART = 0.22;
export const SYSTEM = ['system', 'light', 'dark'] as const;
export const isTheme = (id: unknown): id is string => typeof id === 'string' && ((SYSTEM as readonly string[]).includes(id) || THEMES.some((x) => x.id === id));

// ---------- Colours ----------
type Rgb = [number, number, number];
export const rgb = (hex: string): Rgb => { const h = hex.slice(1); const f = h.length === 3 ? h.replace(/./g, '$&$&') : h; return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)) as Rgb; };
const hex = (c: Rgb) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const mix = (a: string, b: string, part: number) => { const x = rgb(a); const y = rgb(b); return hex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * part) as Rgb); };
export const clear = (c: string, a: number) => `rgba(${rgb(c).join(',')},${a})`;
const glow = (c: string) => { const [r, g, b] = rgb(c).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** How far apart two colours are to the eye: 1 the same, 21 black on white. Words need 4.5. */
export const contrast = (a: string, b: string) => { const x = glow(a); const y = glow(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** The nearest shade of a colour that reads on all of these grounds. */
export function readable(c: string, grounds: string[], least = 4.6) {
  const toward = grounds.reduce((n, g) => n + glow(g), 0) / grounds.length > 0.18 ? '#000000' : '#ffffff';
  for (let part = 0; part < 1; part += 0.04) { const x = mix(c, toward, part); if (grounds.every((g) => contrast(x, g) >= least)) return x; }
  return toward;
}
/** A button colour white words read on. */
export const button = (c: string) => readable(c, ['#ffffff']);

// ---------- Palettes ----------
const made = new Map<string, Palette>();
export function paletteOf(id: string): Palette | null {
  const had = made.get(id); if (had) return had;
  const s = THEMES.find((x) => x.id === id); if (!s) return null;
  const grounds = [s.bg, s.surface, s.raised, ...(s.art ? [mix(s.bg, s.art, ART)] : [])]; const brand = button(s.brand); const base = s.dark ? dark : light;
  const p: Palette = {
    dark: s.dark, theme: s.id, bg: s.bg, surface: s.surface, raised: s.raised, text: s.text,
    muted: readable(mix(s.text, s.bg, 0.34), grounds), faint: readable(mix(s.text, s.bg, 0.5), grounds, 4.5),
    line: clear(s.text, 0.12), glass: clear(s.dark ? s.raised : s.surface, 0.62), glassEdge: s.dark ? clear(s.text, 0.16) : 'rgba(255,255,255,0.9)',
    accent: brand, accentText: '#ffffff', danger: readable(base.danger, grounds),
    brand, brandInk: readable(brand, grounds), brandOver: readable(brand, ['#000000', '#1c1c1e']), brandSoft: clear(brand, 0.16),
    red: readable('#fe2c55', grounds), blue: brand, blueInk: readable(brand, grounds), mine: brand, mineText: '#ffffff', solid: brand, solidText: '#ffffff', on: brand,
    page: s.art ? 'transparent' : s.bg, art: s.art ? s.id : '', artColor: s.art || '',
  };
  made.set(id, p); return p;
}

/** The player keeps the app's own black or white; only its buttons wear the theme. */
const stills = new Map<Palette, Palette>();
export function still(c: Palette): Palette {
  if (!c.theme) return c;
  let p = stills.get(c);
  if (!p) {
    const base = c.dark ? dark : light; const grounds = [base.bg, base.surface, base.raised];
    stills.set(c, p = { ...base, theme: '', accent: c.accent, accentText: c.accentText, brand: c.brand, brandInk: readable(c.brand, grounds), brandOver: c.brandOver, brandSoft: c.brandSoft, blue: c.blue, blueInk: readable(c.brand, grounds), mine: c.mine, mineText: c.mineText, solid: c.solid, solidText: c.solidText, on: c.on });
  }
  return p;
}

/** A colour with a meaning of its own (green for good, amber for a warning) as words or an icon on the page: as it is, or the shade of it that reads on the theme. */
const inks = new Map<string, string>();
export function ink(c: Palette, colour: string) {
  if (!c.theme) return colour;
  const key = c.theme + c.bg + colour; let v = inks.get(key);
  if (!v) inks.set(key, v = readable(colour, [c.bg, c.surface, c.raised, ...(c.art ? [mix(c.bg, c.artColor, ART)] : [])]));
  return v;
}
/** A ground with two greys of its own in dark and light: in a theme, one of the theme's. */
export const ground = (c: Palette, inDark: string, inLight: string, ofTheme: 'bg' | 'surface' | 'raised' = 'raised') => (c.theme ? c[ofTheme] : c.dark ? inDark : inLight);
