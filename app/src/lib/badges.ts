// Badges for listening, worked out on the phone from your own listening. Plain functions, tested on their own.
import type { Listen } from './taste';

export type Badge = { key: string; icon: string; color: string; /** Steps to reach, and how far you are. */ steps: number[]; value: number };
const dayOf = (at: number) => { const d = new Date(at); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };

/** The longest run of days in a row. */
export function longestRun(list: Listen[]) {
  const days = [...new Set(list.filter((l) => l.seconds >= 20).map((l) => { const d = new Date(l.at); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); }))].sort((a, b) => a - b);
  let best = 0; let run = 0;
  days.forEach((d, i) => { run = i && d === days[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); });
  return best;
}

export function badgesOf(list: Listen[]): Badge[] {
  const heard = list.filter((l) => l.seconds >= 20);
  const minutes = Math.floor(list.reduce((n, l) => n + l.seconds, 0) / 60);
  const perDay = new Map<number, number>(); const nights = new Set<number>(); const mornings = new Set<number>(); const bySong = new Map<number, number>(); const byArtist = new Map<number, number>();
  for (const l of heard) {
    const d = dayOf(l.at); const h = new Date(l.at).getHours();
    perDay.set(d, (perDay.get(d) || 0) + l.seconds);
    if (h < 4) nights.add(d); if (h >= 5 && h < 8) mornings.add(d);
    bySong.set(l.track, (bySong.get(l.track) || 0) + 1); if (l.artist) byArtist.set(l.artist, (byArtist.get(l.artist) || 0) + 1);
  }
  const most = (m: Map<number, number>) => Math.max(0, ...m.values());
  return [
    { key: 'minutes', icon: 'headset', color: '#fe2c55', steps: [60, 600, 3000, 10000], value: minutes },
    { key: 'streak', icon: 'flame', color: '#ff8a00', steps: [3, 7, 30, 100], value: longestRun(list) },
    { key: 'explorer', icon: 'compass', color: '#20b8f0', steps: [10, 50, 150, 400], value: bySong.size },
    { key: 'artists', icon: 'people', color: '#a855f7', steps: [3, 10, 25, 60], value: byArtist.size },
    { key: 'repeat', icon: 'repeat', color: '#2fbf71', steps: [10, 25, 50, 100], value: most(bySong) },
    { key: 'fan', icon: 'star', color: '#f5b301', steps: [20, 75, 200, 500], value: most(byArtist) },
    { key: 'marathon', icon: 'timer', color: '#ef4444', steps: [60, 120, 240, 480], value: Math.floor(most(perDay) / 60) },
    { key: 'night', icon: 'moon', color: '#6366f1', steps: [1, 5, 20, 60], value: nights.size },
    { key: 'morning', icon: 'sunny', color: '#facc15', steps: [1, 5, 20, 60], value: mornings.size },
  ];
}
export const levelOf = (b: Badge) => b.steps.filter((s) => b.value >= s).length;
