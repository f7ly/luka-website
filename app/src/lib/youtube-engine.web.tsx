// The web preview version: YouTube's own player in a tiny hidden frame.
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { YouTubeEvents, YouTubeHandle } from './youtube-engine.types';

let apiReady: Promise<void> | null = null;
function loadApi() {
  const w = window as any;
  if (w.YT?.Player) return Promise.resolve();
  if (!apiReady) {
    apiReady = new Promise((resolve) => {
      const previous = w.onYouTubeIframeAPIReady;
      w.onYouTubeIframeAPIReady = () => { previous?.(); resolve(); };
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    });
  }
  return apiReady;
}

export const YouTubeEngine = forwardRef<YouTubeHandle, YouTubeEvents>(function YouTubeEngine(events, ref) {
  const handlers = useRef(events);
  handlers.current = events;
  const player = useRef<any>(null);
  const ready = useRef<Promise<any> | null>(null);
  const timer = useRef<any>(null);

  useEffect(() => {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none;overflow:hidden';
    const box = document.createElement('div');
    host.appendChild(box);
    document.body.appendChild(host);
    const tick = () => { const p = player.current; if (p?.getCurrentTime) handlers.current.onTime(p.getCurrentTime() || 0, p.getDuration() || 0); };
    ready.current = loadApi().then(() => new Promise((resolve) => {
      const w = window as any;
      player.current = new w.YT.Player(box, {
        width: 200, height: 200,
        playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0, fs: 0, iv_load_policy: 3 },
        events: {
          onReady: () => resolve(player.current),
          onStateChange: (e: any) => {
            if (e.data === 0) handlers.current.onEnded();
            handlers.current.onState({ playing: e.data === 1, buffering: e.data === 3 });
            clearInterval(timer.current);
            if (e.data === 1) timer.current = setInterval(tick, 500);
            tick();
          },
          onError: () => handlers.current.onError(),
        },
      });
    }));
    return () => { clearInterval(timer.current); try { player.current?.destroy(); } catch { /* gone */ } host.remove(); };
  }, []);

  const when = (fn: (p: any) => void) => { ready.current?.then(fn); };
  useImperativeHandle(ref, () => ({
    load: (id, auto) => when((p) => (auto ? p.loadVideoById(id) : p.cueVideoById(id))),
    play: () => when((p) => p.playVideo()),
    pause: () => when((p) => p.pauseVideo()),
    seek: (s) => when((p) => { p.seekTo(s, true); }),
    stop: () => when((p) => p.stopVideo()),
  }), []);

  return null;
});
