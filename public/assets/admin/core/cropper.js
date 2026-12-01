/**
 * Square crop for cover images: drag the picture, zoom with the slider (or a
 * pinch / the mouse wheel), then save. Resolves with a square JPEG file, or
 * null when the owner cancels.
 */
import { t } from './i18n.js';

const OUTPUT = 1200;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(t('This picture could not be opened.'))); };
    img.src = url;
  });
}

export async function cropSquare(file) {
  const { img, url } = await loadImage(file);
  return new Promise((resolve) => {
    const layer = document.createElement('div');
    layer.className = 'modal-backdrop crop-layer';
    layer.innerHTML = `
      <section class="modal crop-box" role="dialog" aria-modal="true">
        <div class="modal-head"><h3></h3></div>
        <p class="crop-hint muted"></p>
        <div class="crop-frame"><canvas></canvas><span class="crop-grid" aria-hidden="true"></span></div>
        <label class="crop-zoom"><span></span><input type="range" dir="ltr" min="1" max="4" step="0.01" value="1"></label>
        <div class="form-actions"></div>
      </section>`;
    layer.querySelector('h3').textContent = t('Crop the cover');
    layer.querySelector('.crop-hint').textContent = t('Drag the picture to place it in the square.');
    layer.querySelector('.crop-zoom span').textContent = t('Zoom');
    const canvas = layer.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const zoom = layer.querySelector('input');
    const actions = layer.querySelector('.form-actions');
    const cancel = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: t('Cancel') });
    const save = Object.assign(document.createElement('button'), { type: 'button', className: 'btn primary', textContent: t('Use this crop') });
    actions.append(save, cancel);

    const view = 600;
    canvas.width = view;
    canvas.height = view;
    const base = Math.max(view / img.width, view / img.height);
    let scale = base;
    let x = (view - img.width * scale) / 2;
    let y = (view - img.height * scale) / 2;

    const clamp = () => {
      const w = img.width * scale;
      const h = img.height * scale;
      x = Math.min(0, Math.max(view - w, x));
      y = Math.min(0, Math.max(view - h, y));
    };
    const draw = () => {
      clamp();
      ctx.fillStyle = '#111';
      ctx.fillRect(0, 0, view, view);
      ctx.drawImage(img, x, y, img.width * scale, img.height * scale);
    };
    const zoomTo = (next, cx = view / 2, cy = view / 2) => {
      const target = base * Math.min(4, Math.max(1, next));
      x = cx - (cx - x) * (target / scale);
      y = cy - (cy - y) * (target / scale);
      scale = target;
      zoom.value = String(scale / base);
      draw();
    };
    draw();

    // Dragging and pinching, in canvas pixels.
    const points = new Map();
    let pinch = 0;
    const toCanvas = (event) => {
      const box = canvas.getBoundingClientRect();
      return { x: (event.clientX - box.left) * (view / box.width), y: (event.clientY - box.top) * (view / box.height) };
    };
    canvas.addEventListener('pointerdown', (event) => { canvas.setPointerCapture(event.pointerId); points.set(event.pointerId, toCanvas(event)); });
    canvas.addEventListener('pointermove', (event) => {
      if (!points.has(event.pointerId)) return;
      const now = toCanvas(event);
      const before = points.get(event.pointerId);
      points.set(event.pointerId, now);
      if (points.size === 2) {
        const [a, b] = [...points.values()];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) zoomTo((scale / base) * (distance / pinch), (a.x + b.x) / 2, (a.y + b.y) / 2);
        pinch = distance;
        return;
      }
      x += now.x - before.x;
      y += now.y - before.y;
      draw();
    });
    const lift = (event) => { points.delete(event.pointerId); if (points.size < 2) pinch = 0; };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      const at = toCanvas(event);
      zoomTo((scale / base) * (event.deltaY < 0 ? 1.08 : 1 / 1.08), at.x, at.y);
    }, { passive: false });
    zoom.addEventListener('input', () => zoomTo(Number(zoom.value)));

    const finish = (result) => {
      document.removeEventListener('keydown', onKey, true);
      URL.revokeObjectURL(url);
      layer.remove();
      resolve(result);
    };
    const onKey = (event) => { if (event.key === 'Escape') { event.stopPropagation(); finish(null); } };
    document.addEventListener('keydown', onKey, true);
    cancel.addEventListener('click', () => finish(null));
    save.addEventListener('click', () => {
      const out = document.createElement('canvas');
      out.width = OUTPUT;
      out.height = OUTPUT;
      const k = OUTPUT / view;
      const octx = out.getContext('2d');
      octx.imageSmoothingQuality = 'high';
      octx.drawImage(img, x * k, y * k, img.width * scale * k, img.height * scale * k);
      out.toBlob((blob) => {
        if (!blob) { finish(null); return; }
        const name = (file.name.replace(/\.[^.]+$/, '') || 'cover') + '-square.jpg';
        finish(new File([blob], name, { type: 'image/jpeg' }));
      }, 'image/jpeg', 0.92);
    });

    document.body.append(layer);
    save.focus();
  });
}

/**
 * Every image picked in `input` goes through the square crop first; cancelling
 * the crop clears the choice, so only square covers are ever uploaded.
 */
export function requireSquareCrop(form, name) {
  form.addEventListener('change', async (event) => {
    const input = event.target;
    if (input.name !== name || input.type !== 'file') return;
    if (input.dataset.cropped === '1') { input.dataset.cropped = ''; return; }
    const file = input.files?.[0];
    if (!file) return;
    event.stopPropagation();
    let result = null;
    try { result = await cropSquare(file); } catch { result = null; }
    const transfer = new DataTransfer();
    if (result) transfer.items.add(result);
    input.files = transfer.files;
    input.dataset.cropped = '1';
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, true);
}
