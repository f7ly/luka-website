// The catalog for a phone that already has an older copy: only what changed since that copy, instead of all of it.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Both are whole catalogs (parsed). Null when nearly everything changed (then the whole one is as good). */
export function catalogChanges(old, now) {
  if (!Array.isArray(old?.tracks) || !Array.isArray(now?.tracks)) return null;
  const was = new Map(old.tracks.map((t) => [Number(t.id), t])); const is = new Set(now.tracks.map((t) => Number(t.id)));
  const set = now.tracks.filter((t) => !was.has(Number(t.id)) || !same(was.get(Number(t.id)), t)); const gone = [...was.keys()].filter((id) => !is.has(id));
  if (set.length > now.tracks.length / 2) return null;
  return { delta: true, from: old.mark, mark: now.mark, artists: now.artists, app_config: now.app_config, set, gone };
}
