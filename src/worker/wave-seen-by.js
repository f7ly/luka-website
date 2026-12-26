// Of these people, the ones who may open a wave (as in Waves itself: its own setting, and its maker's when private).
// Blocks are the caller's to leave out.
import { followersAmong } from './ties.js';

export async function whoSees(db, wave, ids) {
  const owner = Number(wave.account_id); const list = [...new Set((ids || []).map(Number))].filter((x) => x && x !== owner);
  const seen = wave.visibility || 'everyone';
  if (!list.length || seen === 'me') return new Set();
  if (seen === 'friends') return new Set(((await db.select('app_close_friends', 'select=friend_id&owner_id=eq.' + owner + '&friend_id=in.(' + list.join(',') + ')')) || []).map((r) => Number(r.friend_id)));
  const shut = seen === 'followers' || Boolean(((await db.select('app_wave_settings', 'select=private&account_id=eq.' + owner + '&limit=1')) || [])[0]?.private);
  return shut ? followersAmong(db, owner, list) : new Set(list);
}
