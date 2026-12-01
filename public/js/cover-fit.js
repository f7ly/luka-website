// Looks at a cover picture, cuts away flat bars around it (black or any single colour)
// and reports the shape of what is left, so the frame can match the real picture.

const SAMPLE = 360;
const FLAT = 7;

function lineStats(data, width, height, index, vertical) {
  const count = vertical ? height : width;
  let r = 0, g = 0, b = 0, sum = 0, sumSq = 0;
  for (let i = 0; i < count; i++) {
    const p = vertical ? (i * width + index) * 4 : (index * width + i) * 4;
    const v = data[p] * .299 + data[p + 1] * .587 + data[p + 2] * .114;
    r += data[p]; g += data[p + 1]; b += data[p + 2];
    sum += v; sumSq += v * v;
  }
  const mean = sum / count;
  return { r: r / count, g: g / count, b: b / count, flat: Math.sqrt(Math.max(0, sumSq / count - mean * mean)) < FLAT };
}

// Counts the lines at one side that are a single flat colour matching the outermost line.
function edge(data, width, height, vertical, fromEnd) {
  const size = vertical ? width : height;
  let base = null;
  let n = 0;
  while (n < size) {
    const index = fromEnd ? size - 1 - n : n;
    const line = lineStats(data, width, height, index, vertical);
    if (!line.flat) break;
    if (!base) base = line;
    else if (Math.abs(line.r - base.r) + Math.abs(line.g - base.g) + Math.abs(line.b - base.b) > 10) break;
    n++;
  }
  return n;
}

export function trimCover(url) {
  return new Promise(resolve => {
    const probe = new Image();
    probe.crossOrigin = 'anonymous';
    probe.onerror = () => resolve(null);
    probe.onload = () => {
      try {
        const w = probe.naturalWidth;
        const h = probe.naturalHeight;
        if (!w || !h) { resolve(null); return; }
        const scale = Math.min(1, SAMPLE / Math.max(w, h));
        const sw = Math.max(1, Math.round(w * scale));
        const sh = Math.max(1, Math.round(h * scale));
        const small = document.createElement('canvas');
        small.width = sw; small.height = sh;
        const ctx = small.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(probe, 0, 0, sw, sh);
        const { data } = ctx.getImageData(0, 0, sw, sh);

        let left = edge(data, sw, sh, true, false);
        let right = edge(data, sw, sh, true, true);
        let top = edge(data, sw, sh, false, false);
        let bottom = edge(data, sw, sh, false, true);
        // Ignore thin edges, and never cut the picture down to almost nothing.
        const minX = sw * .03;
        const minY = sh * .03;
        if (left < minX) left = 0;
        if (right < minX) right = 0;
        if (top < minY) top = 0;
        if (bottom < minY) bottom = 0;
        if (left + right > sw * .85 || top + bottom > sh * .85) { left = right = top = bottom = 0; }
        if (left) left += 1;
        if (right) right += 1;
        if (top) top += 1;
        if (bottom) bottom += 1;

        const cut = left || right || top || bottom;
        const x = Math.round(left / scale);
        const y = Math.round(top / scale);
        const cw = Math.max(1, w - Math.round((left + right) / scale));
        const ch = Math.max(1, h - Math.round((top + bottom) / scale));
        if (!cut) { resolve({ url, ratio: w / h, trimmed: false }); return; }

        const out = document.createElement('canvas');
        out.width = cw; out.height = ch;
        out.getContext('2d').drawImage(probe, x, y, cw, ch, 0, 0, cw, ch);
        out.toBlob(blob => {
          resolve(blob ? { url: URL.createObjectURL(blob), ratio: cw / ch, trimmed: true } : null);
        }, 'image/jpeg', .92);
      } catch (e) {
        resolve(null);
      }
    };
    probe.src = url;
  });
}

// Square-ish pictures become a square; otherwise the frame follows the picture, within sane limits.
export function frameRatio(ratio) {
  if (!ratio || !isFinite(ratio)) return 1;
  if (Math.abs(ratio - 1) < .07) return 1;
  return Math.min(1.78, Math.max(.75, ratio));
}
