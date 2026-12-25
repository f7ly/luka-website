// The sums behind words on a wave: how large they're drawn in the editor, and how they come back from being written.
import type { Overlay } from './waveDraft';

/** The size words are drawn at in the editor: the same whatever the fingers do to them, large enough to stay sharp. */
export const drawnAt = (o: Pick<Overlay, 'base' | 'size' | 'style'>) => (o.style === 'emoji' ? 120 : Math.min(130, Math.max(40, (o.base || 26) * 2)));
/** How wide a line gets when it's drawn at `drawn`: always as many times as the letters are larger. */
export const roomAt = (room: number, o: Pick<Overlay, 'base'>, drawn: number) => (room * drawn) / (o.base || 26);
/** Words with the size their lines were set at (ones from before are given theirs). */
export const withBase = <O extends Pick<Overlay, 'base' | 'size' | 'style'>>(o: O): O => (o.base || o.style === 'emoji' ? o : { ...o, base: Math.max(10, Math.min(90, o.size)) });
/** To be written again: at the size they were written, straight. */
export const toWrite = <O extends Overlay>(o: O): O => ({ ...o, size: o.base || o.size });
/** Written: back to how large the fingers had made them. */
export const written = <O extends Overlay>(o: O, was: Overlay | null): O => ({ ...o, base: o.size, size: Math.max(12, Math.min(200, o.size * (was && was.base ? was.size / was.base : 1))) });
