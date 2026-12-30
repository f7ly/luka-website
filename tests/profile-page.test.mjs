import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { setup } from './helpers.mjs';
import { namePage, wavePage } from '../src/worker/app-api.js';

const open = async (s, name, lang = 'en-US') => { const url = new URL('https://app.lukahere.com/@' + name); const r = await namePage(s.env, url, name, new Request(url, { headers: { 'accept-language': lang } })); return { status: r.status, html: await r.text() }; };

test('app.lukahere.com/@name shows that profile, only what anyone may see', async () => {
  const s = setup();
  try {
    await s.person(1, { name: 'Nora', username: 'nora' }); await s.person(2);
    s.db.seed('app_artists', [{ id: 5, account_id: 2, name: 'Old', username: 'old', wave_name: 'LuKa <b>', wave_username: 'Luka', wave_bio: 'Hi', listener_page: 0, published: 1, verified: 1, avatar_url: '' }]);
    s.db.rpcs.set('app_follow_counts', () => [{ following: 23, followers: 934, likes: 102543 }]);
    s.wave(1, 2, { artist_id: 5, views: 12 }); s.wave(2, 2, { artist_id: 5, visibility: 'me', poster_path: 'waves/2/secret.jpg' }); s.wave(3, 1);
    s.db.seed('app_wave_settings', [{ account_id: 2, links: ['https://lukahere.com/hd', 'javascript:alert(1)'] }]);
    let p = await open(s, 'luka'); if (process.env.OUT) writeFileSync(process.env.OUT, p.html);
    assert.equal(p.status, 200); assert.match(p.html, /@Luka/); assert.match(p.html, /LuKa &lt;b&gt;/); assert.ok(!p.html.includes('LuKa <b>')); assert.match(p.html, /<b>1<\/b>Posts/); assert.ok(!/102.5K/.test(p.html)); assert.match(p.html, /luka:\/\/wave-profile\?kind=artist&amp;id=5/);
    assert.ok(!p.html.includes('secret')); assert.ok(!p.html.includes('javascript:')); assert.ok(!/email|a@/.test(p.html.replace(/<style>.*?<\/style>/s, '')));
    assert.match((await open(s, 'Luka', 'ar-SA')).html, /dir="rtl"/);
    s.db.seed('app_wave_settings', [{ account_id: 1, private: true }]);
    p = await open(s, 'NORA'); assert.match(p.html, /This account is private/); assert.ok(!p.html.includes('waves/1/')); assert.match(p.html, /noindex/);
    assert.equal((await open(s, 'nobody')).status, 404);
  } finally { s.done(); }
});

test('app.lukahere.com/wave?id= shows a wave everyone may watch, and nothing else', async () => {
  const s = setup();
  try {
    await s.person(1, { name: 'Nora', username: 'nora' }); await s.person(2);
    s.wave(1, 1, { caption: 'jeddah <i>' }); s.wave(2, 1, { visibility: 'followers' }); s.wave(3, 1, { status: 'checking' }); s.wave(4, 2);
    s.db.seed('app_wave_settings', [{ account_id: 2, private: true }]);
    const get = async (id) => { const url = new URL('https://app.lukahere.com/wave?id=' + id); const r = await wavePage(s.env, url, id, new Request(url)); return [r.status, await r.text()]; };
    const [status, html] = await get(1); assert.equal(status, 200); assert.match(html, /<video/); assert.match(html, /jeddah &lt;i&gt;/); assert.match(html, /luka:\/\/wave\?id=1/);
    for (const id of [2, 3, 4, 9]) assert.equal((await get(id))[0], 404, String(id));
  } finally { s.done(); }
});

test('a wave made with someone\'s original sound plays it in a browser too, and the copied word is one', async () => {
  const s = setup();
  try {
    await s.person(1, { name: 'Nora', username: 'nora' }); await s.person(2, { name: 'Sami', username: 'sami' });
    s.wave(1, 2, { own_sound_path: 'waves/2/voice.m4a' }); s.wave(2, 1, { sound_wave_id: 1, sound_start: 3, sound_volume: 0.5 }); s.wave(3, 1);
    const get = async (id) => { const url = new URL('https://app.lukahere.com/wave?id=' + id); return (await wavePage(s.env, url, id, new Request(url, { headers: { 'accept-language': 'ar' } }))).text(); };
    const html = await get(2); assert.match(html, /<audio src="[^"]*waves\/2\/voice\.m4a[^"]*"[^>]*data-at="3" data-vol="0\.5"/); assert.match(html, /صوت أصلي · Sami/);
    assert.ok(!(await get(3)).includes('<audio')); assert.match(html, /data-copied="انتسخ الرابط"/);
  } finally { s.done(); }
});
