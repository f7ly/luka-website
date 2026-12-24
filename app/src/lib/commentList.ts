// The comments on the sheet, kept right while others write, like and delete, and while older ones are read a page at a time.
export type Row = { id: number; replies?: Row[] };

/** What's on the sheet with what the server just gave. `more`: it gave only the newest, down to that number, so the
 *  older ones you've already read stay as they are. What you're reading keeps its place; new ones come first. */
export function freshen<C extends Row>(on: C[], got: C[], more = 0): C[] {
  const by = new Map(got.map((c) => [c.id, c])); const had = new Set(on.map((c) => c.id));
  return [...got.filter((c) => !had.has(c.id)), ...on.flatMap((c) => { const now = by.get(c.id); return now ? [now] : more && c.id < more ? [c] : []; })];
}
/** An older page, after what's there. */
export const older = <C extends Row>(on: C[], got: C[]): C[] => { const had = new Set(on.map((c) => c.id)); return [...on, ...got.filter((c) => !had.has(c.id))]; };
/** What was taken away and couldn't be: back where it was. */
export function putBack<C extends Row>(on: C[], was: C[], gone: (c: C) => boolean): C[] {
  const next = [...on];
  was.forEach((c, i) => {
    if (gone(c)) { if (!next.some((x) => x.id === c.id)) next.splice(Math.min(i, next.length), 0, c); return; }
    const lost = ((c.replies || []) as C[]).filter(gone); if (!lost.length) return;
    const at = next.findIndex((x) => x.id === c.id); if (at < 0) return;
    const has = new Set((next[at].replies || []).map((r) => r.id));
    const order = new Map((c.replies || []).map((r, n) => [r.id, n]));
    next[at] = { ...next[at], replies: [...(next[at].replies || []), ...lost.filter((r) => !has.has(r.id))].sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9)) };
  });
  return next;
}
/** Already gone on the server: what you asked for is so. */
export const already = (e: any) => [404, 410].includes(Number(e?.status));
