// Where voice notes are made clear (see lib/voiceClean): a page nobody sees, there only while voices are being sent.
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import { API_BASE } from '../lib/api';
import { room } from '../lib/voiceClean';

const WebView = RNWebView as any;
/** The page it's done in: there only while voices are being sent. */
export function VoiceRoom() {
  const [on, setOn] = useState(room.wanted); const web = useRef<any>(null); const page = API_BASE + '/assets/voice/index.html';
  useEffect(() => room.watch(setOn), []);
  useEffect(() => {
    if (!on) return;
    const shut = room.open(Platform.OS === 'web' ? (id, file) => web.current?.contentWindow?.postMessage({ clean: id, file }, window.location.origin) : (id, file) => web.current?.injectJavaScript(`window.clean(${id},${JSON.stringify(file)});true;`));
    const hear = (e: any) => { if (e.origin === window.location.origin && e.data?.voice) room.hears(e.data.voice); };
    if (Platform.OS === 'web') window.addEventListener('message', hear);
    return () => { shut(); if (Platform.OS === 'web') window.removeEventListener('message', hear); };
  }, [on]);
  if (!on) return null;
  const Frame = 'iframe' as any; const gone = room.gone;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', width: 1, height: 1, left: 0, top: 0, opacity: 0.01, overflow: 'hidden' }}>
      {Platform.OS === 'web' ? <Frame ref={web} src={window.location.origin + '/assets/voice/index.html'} title="" tabIndex={-1} style={{ width: 1, height: 1, border: 0 }} />
        : <WebView ref={web} source={{ uri: page }} originWhitelist={[API_BASE]} javaScriptEnabled domStorageEnabled onMessage={(e: any) => { try { room.hears(JSON.parse(e.nativeEvent.data)); } catch { /* not ours */ } }} onError={gone} onHttpError={gone} onContentProcessDidTerminate={gone} onRenderProcessGone={gone} />}
    </View>
  );
}
