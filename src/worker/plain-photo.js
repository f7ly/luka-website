// A photo with only its picture left: where it was taken, when, with what phone, its small copy inside and anything after
// its end are cut out. Nothing is drawn again, so it's as sharp as it was.

/** The same JPEG without what's written in it, or null when it isn't a whole one. */
export function plainPhoto(b) {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const parts = [b.subarray(0, 2)]; let i = 2; let drawn = false;
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) return null;
    const kind = b[i + 1];
    if (kind === 0xff) { i += 1; continue; }
    if (kind === 0xd9) { if (!drawn) return null; parts.push(b.subarray(i, i + 2)); return joined(parts); }
    if (i + 4 > b.length) return null;
    const end = i + 2 + (b[i + 2] << 8) + b[i + 3]; if (end < i + 4 || end > b.length) return null;
    // Kept: how to draw it (and Adobe's note on its colours). Not kept: every other note, and comments.
    if (!((kind >= 0xe1 && kind <= 0xef && kind !== 0xee) || kind === 0xfe)) parts.push(b.subarray(i, end));
    i = end;
    if (kind !== 0xda) continue;
    // The drawing itself, up to the next mark.
    const from = i; drawn = true;
    for (;;) { i = b.indexOf(0xff, i); if (i < 0 || i + 1 >= b.length) return null; const n = b[i + 1]; if (n === 0 || (n >= 0xd0 && n <= 0xd7)) { i += 2; continue; } if (n === 0xff) { i += 1; continue; } break; }
    parts.push(b.subarray(from, i));
  }
  return null;
}
function joined(parts) { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; }
