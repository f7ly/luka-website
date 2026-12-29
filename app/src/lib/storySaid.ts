// What's said under a story: which one stands on it, their order, and @ while writing.
export type Said = {
  id: number; body: string; at: string; mine: boolean; /** The story's maker said it. */ author: boolean; parentId: number | null; edited?: boolean; /** Yours, just said: it can still be changed. */ change?: boolean; hidden?: boolean;
  /** The number it had while it was on its way, so it stays the same row. */ k?: number; person: { id: number; artistId?: number; name: string; username: string; avatar: string; verified: boolean };
};
/** On the story itself: the last one said, else the words it went up with, as its maker's. */
export function lastSaid(story: { caption?: string; comment?: { body: string; name: string; avatar: string } }, owner: { name: string; avatar: string }) {
  return story.comment ? { body: story.comment.body, name: story.comment.name, avatar: story.comment.avatar } : story.caption ? { body: story.caption, name: owner.name, avatar: owner.avatar } : null;
}
/** Each with its answers under it (oldest first): the newest first, or (`talk`) the ones answered most first. One just sent is always on top. */
export function byTalk<C extends { id: number; parentId: number | null }>(list: C[], talk: boolean) {
  const under = new Map<number, C[]>(); for (const c of list) if (c.parentId) under.set(c.parentId, [c, ...(under.get(c.parentId) || [])]);
  const rows = list.filter((c) => !c.parentId).map((c) => ({ c, under: under.get(c.id) || [] }));
  return talk ? rows.map((r, i) => ({ r, i })).sort((a, b) => Number(b.r.c.id < 0) - Number(a.r.c.id < 0) || b.r.under.length - a.r.under.length || a.i - b.i).map((x) => x.r) : rows;
}
/** What's typed after an @ being written ('' right after it), or undefined. */
export const mentionAt = (words: string) => (words.match(/(^|\s)@([^\s@]*)$/) || [])[2];
export const putMention = (words: string, username: string) => words.replace(/@([^\s@]*)$/, '@' + username + ' ');
/** Their name still starts it, so it's still an answer to them. */
export const stillAnswering = (words: string, username: string) => words.trimStart().startsWith('@' + username);
