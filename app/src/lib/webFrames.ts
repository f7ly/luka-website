// Pictures out of a video in the browser (the phone asks its own player): one hidden video, moved to each moment and drawn.
export async function webFrames(uri: string, times: number[], most: number, each?: (url: string, i: number) => void): Promise<string[]> {
  const el = document.createElement('video');
  el.src = uri; el.muted = true; el.playsInline = true; el.preload = 'auto'; el.crossOrigin = 'anonymous';
  const once = (name: string, act?: () => void) => new Promise<void>((done, fail) => {
    const late = setTimeout(() => fail(new Error('late')), 8000);
    el.addEventListener(name, () => { clearTimeout(late); done(); }, { once: true });
    el.addEventListener('error', () => { clearTimeout(late); fail(new Error('video')); }, { once: true });
    act?.();
  });
  const out: string[] = [];
  try {
    await once('loadeddata');
    const scale = Math.min(1, most / Math.max(el.videoWidth, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(el.videoWidth * scale); canvas.height = Math.round(el.videoHeight * scale);
    for (let i = 0; i < times.length; i++) {
      const to = Math.max(0.01, Math.min(times[i], (el.duration || times[i]) - 0.05));
      if (Math.abs(el.currentTime - to) > 0.001) await once('seeked', () => { el.currentTime = to; });
      canvas.getContext('2d')!.drawImage(el, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.88));
      if (!blob) throw new Error('picture');
      const url = URL.createObjectURL(blob); out.push(url); each?.(url, i);
    }
  } finally { el.removeAttribute('src'); el.load(); }
  return out;
}
