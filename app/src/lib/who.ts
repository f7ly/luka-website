// Which account is in use on this phone, for what's kept on it by itself (drafts, posts on their way, searches): each
// account sees its own. Told by AccountProvider.
let now = 0;
const watchers = new Set<() => void>();
export const whoNow = () => now;
export const onWho = (f: () => void) => { watchers.add(f); return () => { watchers.delete(f); }; };
/** `quiet`: while drawing; the ones watching are told after (tellWho). */
export const setWho = (id: number, quiet = false) => { const was = now; now = Number(id) || 0; if (!quiet && was !== now) tellWho(); };
export const tellWho = () => watchers.forEach((f) => f());
/** Kept before accounts had their own (no owner written), or this account's. */
export const isMine = (x: { owner?: number } | null | undefined) => !x?.owner || x.owner === now;
