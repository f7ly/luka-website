// ISOLATED TEST MODULE — Instagram story providers. Not wired into the live /ig tool.
// A provider authenticates to Instagram on its OWN side (we don't); we only call its documented API
// and pass the returned Instagram-CDN media through the existing /api/dl/file (same host allowlist,
// nothing stored). The test route is gated by a secret so it can't burn the owner's quota, and the
// API token is sent only in an Authorization header — never in a URL, log, or response.
import { sign } from './tiktok-dl.js';

// TEMP internal gate for the isolated test only (not a user secret) — removed after testing.
const TEMP_GATE = 'luka-storytest-7q2x9';

const out = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

// Highest-resolution entry without mutating the source array.
const top = (arr) => (Array.isArray(arr) ? arr.slice().sort((a, b) => ((b.width || 0) * (b.height || 0)) - ((a.width || 0) * (a.height || 0)))[0] : null);

// Normalizes one story item across the two shapes these actors return:
// native arrays (video_versions / image_versions2.candidates) or flat fields (video_url / media_url).
function normalize(s) {
  if (!s || typeof s !== 'object') return null;
  const v = top(s.video_versions) || (s.video_url ? { url: s.video_url, width: s.original_width, height: s.original_height } : null);
  const imgCands = s.image_versions2 && s.image_versions2.candidates;
  const img = top(imgCands) || ((s.image_url || (s.media_url && s.media_type !== 2)) ? { url: s.image_url || s.media_url, width: s.original_width, height: s.original_height } : null);
  const isVideo = !!v || s.media_type === 2;
  const chosen = isVideo ? v : img;
  const mediaUrl = (chosen && chosen.url) || (isVideo ? s.video_url : s.media_url) || null;
  if (!mediaUrl) return null;
  return {
    id: String(s.id || s.pk || s.taken_at || mediaUrl.slice(-16)),
    type: isVideo ? 'video' : 'image',
    mediaUrl,
    thumbUrl: s.thumbnail_url || (img && img.url) || (isVideo ? null : mediaUrl),
    width: chosen && chosen.width || s.original_width || null,
    height: chosen && chosen.height || s.original_height || null,
    duration: isVideo ? (s.video_duration || null) : null,
    takenAt: s.taken_at || s.taken_at_ts || null
  };
}

// Apify provider — documented actor, the owner is the customer. Disabled unless APIFY_TOKEN is set.
export const apifyStoryProvider = {
  name: 'apify',
  available: (env) => !!env.APIFY_TOKEN,
  async getStories(username, env) {
    const actor = env.APIFY_STORY_ACTOR || 'data-slayer~instagram-stories-scraper';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 60000);
    let rows;
    try {
      const r = await fetch(
        'https://api.apify.com/v2/acts/' + encodeURIComponent(actor) + '/run-sync-get-dataset-items?maxItems=50',
        { method: 'POST',
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.APIFY_TOKEN },
          body: JSON.stringify({ usernames: [username] }),
          signal: ctrl.signal });
      if (!r.ok) throw new Error('actor-http-' + r.status);
      rows = await r.json();
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('actor-timeout');
      throw e;
    } finally { clearTimeout(timer); }
    if (!Array.isArray(rows)) throw new Error('actor-bad-response');
    return rows.map(normalize).filter(Boolean);
  }
};

const STORY_PROVIDERS = [apifyStoryProvider];

function discoverStoryProvider(env) {
  for (const p of STORY_PROVIDERS) { if (p && p.available(env)) return p; }
  return null;
}

// GET /api/dl/igstory-test?user=<username>&key=<STORY_TEST_KEY>
// Isolated: touches no other tool. Requires the secret key. Never returns the token or the raw IG url
// (downloads go through the signed /api/dl/file passthrough, host-allowlisted to Instagram CDNs).
export async function handleStoryTest(request, env, url) {
  const key = url.searchParams.get('key') || '';
  const gate = env.STORY_TEST_KEY || TEMP_GATE;
  if (key !== gate) return out({ ok: false, why: 'not-found' }, 404);
  const user = (url.searchParams.get('user') || '').trim().replace(/^@/, '');
  if (!/^[A-Za-z0-9._]{1,30}$/.test(user)) return out({ ok: false, why: 'bad-username' }, 400);
  if (url.searchParams.get('probe') === '1') return out({ ok: true, tokenSet: !!env.APIFY_TOKEN, actor: env.APIFY_STORY_ACTOR || 'data-slayer~instagram-stories-scraper' });
  const provider = discoverStoryProvider(env);
  if (!provider) return out({ ok: false, why: 'no-provider: set APIFY_TOKEN' }, 503);
  let stories;
  try { stories = await provider.getStories(user, env); }
  catch (e) { return out({ ok: false, why: String(e && e.message || e) }, 502); }
  if (!stories.length) return out({ ok: true, user, provider: provider.name, count: 0, note: 'no active stories (or account private)', items: [] });
  const fileUrl = (token, inline) => '/api/dl/file?t=' + encodeURIComponent(token) + (inline ? '&inline=1' : '');
  const items = [];
  for (const s of stories) {
    const name = ('ig ' + user + ' story ' + s.id).replace(/[^A-Za-z0-9 ._-]/g, '').trim() || 'story';
    const t = s.type === 'video' ? 'video/mp4' : 'image/jpeg';
    const token = await sign(env, { u: s.mediaUrl, c: '', r: 'https://www.instagram.com/', n: name + (s.type === 'video' ? '.mp4' : '.jpg'), t });
    const preview = s.thumbUrl ? await sign(env, { u: s.thumbUrl, c: '', r: 'https://www.instagram.com/', n: name + '.jpg', t: 'image/jpeg' }) : '';
    let bytes = null, ctype = null, ok2 = false;
    try {
      const mr = await fetch(s.mediaUrl, { headers: { range: 'bytes=0-0', referer: 'https://www.instagram.com/' } });
      ok2 = mr.status === 206 || mr.status === 200;
      ctype = mr.headers.get('content-type');
      const cr = mr.headers.get('content-range'); // e.g. bytes 0-0/1234567
      bytes = cr ? Number(cr.split('/')[1]) : (mr.headers.get('content-length') ? Number(mr.headers.get('content-length')) : null);
    } catch (e) { /* measurement is best-effort */ }
    items.push({ type: s.type, width: s.width, height: s.height, duration: s.duration, takenAt: s.takenAt,
      bytes, mb: bytes ? +(bytes / 1048576).toFixed(2) : null, contentType: ctype, fetchable: ok2,
      download: fileUrl(token), preview: preview ? fileUrl(preview, true) : '' });
  }
  return out({ ok: true, user, provider: provider.name, count: items.length, items });
}
