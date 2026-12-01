// Every frequency on one page, played in place: tap a song to start it, tap the bar at the bottom to open it full screen.
import { setupFrequencyPlayer } from './frequency-player.js';
import { youtubeId, youtubeThumbnails, platformCover } from './audio-engines.js';
import { safeURL } from './utils.js';

let stored = '';
try { stored = localStorage.getItem('luka_lang') || ''; } catch {}
const english = stored === 'en';
document.documentElement.lang = english ? 'en' : 'ar';
document.documentElement.dir = english ? 'ltr' : 'rtl';
const say = (en, ar) => (english ? en : ar);

/* Light or dark, the same choice as on the main site. */
let theme = 'dark';
try { theme = localStorage.getItem('luka_theme') || 'dark'; } catch {}
const applyTheme = () => {
  document.body.classList.toggle('light-mode', theme === 'light');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f6f6f7' : '#121212');
  document.getElementById('libTheme')?.setAttribute('aria-label', theme === 'light' ? say('Dark look', 'الوضع الداكن') : say('Light look', 'الوضع الفاتح'));
};
applyTheme();
document.getElementById('libTheme')?.addEventListener('click', () => {
  theme = theme === 'light' ? 'dark' : 'light';
  try { localStorage.setItem('luka_theme', theme); } catch {}
  applyTheme();
});

const $ = id => document.getElementById(id);
let data = null;
try { data = JSON.parse($('trackData').textContent || 'null'); } catch {}
const items = data && Array.isArray(data.items) ? data.items.filter(item => item && item.id != null) : [];
const artist = data && data.artist ? data.artist : {};
const openId = data && data.id != null ? String(data.id) : '';

/* ---------- Words ---------- */

const artistName = artist.name || 'LuKa';
for (const id of ['miniTitle', 'npHeading', 'freqTitle']) { const node = $(id); if (node) node.dir = 'auto'; }
$('libName').textContent = artistName;
$('libHeading').textContent = say('Frequencies', 'الترددات');
$('libMoreHeading').textContent = say('Want to hear my new frequencies?', 'تبي تسمع الجديد من تردداتي؟');
$('libHome').setAttribute('aria-label', say('LuKa website', 'موقع لوكا'));
$('npClose').setAttribute('aria-label', say('Close', 'إغلاق'));
$('npAboutTitle').textContent = say('About the artist', 'عن الفنان');
$('npAboutName').textContent = artistName;
$('npAboutRole').textContent = say('Artist', 'فنان');
$('npAboutLink').textContent = say('Visit the site', 'زور الموقع');
$('miniArtist').textContent = say('LuKa', 'لوكا');
const countWord = n => english ? n + (n === 1 ? ' track' : ' tracks') : n + ' ' + (n === 1 ? 'تردد' : n <= 10 ? 'ترددات' : 'تردد');
$('libCount').textContent = items.length ? countWord(items.length) : '';

/* ---------- Pictures ---------- */

const heroPicture = safeURL(artist.cover || '') || safeURL(artist.avatar || '');
if (heroPicture) $('libHeroImg').style.backgroundImage = 'url("' + heroPicture.replace(/"/g, '%22') + '")';
else $('libHero').classList.add('is-plain');
const avatar = safeURL(artist.avatar || '');
if (avatar) $('npAvatar').style.backgroundImage = 'url("' + avatar.replace(/"/g, '%22') + '")';

const covers = new Map();
function coverOf(item) {
  if (covers.has(item.id)) return covers.get(item.id);
  const own = safeURL(item.artwork_url || '');
  const link = safeURL(item.external_url || '');
  const yt = youtubeId(link);
  const found = own ? Promise.resolve(own) : yt ? Promise.resolve(youtubeThumbnails(yt)[1]) : platformCover(link);
  covers.set(item.id, found);
  return found;
}
function putCover(item, tile) {
  coverOf(item).then(url => {
    if (!url) return;
    const img = new Image();
    img.alt = '';
    img.onload = () => { tile.textContent = ''; tile.append(img); };
    img.src = url;
  });
}

/* ---------- List ---------- */

