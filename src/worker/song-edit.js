// What can be written about a song (the artist's own editing page, and the app's own account): checked and cut the same way.
export function songWords(data, text) {
  const patch = {};
  if (data.title !== undefined) { const v = text(data.title, 200); if (!v) return { wrong: 'Write the title.' }; patch.title = v; }
  for (const [k, max] of [['description', 4000], ['genre', 40], ['caption', 300], ['record_label', 120]]) if (data[k] !== undefined) patch[k] = text(data[k], max);
  for (const k of ['explicit', 'allow_comments', 'allow_downloads']) if (data[k] !== undefined) patch[k] = data[k] ? 1 : 0;
  if (data.released_at !== undefined) patch.released_at = data.released_at ? String(data.released_at).slice(0, 10) : null;
  return { patch };
}
