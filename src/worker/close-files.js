// A wave that fewer people may see from now on gets new addresses for its files: whoever kept a link to one has nothing.
// The old files stay a few minutes more, so phones showing the wave have time to get the new ones.
import { dropPictures } from './old-pictures.js';
import { createSupabaseStorage } from './supabase-db.js';

const FILES = 20; // The most files moved in one run (one wave with more goes alone).
const STAY = 10 * 60e3;
const COLS = 'id,video_path,poster_path,media,own_sound_path,old_files';

/** The same kind of name in the same folder, with a new unguessable part. */
export const newName = (path, i, key) => { const m = String(path).match(/^(waves\/\d+\/)[A-Za-z0-9]+?((?:-(?:cover|sound|1080))?\.[a-z0-9]+)$/); return m ? m[1] + key + i.toString(36) + m[2] : null; };
const freshKey = () => Date.now().toString(36) + [...crypto.getRandomValues(new Uint8Array(12))].map((b) => (b % 36).toString(36)).join('');

export async function closeFiles(db, env, storage = createSupabaseStorage) {
  const files = storage(env);
  const gone = (await db.select('app_waves', 'select=id,old_files&old_files=not.is.null&files_moved_at=lt.' + encodeURIComponent(new Date(Date.now() - STAY).toISOString()) + '&limit=5')) || [];
  // Not sure whether something still shows them: the next run asks again.
  for (const w of gone) if ((await dropPictures(db, env, w.old_files || [], storage)) >= 0) await db.update('app_waves', 'id=eq.' + Number(w.id), { old_files: null }, { returning: false });

  const day = encodeURIComponent(new Date(Date.now() - 864e5).toISOString());
  // (One whose video is still being made ready waits for that.)
  const rows = (await db.select('app_waves', 'select=' + COLS + '&hide_files=eq.true&big_parts=is.null&status=in.(live,hidden,removed,blocked)&or=(kind.eq.photo,fronted.eq.true,created_at.lt.' + day + ')&order=id.asc&limit=5')) || [];
  let left = FILES; let moved = 0;
  for (const w of rows) {
    const all = [...new Set([w.video_path, w.poster_path, w.own_sound_path, ...(w.media || [])].filter(Boolean))];
    if (moved && all.length > left) break;
    const key = freshKey(); const to = new Map(all.map((p, i) => [p, newName(p, i, key)]).filter(([, n]) => n));
    const made = [];
    try {
      for (const [a, b] of to) { await files.copy(a, b); made.push(b); }
      const at = (p) => (p ? to.get(p) || p : p);
      const done = await db.update('app_waves', 'id=eq.' + Number(w.id) + '&video_path=eq.' + encodeURIComponent(w.video_path), { video_path: at(w.video_path), poster_path: at(w.poster_path), own_sound_path: at(w.own_sound_path), media: (w.media || []).map(at), hide_files: false, old_files: [...new Set([...(w.old_files || []), ...to.keys()])], files_moved_at: new Date().toISOString() });
      if (!done?.length) throw new Error('changed meanwhile');
    } catch { if (made.length) await files.removeMany(made).catch(() => {}); left -= all.length; continue; }
    // The notices about it show its new cover.
    if (to.get(w.poster_path)) await db.update('app_system_notes', 'cover=eq.' + encodeURIComponent(w.poster_path), { cover: to.get(w.poster_path) }, { returning: false }).catch(() => {});
    left -= all.length; moved += 1;
  }
  return moved;
}
