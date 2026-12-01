// One song on its own page: the same player as the homepage, with only this track.
import { setupFrequencyPlayer } from './frequency-player.js';

let stored = '';
try { stored = localStorage.getItem('luka_lang') || ''; } catch {}
const english = stored === 'en';
document.documentElement.lang = english ? 'en' : 'ar';
document.documentElement.dir = english ? 'ltr' : 'rtl';

let item = null;
try { item = JSON.parse(document.getElementById('trackData').textContent || 'null'); } catch {}

if (item) {
  setupFrequencyPlayer([item]);
} else {
  const note = document.getElementById('trackMissing');
  note.textContent = english ? 'This track is not available.' : 'هالمقطع مو موجود.';
  note.hidden = false;
}
