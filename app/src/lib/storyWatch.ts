// A story never stays stuck: this watches one as it plays and says what to do when it doesn't. The time it's held, or
// the app is away, doesn't count.
export type Seen = { now: number; status: string; time: number; /** Known length, 0 when not. */ length?: number; /** Playing, as the player says. */ playing?: boolean; held: boolean };
export type Say = 'ok' | 'wait' | 'play' | 'again' | 'next';
/** From the phone's copy it must start at once; from the network it's given longer, as long as it's really loading. */
export const FAST = 4000, SLOW = 12000;
export function storyWatch(from: 'phone' | 'link' | 'retry') {
  let last = 0, still = 0, idle = 0, time = -1, moved = false, nudged = 0;
  return (s: Seen): Say => {
    const gone = last ? Math.min(1000, Math.max(0, s.now - last)) : 0; last = s.now;
    if (s.status === 'error') return from === 'retry' ? 'next' : 'again';
    if (s.held) { time = s.time; return 'wait'; }
    if (time >= 0 && Math.abs(s.time - time) > 0.02) { time = s.time; still = 0; nudged = 0; moved = true; return 'ok'; }
    if (time < 0) time = s.time;
    still += gone; idle = s.status === 'loading' ? 0 : idle + gone;
    // Over, and nobody said so.
    if (moved && s.length && s.time >= s.length - 0.4 && still >= 1000) return 'next';
    if (from === 'phone' && still >= FAST) return 'again';
    if (idle >= FAST) return from === 'link' ? 'again' : 'next';
    if (still >= SLOW) return 'next';
    if (!s.playing && still - nudged >= 800) { nudged = still; return 'play'; }
    return 'wait';
  };
}
