// One song on its own page: the same player as the homepage, with every song one tap away.
import { setupFrequencyPlayer } from './frequency-player.js';

let stored = '';
try { stored = localStorage.getItem('luka_lang') || ''; } catch {}
const english = stored === 'en';
document.documentElement.lang = english ? 'en' : 'ar';
document.documentElement.dir = english ? 'ltr' : 'rtl';

let data = null;
try { data = JSON.parse(document.getElementById('trackData').textContent || 'null'); } catch {}

const heading = document.getElementById('npHeading');
document.getElementById('npBack').setAttribute('aria-label', english ? 'All frequencies' : 'كل الترددات');
// The share button moves to the top row, like a music app.
const share = document.getElementById('freqShare');
if (share) document.getElementById('npShareSlot').append(share);

if (data && Array.isArray(data.items) && data.items.length) {
  setupFrequencyPlayer(data.items, {
    startId: data.id,
    hideQueue: true,
    alwaysMore: true,
    // Moving to another song changes the address, so copying it shares that song.
    onChange: item => {
      if (item.id == null) return;
      history.replaceState(null, '', '/track/' + encodeURIComponent(String(item.id)));
      document.title = (item.title || 'LuKa') + ' | LuKa';
      heading.textContent = item.title || 'LuKa';
    }
  });
} else {
  const note = document.getElementById('trackMissing');
  note.textContent = english ? 'This track is not available.' : 'هالمقطع مو موجود.';
  note.hidden = false;
}
