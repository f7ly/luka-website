// Films the live LuKa app (lukahere.com/app-preview) frame by frame with a paused clock,
// so every animation is captured smoothly at 30 fps. All music, covers and artists are the real ones.
// Only the sign-in is stood in for (a viewer named LuKa), since this runs without anyone's password.
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'https://lukahere.com';
const OUT = 'out';
fs.mkdirSync(OUT + '/frames', { recursive: true });
fs.mkdirSync(OUT + '/real', { recursive: true });
const log = [];
const say = (...a) => { const s = a.join(' '); console.log(s); log.push(s); };

(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'en-US', colorScheme: 'dark' });
  const p = await c.newPage();
  p.on('pageerror', (e) => say('pageerror', e.message));

  // Real data, read once for choosing what to tap and for the floating covers.
  const cat = await (await c.request.get(BASE + '/api/app/catalog')).json();
  const top = await (await c.request.get(BASE + '/api/app/charts/top')).json().catch(() => ({ tracks: [] }));
  const abs = (u) => (!u ? '' : u.startsWith('http') ? u : BASE + u);
  const artists = (cat.artists || []).filter((a) => a.avatar_url).sort((x, y) => (y.subscribers || 0) - (x.subscribers || 0));
  const tracks = cat.tracks || [];
  const byId = new Map(tracks.map((t) => [t.id, t]));
  const chart = (top.tracks || []).map((x) => byId.get(x.id)).filter(Boolean);
  say('artists', artists.length, 'tracks', tracks.length, 'chart', chart.length);
  const follows = artists.slice(0, 10).map((a) => a.id);
  fs.writeFileSync(OUT + '/data.json', JSON.stringify({ artists: artists.slice(0, 16).map((a) => ({ id: a.id, name: a.name, avatar: abs(a.avatar_url), cover: abs(a.cover_url) })), chart: chart.slice(0, 12).map((t) => ({ id: t.id, title: t.title, art: abs(t.artwork_url) })) }, null, 1));
  let n = 0;
  for (const u of [...chart.slice(0, 10).map((t) => abs(t.artwork_url)), ...artists.slice(0, 14).map((a) => abs(a.avatar_url))]) {
    try { const r = await c.request.get(u); if (r.ok()) fs.writeFileSync(`${OUT}/real/${String(++n).padStart(2, '0')}.${(r.headers()['content-type'] || '').includes('png') ? 'png' : (r.headers()['content-type'] || '').includes('gif') ? 'gif' : 'jpg'}`, await r.body()); } catch (e) { say('img', u, e.message); }
  }

  // Stand-in sign-in only.
  const J = (o) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
  const me = { id: 900001, name: 'LuKa', username: 'Luka', email: 'demo@lukahere.com', avatar: abs(artists[0]?.avatar_url) };
  // Anything that would need the real sign-in answers empty instead of "signed out".
  await c.route(/\/api\/app\//, async (r) => {
    try { const res = await r.fetch(); if (res.status() === 401) return r.fulfill(J({ playlists: [], likes: [], follows, posts: [], alerts: [], accounts: [] })); return r.fulfill({ response: res }); } catch { return r.fallback(); }
  });
  await c.route('**/api/app/me', (r) => r.fulfill(J({ listener: me })));
  await c.route(/\/api\/app\/follow/, (r) => r.fulfill(J(r.request().method() === 'GET' ? { follows } : { ok: true })));
  await c.route('**/api/app/tracks/*/reaction', (r) => r.fulfill(J({ ok: true })));
  await c.route('**/api/app/tracks/*/like', (r) => r.fulfill(J({ ok: true })));
  await c.route('**/api/app/device/**', (r) => r.fulfill(J({ accounts: [] })));
  await c.route('**/api/app/alerts**', (r) => r.fulfill(J({ alerts: [] })));
  await c.route('**/api/app/posts/feed', (r) => r.fulfill(J({ posts: [] })));
  await c.route('**/api/app/likes**', (r) => r.fulfill(J({ likes: [] })));

  // The live preview needs a LuKa Studio sign-in, so the same app build is served from the repo
  // at the same address; everything it asks the server for still comes from lukahere.com.
  const path = require('path');
  const ROOT = path.resolve('main/public');
  await c.route(/^https:\/\/lukahere\.com\/app-preview(\/.*)?$/, (r) => {
    const u = new URL(r.request().url());
    let file = path.join(ROOT, decodeURIComponent(u.pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(ROOT, 'app-preview/index.html');
    const ext = path.extname(file);
    const type = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.json': 'application/json', '.svg': 'image/svg+xml', '.gif': 'image/gif', '.webp': 'image/webp' }[ext] || 'application/octet-stream';
    r.fulfill({ path: file, contentType: type });
  });
  await c.addInitScript(() => { try { localStorage.setItem('luka.session', 'stand-in'); localStorage.setItem('luka.lang', 'en'); } catch {} });
  // A stopped clock: time moves only by runFor, one frame at a time.
  const T0 = Date.now(); await p.clock.install({ time: T0 }); await p.clock.pauseAt(T0 + 1000);

  let f = 0;
  const taps = [];
  const shot = async () => { await p.screenshot({ path: `${OUT}/frames/${String(++f).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 90 }); };
  const step = async (ms = 1000 / 30) => { await p.clock.runFor(ms); await p.waitForTimeout(15); };
  const film = async (frames, each) => { for (let i = 0; i < frames; i++) { if (each) await each(i, frames); await step(); await shot(); } };
  const mark = (name) => { say('mark', name, 'frame', f + 1, 'sec', (f / 30).toFixed(2)); };
  // the page's main scroller
  const scroller = async (y) => p.evaluate((y) => {
    const els = [...document.querySelectorAll('*')].filter((e) => e.scrollHeight - e.clientHeight > 150 && /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.getBoundingClientRect().height > 400);
    const el = els.sort((a, b2) => b2.clientHeight - a.clientHeight)[0]; if (el) el.scrollTop = y; return el ? el.scrollHeight : 0;
  }, y);
  const smooth = (from, to) => async (i, nn) => { const k = (i + 1) / nn; const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; await scroller(from + (to - from) * e); };
  const tap = async (loc, label) => {
    try {
      await loc.waitFor({ state: 'visible', timeout: 8000 });
      const bb = await loc.boundingBox();
      taps.push({ frame: f + 1, x: bb.x + bb.width / 2, y: bb.y + bb.height / 2, label });
      await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
      say('tap', label, 'ok');
      return true;
    } catch (e) { say('tap', label, 'FAILED', e.message.split('\n')[0]); await p.screenshot({ path: OUT + '/fail-' + label + '.jpg' }).catch(() => {}); return false; }
  };

  // Load: let it start while the clock creeps (fonts, first fetch), no frames yet.
  await p.goto(BASE + '/app-preview/', { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 20; i++) { await p.clock.runFor(10); await p.waitForTimeout(250); }
  mark('intro');
  await film(320); // the intro: Music is Life ... / Made By who? LuKa, then it fades into Home
  // give the home shelves time to fill, frames running
  mark('home');
  await film(60);
  await p.screenshot({ path: OUT + '/home-check.jpg' });
  await film(70, smooth(0, 650));
  await film(25);
  await film(50, smooth(650, 0));
  await film(15);

  // Play the #1 of LuKa Top 50
  const first = chart[0];
  mark('play');
  if (first && await tap(p.getByText(first.title, { exact: true }).first(), 'top1')) await film(40);
  // open the player from the mini player
  mark('player');
  if (first && await tap(p.getByText(first.title, { exact: true }).last(), 'mini')) await film(130);
  await p.screenshot({ path: OUT + '/player-check.jpg' });
  mark('fire');
  if (await tap(p.getByText('🔥').last(), 'fire')) await film(55);
  mark('close');
  await p.goBack().catch(() => {}); await film(35);

  // Artists tab on Home, then an artist page
  mark('artists');
  if (await tap(p.getByText('Artists', { exact: true }).first(), 'artists-chip')) {
    await film(40);
    await film(60, smooth(0, 420));
    await film(15);
  }
  const pick = artists[1] || artists[0];
  mark('artist ' + (pick && pick.name));
  if (pick && await tap(p.getByText(pick.name, { exact: true }).first(), 'artist')) {
    await film(60);
    await p.screenshot({ path: OUT + '/artist-check.jpg' });
    if (await tap(p.getByText('Follow', { exact: true }).first(), 'follow')) await film(30);
    await film(70, smooth(0, 520));
    await film(20);
  }
  mark('top50');
  await p.goto(BASE + '/app-preview/', { waitUntil: 'domcontentloaded' }).catch(() => {});
  for (let i = 0; i < 400; i++) { await p.clock.runFor(33); if (i % 10 === 0) await p.waitForTimeout(100); }
  await p.screenshot({ path: OUT + '/home-later.jpg' });
  await tap(p.getByText('Show all').first(), 'showall'); for (let i = 0; i < 60; i++) { await step(); }
  await p.screenshot({ path: OUT + '/top50.jpg' });
  mark('top50-film');
  await film(30); await film(80, smooth(0, 900)); await film(20);
  mark('end');
  fs.writeFileSync(OUT + '/taps.json', JSON.stringify(taps, null, 1));
  fs.writeFileSync(OUT + '/log.txt', log.join('\n'));
  await b.close();
})().catch((e) => { console.error(e); fs.writeFileSync(OUT + '/log.txt', log.join('\n') + '\n' + e.stack); });
