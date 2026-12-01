// Share card for the homepage player: draws the track as a picture and hands it to the phone's share sheet.

const W = 1080;
const H = 1350;
const THEMES = ['cover', 'graphite', 'black'];

const isArabic = text => /[؀-ۿ]/.test(text);

function loadImage(url) {
  return new Promise(resolve => {
    if (!url) { resolve(null); return; }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function averageColor(img) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 16;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0, 16, 16);
    const d = x.getImageData(0, 0, 16, 16).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4;
    return [r / n, g / n, b / n];
  } catch { return null; }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx, text, maxWidth, maxLines) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width <= maxWidth || !line) line = test;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
    kept[maxLines - 1] = last + '…';
    return kept;
  }
  return lines;
}

export async function drawCard({ title, artist, site, coverURL, ratio, theme, family }) {
  await document.fonts?.ready;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const img = await loadImage(coverURL);
  const avg = img ? averageColor(img) : null;

  let top = '#2c2f36';
  let bottom = '#121316';
  if (theme === 'black') { top = '#0c0c0d'; bottom = '#050505'; }
  else if (theme === 'cover' && avg) {
    const mix = k => `rgb(${avg.map(v => Math.round(v * k)).join(',')})`;
    top = mix(.62); bottom = mix(.16);
  }
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, top); bg.addColorStop(1, bottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const slot = { x: 120, y: 130, w: 840, h: 840 };
  const r = Math.min(1.78, Math.max(.75, ratio || 1));
  let cw = slot.w, ch = slot.w / r;
  if (ch > slot.h) { ch = slot.h; cw = ch * r; }
  const cx = slot.x + (slot.w - cw) / 2;
  const cy = slot.y + (slot.h - ch) / 2;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = 70;
  ctx.shadowOffsetY = 28;
  roundRect(ctx, cx, cy, cw, ch, 36);
  ctx.fillStyle = '#1b1d22';
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, cx, cy, cw, ch, 36);
  ctx.clip();
  if (img) {
    const s = Math.max(cw / img.width, ch / img.height);
    ctx.drawImage(img, cx + (cw - img.width * s) / 2, cy + (ch - img.height * s) / 2, img.width * s, img.height * s);
  } else {
    ctx.fillStyle = '#d8dbe0';
    ctx.font = `700 120px ${family}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LuKa', cx + cw / 2, cy + ch / 2);
  }
  ctx.restore();

  const rtl = isArabic(title);
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = rtl ? 'right' : 'left';
  ctx.textBaseline = 'alphabetic';
  const edge = rtl ? W - 120 : 120;
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 68px ${family}`;
  const lines = wrap(ctx, title, 840, 2);
  let y = 1086;
  for (const line of lines) { ctx.fillText(line, edge, y); y += 82; }
  ctx.fillStyle = 'rgba(255,255,255,.62)';
  ctx.font = `500 42px ${family}`;
  ctx.fillText(artist, edge, y + 4);

  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 46px ${family}`;
  ctx.fillText('LuKa', 120, 1262);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.font = `500 34px ${family}`;
  ctx.fillText(site, W - 120, 1260);
  return canvas;
}

const toBlob = canvas => new Promise(resolve => canvas.toBlob(resolve, 'image/png'));

export function setupShare({ button, family, current, say }) {
  const sheet = document.createElement('div');
  sheet.className = 'share-sheet';
  sheet.hidden = true;
  sheet.innerHTML = `
    <div class="share-backdrop" data-close></div>
    <section class="share-panel" role="dialog" aria-modal="true">
      <span class="share-grip" aria-hidden="true"></span>
      <div class="share-preview"><img alt=""></div>
      <div class="share-themes" role="radiogroup"></div>
      <div class="share-actions">
        <button type="button" class="share-btn share-main" data-do="share"></button>
        <button type="button" class="share-btn" data-do="copy"></button>
        <button type="button" class="share-btn" data-do="save"></button>
      </div>
      <p class="share-note" role="status" aria-live="polite"></p>
    </section>`;
  document.body.append(sheet);
  const panel = sheet.querySelector('.share-panel');
  const preview = sheet.querySelector('.share-preview img');
  const themes = sheet.querySelector('.share-themes');
  const note = sheet.querySelector('.share-note');
  const doBtn = k => sheet.querySelector(`[data-do="${k}"]`);
  let theme = 'cover';
  let blob = null;
  let previewURL = '';
  let stamp = 0;
  let opener = null;

  const words = () => {
    doBtn('share').textContent = say('Share', 'شارك');
    doBtn('copy').textContent = say('Copy link', 'انسخ الرابط');
    doBtn('save').textContent = say('Save picture', 'احفظ الصورة');
    panel.setAttribute('aria-label', say('Share this track', 'شارك المقطع'));
    themes.setAttribute('aria-label', say('Card color', 'لون البطاقة'));
    themes.querySelectorAll('button').forEach(b => b.setAttribute('aria-label', say({ cover: 'From the cover', graphite: 'Graphite', black: 'Black' }[b.dataset.theme], { cover: 'من الغلاف', graphite: 'رمادي', black: 'أسود' }[b.dataset.theme])));
  };

  themes.innerHTML = THEMES.map(k => `<button type="button" role="radio" data-theme="${k}" class="share-swatch is-${k}"></button>`).join('');

  async function render() {
    const mine = ++stamp;
    const info = current();
    const canvas = await drawCard({ ...info, theme, family });
    const made = await toBlob(canvas);
    if (mine !== stamp || !made) return;
    blob = made;
    if (previewURL) URL.revokeObjectURL(previewURL);
    previewURL = URL.createObjectURL(made);
    preview.src = previewURL;
    preview.alt = info.title;
  }

  function mark() {
    themes.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.theme === theme)));
  }

  function open() {
    opener = document.activeElement;
    words(); mark();
    note.textContent = '';
    sheet.hidden = false;
    void sheet.offsetWidth;
    sheet.classList.add('is-open');
    doBtn('share').focus({ preventScroll: true });
    render();
  }
  function close() {
    sheet.classList.remove('is-open');
    setTimeout(() => { sheet.hidden = true; }, 320);
    opener?.focus?.({ preventScroll: true });
  }

  const say2 = text => { note.textContent = text; };

  async function share() {
    const info = current();
    if (!blob) await render();
    const file = blob ? new File([blob], 'luka.png', { type: 'image/png' }) : null;
    const text = `${info.title} — LuKa`;
    try {
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: info.title, text: `${text}\n${info.link}` });
      } else if (navigator.share) {
        await navigator.share({ title: info.title, text, url: info.link });
      } else {
        await navigator.clipboard.writeText(info.link);
        say2(say('Link copied', 'تم نسخ الرابط'));
      }
    } catch (error) {
      if (error?.name !== 'AbortError') say2(say('Could not share. Try copying the link.', 'ما قدرنا نشارك. جرب تنسخ الرابط.'));
    }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(current().link); say2(say('Link copied', 'تم نسخ الرابط')); }
    catch { say2(say('Could not copy the link.', 'ما قدرنا ننسخ الرابط.')); }
  }
  async function save() {
    if (!blob) await render();
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'luka.png';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  button.addEventListener('click', open);
  sheet.addEventListener('click', event => {
    if (event.target.closest('[data-close]')) { close(); return; }
    const swatch = event.target.closest('.share-swatch');
    if (swatch) { theme = swatch.dataset.theme; mark(); render(); return; }
    const act = event.target.closest('[data-do]')?.dataset.do;
    if (act === 'share') share();
    else if (act === 'copy') copy();
    else if (act === 'save') save();
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !sheet.hidden) close(); });
  document.addEventListener('luka:language', words);
  return { close };
}
