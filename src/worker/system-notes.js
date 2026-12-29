// System notifications: what LuKaWaves itself tells an account. Each is kept as a kind and its details
// (the phone says it in its own language) and also rings the phone, unless it's only for the record.
//
//  waveDown {why}      a wave broke the rules        storyDown {why}   a story broke the rules
//  waveBroken          its video can't be played     storyFailed       a story's video couldn't be made ready
//  waveFailed          its video couldn't be posted  commentDown {text} a comment broke the rules
//  wavePosted          a scheduled wave is out       coverDown {why}   a new cover is being looked at
//  waveDeleted, waveRestored   what you did yourself staffDown, staffBack   LuKa took it down, or put it back
//  waveHeld, storyHeld {why}   doubtful: a person looks at it    storyBack   and it was fine
//  postingRest {until}  three taken down in a week
//  soundMuted, soundBlocked {song, matchId}   what the song's owner asked for    soundYes, soundNo   what you said about it
//  soundLinked {song, artist}  your clip's sound is this song           soundFound {song}  your song is in a clip
//  reportGot, reportDone {removed}  a report of yours   signIn {where}, passwordNew   your account
//  songReady {song, out}, songFailed {song, note}   the sound file an artist sent
//  verifyYes, verifyNo {why, text}, verifyAgain, verifyTaken {text}   asking to be verified (verify.js)
//  welcome             a new account                 text {title, body}   anything else, as written
const SAID = {
  waveDown: 'Your wave was taken down: it breaks the community rules. Delete it.',
  waveBroken: 'Your wave’s video can’t be played. Delete it and post it again.',
  waveFailed: 'Your wave video couldn’t be posted. It’s still in your phone; try it again.',
  wavePosted: '✅ Your scheduled wave is posted.',
  waveDeleted: 'You deleted a wave. You can bring it back within 30 days.',
  waveRestored: 'Your wave is back on your profile.',
  storyDown: 'Your story was taken down: it doesn’t follow the community rules.',
  storyFailed: 'Your story video couldn’t be posted. Try it again.',
  commentDown: 'Your comment was taken down: it breaks the community rules.',
  coverDown: 'Your new cover may break the community rules. The wave is hidden while it’s looked at.',
  waveHeld: 'Your wave is being looked at. Only you can see it until then.',
  storyHeld: 'Your story is being looked at. Only you can see it until then.',
  storyBack: 'Your story was reviewed and is back up.',
  postingRest: 'Posting is paused for a day: several of your posts broke the community rules.',
  staffDown: 'Your wave was taken down after a review.',
  milestoneViews: '🎉 Your wave reached a new number of views.',
  milestoneFollowers: '🎉 You reached a new number of followers.',
  appealNo: 'We looked at your appeal. The wave stays down.',
  staffBack: 'Your wave was reviewed and is back up.',
  soundLinked: 'The sound in your clip was found.',
  soundFound: 'Your song was found in a wave.',
  soundMuted: 'The song in your clip belongs to someone, and its owner doesn’t allow it: the clip has no sound now.',
  soundBlocked: 'The song in your clip belongs to someone, and its owner doesn’t allow it: nobody else can see the clip.',
  soundYes: 'You were right about the sound in your clip. It’s back as it was.',
  soundNo: 'We looked at what you said about the sound in your clip. It stays as it is.',
  reportGot: 'We got your report.',
  reportDone: 'We looked at your report.',
  signIn: '🔐 New sign-in on another phone. Not you? Sign it out from Settings › Security.',
  signInTries: '🔐 Someone keeps trying to sign in to your account.',
  passwordNew: '🔐 Your password was changed.',
  emailNew: '🔐 Your account’s email was changed.',
  wayOn: '🔐 A new way to sign in was connected to your account.',
  wayOff: '🔐 A way to sign in was disconnected from your account.',
  twoStepOff: '🔐 2-step verification was turned off.',
  songReady: '🎵 Your song’s sound file is ready.',
  songFailed: 'Your song’s sound file couldn’t be used. Open it to see why.',
  verifyYes: 'Your account is verified.',
  verifyNo: 'We looked at your verification request. Open it to see why it wasn’t accepted.',
  verifyAgain: 'You can apply for verification again now.',
  verifyTaken: 'Your verified badge was removed.',
  welcome: 'Welcome to LuKaWaves.',
};
// Kept in the list without ringing the phone.
const QUIET = new Set(['waveDeleted', 'waveRestored', 'soundLinked', 'reportGot', 'welcome']);

export async function systemNote(db, to, kind, data = {}, { link = null, cover = null, quiet = QUIET.has(kind) } = {}) {
  const account = Number(to);
  if (!account || !(SAID[kind] || kind === 'text')) return null;
  const said = kind === 'text' ? String(data.body || '') : SAID[kind];
  const row = (await db.insert('app_system_notes', { account_id: account, kind, data, link, cover }).catch(() => null))?.[0];
  if (!quiet) await db.insert('app_alerts', { title: String(data.title || 'LuKaWaves').slice(0, 60), body: said.slice(0, 180), listener_id: account, link: '/system', note: { kind, data } }, { returning: false }).catch(() => {});
  return Number(row?.id) || null;
}

export async function handleSystemNotes({ path, method, url, db, me, reply, fail, mediaUrl }) {
  if (path === '/api/app/w/system' && method === 'GET') {
    const before = Number(url.searchParams.get('before')) || 0;
    const rows = (await db.select('app_system_notes', 'select=id,kind,data,link,cover,read_at,created_at&account_id=eq.' + me + (before ? '&id=lt.' + before : '') + '&order=id.desc&limit=40')) || [];
    return reply({ notes: rows.map((r) => ({ id: Number(r.id), kind: r.kind, data: r.data || {}, link: r.link || '', cover: r.cover ? mediaUrl(r.cover) : '', unread: !r.read_at, at: r.created_at })), more: rows.length === 40 });
  }
  if (path === '/api/app/w/system/read' && method === 'POST') {
    await db.update('app_system_notes', 'account_id=eq.' + me + '&read_at=is.null', { read_at: new Date().toISOString() }, { returning: false });
    return reply({ ok: true });
  }
  const one = path.match(/^\/api\/app\/w\/system\/(\d+)$/);
  if (one && method === 'DELETE') {
    await db.remove('app_system_notes', 'id=eq.' + Number(one[1]) + '&account_id=eq.' + me, { returning: false });
    return reply({ ok: true });
  }
  return path.startsWith('/api/app/w/system') ? fail('Not found.', 404) : null;
}

/** For the Inbox: how many are new, and the newest. */
export async function systemNow(db, me) {
  const [unread, last] = await Promise.all([
    db.count('app_system_notes', 'select=id&account_id=eq.' + me + '&read_at=is.null').catch(() => 0),
    db.select('app_system_notes', 'select=id,kind,data,created_at&account_id=eq.' + me + '&order=id.desc&limit=1').catch(() => []),
  ]);
  const n = (last || [])[0];
  return { unread: Number(unread) || 0, last: n ? { kind: n.kind, data: n.data || {}, at: n.created_at } : null };
}

/** Half a year is enough; older ones go (nightly). */
export const clearOldNotes = (db) => db.remove('app_system_notes', 'created_at=lt.' + encodeURIComponent(new Date(Date.now() - 180 * 864e5).toISOString()), { returning: false }).catch(() => {});
