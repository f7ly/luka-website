// The Inbox's picture, moving: drawn in a small page of its own that comes with the app (nothing is asked of the network but
// people's pictures, for the silk's colours).
import { useEffect, useMemo, useRef, useState } from 'react';
import { PixelRatio, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import { SEA_CODE } from '../lib/seaPage';
import type { Look } from '../lib/seaWaves';

export type SeaProps = { look: Look; light: boolean; width: number; playing: boolean; /** Whose colours the silk takes. */ pictures: string[]; /** The colours it had last. */ colours?: string[]; onColours: (seven: string[]) => void; /** It's drawing (or it can't: the still one stays). */ onReady: (ok: boolean) => void };
const WebView = RNWebView as any;
const HOME = 'https://app.lukahere.com/';
export function SeaView({ look, light, width, playing, pictures, colours, onColours, onReady }: SeaProps) {
  const ref = useRef<any>(null); const [up, setUp] = useState(false); const first = useRef({ colours, playing }); const now = useRef(playing); now.current = playing;
  const html = useMemo(() => {
    const px = Math.round(393 * Math.min(3, Math.max(2, (PixelRatio.get() * width) / 393)));
    return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no"><style>html,body{margin:0;background:transparent;overflow:hidden}canvas{display:block;width:100vw;height:calc(100vw*300/393)}</style><canvas id="c" width="${px}" height="${Math.round((px * 300) / 393)}"></canvas><script>const say=(m)=>window.ReactNativeWebView.postMessage(JSON.stringify(m));${SEA_CODE};var sea=startSea(document.getElementById('c'),${JSON.stringify(look)},${light},()=>say({ready:true}),(c)=>say({colours:c}));if(!sea)say({ready:false});else{${first.current.colours ? `sea.colours(${JSON.stringify(first.current.colours)},true);` : ''}}</script>`;
  }, [look, light, width]);
  const run = (js: string) => ref.current?.injectJavaScript(`window.sea&&(${js});true;`);
  useEffect(() => { if (up) run(`sea.play(${playing})`); }, [up, playing]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = pictures.join(' ');
  useEffect(() => { if (up && look === 'silk' && all) run(`sea.faces(${JSON.stringify(all.split(' '))})`); }, [up, all, look]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View pointerEvents="none" style={{ width, height: (width * 300) / 393 }}>
      <WebView ref={ref} source={{ html, baseUrl: HOME }} originWhitelist={['*']} scrollEnabled={false} bounces={false} overScrollMode="never" setBuiltInZoomControls={false} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} javaScriptEnabled cacheEnabled={false} incognito style={{ flex: 1, backgroundColor: 'transparent' }}
        onMessage={(e: any) => { try { const m = JSON.parse(e.nativeEvent.data); if (m.colours) onColours(m.colours); if (m.ready !== undefined) { setUp(m.ready); onReady(m.ready); } } catch { /* not ours */ } }}
        onError={() => onReady(false)} onContentProcessDidTerminate={() => { setUp(false); onReady(false); }} onRenderProcessGone={() => { setUp(false); onReady(false); }} />
    </View>
  );
}
