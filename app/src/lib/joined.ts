// One player that stands for several: its time runs along the line their files stand on (clipFiles.ts).
import { fileAt } from './clipFiles';
import type { Media } from './waveDraft';

/** `each`: their players, in order. `turned`: told when another file comes on. */
export class JoinedPlayer {
  files: Media[] = []; each: any[] = []; on = 0;
  private still = 0; private pace = 1; private loud = 1; private quiet = false;
  /** Asked to play (a player just put on screen doesn't always say so itself). */ private run = false;
  private turned: (i: number) => void;
  constructor(turned: (i: number) => void) { this.turned = turned; }
  private get now() { return this.each[this.on] || null; }
  private get start() { return fileAt(this.files, this.still).start; }
  get currentTime() { const p = this.now; return p ? this.start + (Number(p.currentTime) || 0) : this.still; }
  set currentTime(src: number) {
    const { i, at } = fileAt(this.files, src); const was = this.now; const going = this.run; this.still = src;
    if (i !== this.on) { try { was?.pause(); } catch { /* gone */ } this.on = i; this.dress(); this.turned(i); }
    const p = this.now; if (!p) return; p.currentTime = at; if (i !== this.last) { this.last = i; if (going) p.play(); else p.pause(); }
  }
  private dress() { const p = this.now; if (!p) return; try { p.playbackRate = this.pace; p.volume = this.loud; p.muted = this.quiet; } catch { /* not ready */ } }
  private last = 0;
  get playing() { return this.run && Boolean(this.now?.playing); }
  /** The file that's on has ended (a little short of what it said, some do). */
  get over() { const p = this.now; const long = Number(p?.duration) || 0; return long > 0 && Number(p.currentTime) >= long - 0.05; }
  play() { this.run = true; this.now?.play(); }
  pause() { this.run = false; for (const p of this.each) { try { p?.pause(); } catch { /* gone */ } } }
  get playbackRate() { return this.now ? this.now.playbackRate : this.pace; }
  set playbackRate(n: number) { this.pace = n; if (this.now) this.now.playbackRate = n; }
  get volume() { return this.loud; }
  set volume(n: number) { this.loud = n; if (this.now) this.now.volume = n; }
  get muted() { return this.quiet; }
  set muted(on: boolean) { this.quiet = on; if (this.now) this.now.muted = on; }
}
