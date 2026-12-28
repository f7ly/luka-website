// A voice note made clear before it goes: the noise and the music round the voice are taken away and it's brought to an even level,
// on the phone itself, in a small page nobody sees (public/assets/voice). If that can't be done, what was recorded goes as it is.
import { Platform } from 'react-native';

// The first time ever, what does the work comes down (12 MB, kept after that).
const FIRST = 40000; const REST = 4 * 60000;

type Job = { ok: (file: string) => void; no: (why: Error) => void };
let wanted = false; let up = false; let told: ((on: boolean) => void) | null = null; let give: ((id: number, file: string) => void) | null = null;
let n = 0; let idle: ReturnType<typeof setTimeout> | null = null;
const jobs = new Map<number, Job>(); const line: [number, string][] = []; const done = new Map<string, Promise<string>>();
const flush = () => { while (up && give && line.length) { const [id, file] = line.shift()!; give(id, file); } };
const rest = () => { if (idle) clearTimeout(idle); idle = setTimeout(() => { if (jobs.size) { rest(); return; } wanted = false; up = false; told?.(false); }, REST); };
/** Gets it ready while the voice is still being recorded. */
export function warmVoice() { wanted = true; told?.(true); rest(); }
const lost = (why: string) => { up = false; for (const j of jobs.values()) j.no(new Error(why)); jobs.clear(); line.length = 0; };
function hears(m: any) {
  if (m?.ready !== undefined) { up = m.ready; if (up) flush(); else { lost(m.problem || 'not ready'); wanted = false; told?.(false); } return; }
  const j = jobs.get(m?.id); if (!j) return; jobs.delete(m.id); if (m.file) j.ok(m.file); else j.no(new Error(m.problem || 'no file'));
}
const read = async (uri: string) => {
  if (Platform.OS !== 'web') return require('expo-file-system/legacy').readAsStringAsync(uri, { encoding: 'base64' }) as Promise<string>;
  const b = await (await fetch(uri)).blob(); return new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(b); });
};
const write = async (file: string) => {
  if (Platform.OS === 'web') return URL.createObjectURL(await (await fetch('data:audio/mp4;base64,' + file)).blob());
  const FS = require('expo-file-system/legacy'); const to = `${FS.cacheDirectory}voice-${Date.now()}-${n}.m4a`; await FS.writeAsStringAsync(to, file, { encoding: 'base64' }); return to as string;
};
async function make(uri: string, seconds: number) {
  warmVoice(); let late: ReturnType<typeof setTimeout> | undefined; const id = ++n;
  try {
    const raw = await read(uri);
    const file = await new Promise<string>((ok, no) => { jobs.set(id, { ok, no }); line.push([id, raw]); flush(); late = setTimeout(() => no(new Error('late')), (up ? 8000 : FIRST) + seconds * 600); });
    return await write(file);
  } catch { return uri; } finally { if (late) clearTimeout(late); jobs.delete(id); const at = line.findIndex((x) => x[0] === id); if (at >= 0) line.splice(at, 1); rest(); }
}
/** The same words, clear: where the new recording is (or the one it was given). Asked again, it's the same answer. */
export function clearVoice(uri: string, seconds: number) {
  if (!done.has(uri)) { if (done.size > 20) done.clear(); done.set(uri, make(uri, seconds)); }
  return done.get(uri)!;
}
/** The page itself comes and goes (see components/VoiceRoom). */
export const room = {
  wanted: () => wanted,
  watch(f: (on: boolean) => void) { told = f; f(wanted); return () => { if (told === f) told = null; }; },
  open(f: (id: number, file: string) => void) { give = f; return () => { give = null; up = false; }; },
  hears,
  gone() { lost('gone'); wanted = false; told?.(false); },
};
