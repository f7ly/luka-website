// What happened on your waves, put in order: which part each belongs under, and likes of one day by the same people made one line.
export type Kind = 'like' | 'comment' | 'reply' | 'mention' | 'follow' | 'commentLike' | 'repost' | 'save' | 'likeRepost';
export type Item = { kind: Kind; /** You follow them. */ known?: boolean; commentId?: number; /** Said under a repost, not in the comments. */ repost?: boolean; at: string; person: { id: number; artistId?: number; name: string; avatar: string; verified: boolean; owner?: boolean }; waveId?: number; cover?: string; text?: string; following?: boolean };
export type Row = Item & { others: Item['person'][]; /** Every wave it is about, the newest first. */ waves: number[] };
export type Section = 'follow' | 'like' | 'comment';
export const SECTIONS: Record<Section, Kind[]> = { follow: ['follow'], like: ['like', 'save', 'repost', 'likeRepost', 'commentLike'], comment: ['comment', 'reply', 'mention'] };

const JOINED: Kind[] = ['like', 'save', 'repost', 'likeRepost'];
const dayOf = (at: string) => { const d = new Date(at); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); };

/** Newest first in, newest first out. Likes (saves, reposts) of one day join when they're on the same wave or by the same people. */
export function grouped(list: Item[]): Row[] {
  const out: Row[] = [];
  for (const x of list) {
    if (!JOINED.includes(x.kind) || !x.waveId) { out.push({ ...x, others: [], waves: x.waveId ? [x.waveId] : [] }); continue; }
    const day = dayOf(x.at);
    const near = out.filter((r) => r.kind === x.kind && dayOf(r.at) === day && (r.waves.includes(x.waveId!) || r.person.id === x.person.id || r.others.some((p) => p.id === x.person.id)));
    const [to, ...rest] = near;
    if (!to) { out.push({ ...x, others: [], waves: [x.waveId] }); continue; }
    // One that ties two lines together makes them one.
    for (const r of rest) { for (const p of [r.person, ...r.others]) add(to, p); for (const w of r.waves) if (!to.waves.includes(w)) to.waves.push(w); out.splice(out.indexOf(r), 1); }
    add(to, x.person); if (!to.waves.includes(x.waveId)) to.waves.push(x.waveId);
  }
  return out;
}
const add = (row: Row, p: Item['person']) => { if (row.person.id !== p.id && !row.others.some((o) => o.id === p.id)) row.others.push(p); };

/** The lines of one part. A comment that also names you is one line, not two. */
export function under(section: Section, items: Item[]): Row[] {
  const said = new Set(items.filter((x) => x.kind === 'comment' || x.kind === 'reply').map((x) => x.commentId).filter(Boolean));
  const once = new Set<number>();
  return grouped(items.filter((x) => SECTIONS[section].includes(x.kind) && !(x.kind === 'mention' && said.has(x.commentId))
    && !(x.kind !== 'commentLike' && x.commentId && !x.repost && section === 'comment' && (once.has(x.commentId) || !once.add(x.commentId)))));
}
/** The first two of a part, or three when the third is new as well. */
export const latest = (rows: Row[], seenAt?: string | null) => rows.slice(0, rows[2] && seenAt && rows[2].at > seenAt ? 3 : 2);

export type Sort = 'all' | Section | 'mention';
/** Everything by time, or one kind of it. */
export function byTime(sort: Sort, items: Item[]): Row[] {
  if (sort === 'mention') return under('comment', items.filter((x) => x.kind === 'mention'));
  if (sort !== 'all') return under(sort, items);
  return (['follow', 'like', 'comment'] as const).flatMap((s) => under(s, items)).sort((a, b) => (a.at < b.at ? 1 : -1));
}
