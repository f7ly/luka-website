import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { setup } from './helpers.mjs';
import { namePage } from '../src/worker/app-api.js';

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
    assert.equal(p.status, 200); assert.match(p.html, /@Luka/); assert.match(p.html, /LuKa &lt;b&gt;/); assert.ok(!p.html.includes('LuKa <b>')); assert.match(p.html, /102.5K/); assert.match(p.html, /luka:\/\/wave-profile\?kind=artist&amp;id=5/);
    assert.ok(!p.html.includes('secret')); assert.ok(!p.html.includes('javascript:')); assert.ok(!/email|a@/.test(p.html.replace(/<style>.*?<\/style>/s, '')));
    assert.match((await open(s, 'Luka', 'ar-SA')).html, /dir="rtl"/);
    s.db.seed('app_wave_settings', [{ account_id: 1, private: true }]);
    p = await open(s, 'NORA'); assert.match(p.html, /This account is private/); assert.ok(!p.html.includes('waves/1/')); assert.match(p.html, /noindex/);
    assert.equal((await open(s, 'nobody')).status, 404);
  } finally { s.done(); }
});