const rows = new Map();
for (const [i, item] of items.entries()) {
  const li = document.createElement('li');
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'lib-row';
  const num = document.createElement('span');
  num.className = 'lib-num';
  num.innerHTML = '<span>' + (i + 1) + '</span><i class="lib-eq" aria-hidden="true"><b></b><b></b><b></b></i>';
  const tile = document.createElement('span');
  tile.className = 'lib-cover';
  tile.setAttribute('aria-hidden', 'true');
  tile.textContent = 'LuKa';
  const text = document.createElement('span');
  text.className = 'lib-text';
  const title = document.createElement('b');
  title.textContent = item.title || say('Untitled', 'بدون عنوان');
  title.dir = 'auto';
  const sub = document.createElement('small');
  sub.textContent = say('LuKa', 'لوكا');
  text.append(title, sub);
  row.append(num, tile, text);
  row.addEventListener('click', () => play(item.id));
  li.append(row);
  $('libList').append(li);
  rows.set(String(item.id), row);
  putCover(item, tile);
}
if (!items.length) {
  $('libEmpty').textContent = say('Nothing here yet.', 'ما فيه شي هنا للحين.');
  $('libEmpty').hidden = false;
  $('libPlay').hidden = true;
}

/* ---------- Player ---------- */

const sheet = $('sheet');
const mini = $('mini');
let started = Boolean(openId);
let player = null;

function markCurrent(item) {
  rows.forEach((row, id) => row.setAttribute('aria-current', String(started && id === String(item.id))));
  $('miniTitle').textContent = item.title || 'LuKa';
  $('npHeading').textContent = item.title || 'LuKa';
  const art = $('miniArt');
  art.textContent = '';
  coverOf(item).then(url => {
    if (!url || player?.current()?.id !== item.id) return;
    const img = new Image();
    img.alt = '';
    img.src = url;
    art.append(img);
  });
}

function setPlayingUI(on) {
  document.body.classList.toggle('is-playing', on);
  $('libPlay').setAttribute('aria-label', on ? say('Pause', 'إيقاف مؤقت') : say('Play', 'تشغيل'));
  $('miniToggle').setAttribute('aria-label', on ? say('Pause', 'إيقاف مؤقت') : say('Play', 'تشغيل'));
}

function openSheet() {
  sheet.classList.add('is-open');
  sheet.setAttribute('aria-hidden', 'false');
  document.body.classList.add('sheet-open');
  const item = player?.current();
  if (item) history.replaceState(null, '', '/track/' + encodeURIComponent(String(item.id)));
}
function closeSheet() {
  sheet.classList.remove('is-open');
  sheet.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('sheet-open');
  history.replaceState(null, '', '/tracks');
  $('miniOpen').focus({ preventScroll: true });
}

function play(id) {
  started = true;
  mini.hidden = false;
  player.playId(id);
  const now = player.current();
  if (now) markCurrent(now);
}

if (items.length) {
  // The share button sits in the top row of the full-screen player.
  const share = $('freqShare');
  if (share) $('npShareSlot').append(share);

  player = setupFrequencyPlayer(items, {
    startId: openId || items[0].id,
    autoplay: Boolean(openId),
    hideQueue: true,
    onChange: item => {
      markCurrent(item);
      if (sheet.classList.contains('is-open')) history.replaceState(null, '', '/track/' + encodeURIComponent(String(item.id)));
      document.title = (item.title || 'LuKa') + ' | LuKa';
    },
    onState: setPlayingUI,
    onTime: (now, total) => { $('miniFill').style.width = (total ? Math.min(100, now / total * 100) : 0) + '%'; }
  });

  $('libPlay').addEventListener('click', () => {
    if (!started) { play(items[0].id); return; }
    player.toggle();
  });
  $('miniToggle').addEventListener('click', () => player.toggle());
  $('miniOpen').addEventListener('click', openSheet);
  $('npClose').addEventListener('click', closeSheet);
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && sheet.classList.contains('is-open') && !document.querySelector('.share-sheet.is-open')) closeSheet(); });

  // A swipe down on the full-screen player closes it.
  let startY = null;
  sheet.addEventListener('touchstart', event => { startY = sheet.scrollTop <= 0 ? event.touches[0].clientY : null; }, { passive: true });
  sheet.addEventListener('touchend', event => {
    if (startY != null && event.changedTouches[0].clientY - startY > 90) closeSheet();
    startY = null;
  }, { passive: true });

  if (openId) { mini.hidden = false; openSheet(); }

  /* "More from LuKa": the other songs as cards under the full-screen player. */
  if (items.length > 1) {
    $('libMoreSection').hidden = false;
    for (const item of items) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'lib-card';
      const tile = document.createElement('span');
      tile.className = 'lib-card-cover';
      tile.textContent = 'LuKa';
      const name = document.createElement('b');
      name.textContent = item.title || 'LuKa';
      name.dir = 'auto';
      card.append(tile, name);
      card.addEventListener('click', () => { play(item.id); sheet.scrollTo({ top: 0, behavior: 'smooth' }); });
      $('libCards').append(card);
      putCover(item, tile);
    }
  }
}
