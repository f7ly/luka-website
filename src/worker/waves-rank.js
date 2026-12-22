// How a For You page is put together once the candidates are here. Plain functions, tested on their own.

/** A normal random number from a plain one. */
const normal = (random) => Math.sqrt(-2 * Math.log(1 - random() * 0.999999)) * Math.cos(2 * Math.PI * random());

/** How good a wave is, given how little is known about it: with few views the guess is wide (so a new wave
 *  sometimes gets its chance near the top and is learned about quickly), with many it's what people did. */
export function qualityOf(w, random = Math.random) {
  const shown = Number(w.views) || 0;
  const good = Math.min(1, (Number(w.completes) || 0) * 0.3 / Math.max(1, shown) + ((Number(w.likes) || 0) * 0.8 + (Number(w.comments) || 0) * 0.8 + (Number(w.saves) || 0) * 1.2 + (Number(w.shares) || 0) * 1.4) / Math.max(1, shown));
  const yes = good * shown + 1.2; const no = Math.max(0, shown - good * shown) + 4;
  const mean = yes / (yes + no); const spread = Math.sqrt((yes * no) / ((yes + no) ** 2 * (yes + no + 1)));
  return Math.max(0, Math.min(1, mean + normal(random) * spread * 0.7));
}

/** One page: the best first, but each next one also has to be different from the ones just before it (another
 *  maker, another sound, other hashtags), and one place in eight goes to a new wave few have seen. */
export function putTogether(scored, size, keyOf, random = Math.random) {
  const left = [...scored].sort((a, b) => b[0] - a[0]).slice(0, 160);
  const out = [];
  const tried = left.filter(([, w]) => (Number(w.views) || 0) < 40).slice(0, 12);
  const slot = tried.length && size >= 5 ? 2 + Math.floor(random() * (size - 3)) : -1;
  const alike = (w, n) => {
    let less = 0;
    for (let i = 1; i <= Math.min(5, out.length); i++) {
      const o = out[out.length - i]; const near = 1 / i;
      if (keyOf(o) === keyOf(w)) less += 1.6 * near + (i === 1 ? 3 : 0);
      if (w.track_id && Number(o.track_id) === Number(w.track_id)) less += 0.9 * near + (i === 1 ? 2 : 0);
      const tags = new Set(o.tags || []); const same = (w.tags || []).filter((t) => tags.has(t)).length;
      if (same) less += Math.min(0.8, same * 0.35) * near;
    }
    const times = out.filter((o) => keyOf(o) === keyOf(w)).length; // no one takes over a page
    return less + Math.max(0, times - 1) * 1.2 + n * 0;
  };
  while (out.length < size && left.length) {
    let best = 0; let top = -Infinity;
    const from = out.length === slot ? left.map((x, i) => [x, i]).filter(([x]) => tried.includes(x)) : left.map((x, i) => [x, i]);
    for (const [[score, w], i] of from.length ? from : left.map((x, i) => [x, i])) { const v = score - alike(w, i); if (v > top) { top = v; best = i; } }
    out.push(left.splice(best, 1)[0][1]);
  }
  return out;
}

/** The taste kept for an account (see app_taste), squeezed to a small say for each of a wave's parts. */
export function tasteSay(rows) {
  const by = { person: new Map(), tag: new Map(), sound: new Map() };
  for (const r of rows || []) by[r.kind]?.set(String(r.key), Number(r.score) || 0);
  const soft = (v, cap) => Math.sign(v) * Math.min(cap, Math.log1p(Math.abs(v)) * 0.32);
  return (w, key) => soft(by.person.get(key) || 0, 1.1) + (w.track_id ? soft(by.sound.get(String(w.track_id)) || 0, 0.6) : 0)
    + Math.max(-0.7, Math.min(0.9, (w.tags || []).reduce((n, t) => n + soft(by.tag.get(String(t).toLowerCase()) || 0, 0.5), 0)));
}
