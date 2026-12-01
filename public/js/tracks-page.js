// Every song in one list; picking one opens its own page.
import { youtubeId, youtubeThumbnails, platformCover } from './audio-engines.js';
import { safeURL } from './utils.js';

let stored = '';
try { stored = localStorage.getItem('luka_lang') || ''; } catch {}
const english = stored === 'en';
document.documentElement.lang = english ? 'en' : 'ar';
document.documentElement.dir = english ? 'ltr' : 'rtl';
document.getElementById('tracksTitle').textContent = english ? 'Frequencies' : 'الترددات';

let data = null;
try { data = JSON.parse(document.getElementById('trackData').textContent || 'null'); } catch {}
const items = data && Array.isArray(data.items) ? data.items.filter(item => item && item.id != null) : [];
const list = document.getElementById('tracksList');
const count = document.getElementById('tracksCount');

if (!items.length) {
  const empty = document.getElementById('tracksEmpty');
  empty.textContent = english ? 'Nothing here yet.' : 'ما فيه شي هنا للحين.';
  empty.hidden = false;
} else {
  count.textContent = english ? items.length + (items.length === 1 ? ' track' : ' tracks') : items.length + ' ' + (items.length === 1 ? 'تردد' : items.length <= 10 ? 'ترددات' : 'تردد');
}

function coverFor(item, tile) {
  const put = url => {
    const img = new Image();
    img.alt = '';
    img.onload = () => { tile.textContent = ''; tile.append(img); };
    img.src = url;
  };
  const own = safeURL(item.artwork_url || '');
  if (own) { put(own); return; }
  const link = safeURL(item.external_url || '');
  const yt = youtubeId(link);
  if (yt) { put(youtubeThumbnails(yt)[1]); return; }
  platformCover(link).then(url => { if (url) put(url); });
}

for (const item of items) {
  const li = document.createElement('li');
  const row = document.createElement('a');
  row.className = 'tracks-row';
  row.href = '/track/' + encodeURIComponent(String(item.id));
  const tile = document.createElement('span');
  tile.className = 'tracks-cover';
  tile.setAttribute('aria-hidden', 'true');
  tile.textContent = 'LuKa';
  const text = document.createElement('span');
  text.className = 'tracks-text';
  const title = document.createElement('b');
  title.textContent = item.title || (english ? 'Untitled' : 'بدون عنوان');
  const sub = document.createElement('small');
  sub.textContent = english ? 'LuKa' : 'لوكا';
  text.append(title, sub);
  const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  arrow.setAttribute('viewBox', '0 0 24 24');
  arrow.setAttribute('aria-hidden', 'true');
  arrow.innerHTML = '<path d="m9 6 6 6-6 6"/>';
  row.append(tile, text, arrow);
  li.append(row);
  list.append(li);
  coverFor(item, tile);
}
