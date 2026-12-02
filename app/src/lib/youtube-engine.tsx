// Plays YouTube tracks on iPhone through a tiny hidden YouTube player, like the website does.
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { AppState, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';

const WebView = RNWebView as any;
import type { YouTubeEvents, YouTubeHandle } from './youtube-engine.types';

const PAGE = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;background:#000}#p{width:200px;height:200px}</style></head><body><div id="p"></div>
<script>
var player=null,ready=false,pending=null,timer=null,wantPlay=false,retry=null;
// iOS pauses web media while the app changes state. Ask again a few times, a little later each time:
// the first tries can be refused during the switch, a later one goes through.
function resume(){
  clearTimeout(retry);var waits=[250,500,900,1500,2500,4000],i=0;
  (function go(){
    if(!wantPlay||!player)return;
    if(player.getPlayerState&&player.getPlayerState()===1)return;
    player.playVideo();
    if(i<waits.length)retry=setTimeout(go,waits[i++]);
  })();
}
window.lukaBack=function(){if(wantPlay)resume()};
function send(m){window.ReactNativeWebView.postMessage(JSON.stringify(m))}
function tick(){if(!player||!player.getCurrentTime)return;send({t:'time',p:player.getCurrentTime()||0,d:player.getDuration()||0})}
window.onYouTubeIframeAPIReady=function(){
  player=new YT.Player('p',{width:200,height:200,playerVars:{playsinline:1,controls:0,disablekb:1,rel:0,fs:0,iv_load_policy:3},
    events:{
      onReady:function(){ready=true;if(pending){run(pending);pending=null}},
      onStateChange:function(e){
        var s=e.data;
        if(s===0){wantPlay=false;send({t:'ended'})}
        // iOS pauses web media when the app goes to the background; if the listener did not pause, carry on.
        if(s===2&&wantPlay){clearTimeout(retry);retry=setTimeout(resume,250);return}
        if(s===1)clearTimeout(retry);
        send({t:'state',playing:s===1,buffering:s===3});
        clearInterval(timer);if(s===1){timer=setInterval(tick,500)}tick();
      },
      onError:function(){send({t:'error'})}
    }});
};
function run(c){
  if(!ready){pending=c;return}
  if(c.a==='load'){wantPlay=!!c.auto;c.auto?player.loadVideoById(c.id):player.cueVideoById(c.id)}
  if(c.a==='play'){wantPlay=true;player.playVideo()}
  if(c.a==='pause'){wantPlay=false;clearTimeout(retry);player.pauseVideo()}
  if(c.a==='seek'){player.seekTo(c.s,true);tick()}
  if(c.a==='stop'){wantPlay=false;clearTimeout(retry);player.stopVideo()}
}
window.luka=run;
</script><script src="https://www.youtube.com/iframe_api"></script></body></html>`;

// Runs in the page and inside YouTube's frame before anything loads: the page always looks visible,
// so the player does not stop itself when the app goes to the background or the screen locks.
const KEEP_VISIBLE = `(function(){
  try{
    Object.defineProperty(document,'hidden',{configurable:true,get:function(){return false}});
    Object.defineProperty(document,'visibilityState',{configurable:true,get:function(){return 'visible'}});
    Object.defineProperty(document,'webkitHidden',{configurable:true,get:function(){return false}});
    var stop=function(e){e.stopImmediatePropagation()};
    ['visibilitychange','webkitvisibilitychange','pagehide','blur','freeze'].forEach(function(n){window.addEventListener(n,stop,true);document.addEventListener(n,stop,true)});
  }catch(e){}
})();true;`;

export const YouTubeEngine = forwardRef<YouTubeHandle, YouTubeEvents>(function YouTubeEngine(events, ref) {
  const web = useRef<any>(null);
  const handlers = useRef(events);
  handlers.current = events;
  const run = (command: object) => web.current?.injectJavaScript(`window.luka(${JSON.stringify(command)});true;`);

  // Back on screen: if the sound was meant to be playing and got stopped, carry on.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') web.current?.injectJavaScript('window.lukaBack&&window.lukaBack();true;');
    });
    return () => sub.remove();
  }, []);

  useImperativeHandle(ref, () => ({
    load: (id, auto) => run({ a: 'load', id, auto }),
    play: () => run({ a: 'play' }),
    pause: () => run({ a: 'pause' }),
    seek: (s) => run({ a: 'seek', s }),
    stop: () => run({ a: 'stop' }),
  }), []);

  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: 2, height: 2, opacity: 0.01, overflow: 'hidden', left: 0, top: 0 }}>
      <WebView
        ref={web}
        source={{ html: PAGE, baseUrl: 'https://lukahere.com' }}
        originWhitelist={['*']}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsPictureInPictureMediaPlayback={false}
        allowsAirPlayForMediaPlayback
        injectedJavaScriptBeforeContentLoaded={KEEP_VISIBLE}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly={false}
        injectedJavaScriptForMainFrameOnly={false}
        javaScriptEnabled
        style={{ width: 200, height: 200, backgroundColor: 'transparent' }}
        onMessage={(event: any) => {
          let m: any;
          try { m = JSON.parse(event.nativeEvent.data); } catch { return; }
          if (m.t === 'state') handlers.current.onState({ playing: m.playing, buffering: m.buffering });
          if (m.t === 'time') handlers.current.onTime(m.p, m.d);
          if (m.t === 'ended') handlers.current.onEnded();
          if (m.t === 'error') handlers.current.onError();
        }}
      />
    </View>
  );
});
