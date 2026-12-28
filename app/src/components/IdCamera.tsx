// Taking the front of an ID: the screen is the camera, dark but for the frame the card goes in.
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, useWindowDimensions, View } from 'react-native';
import { cutToFrame, type IdPhoto } from '../lib/idPhoto';
import { useSettings } from '../lib/settings';
import { Icon, Press, T } from './ui';
import { Head } from './VerifyParts';
import { toast } from './WaveSheets';

export function IdCamera({ onPhoto, onClose }: { onPhoto: (p: IdPhoto) => void; onClose: () => void }) {
  const { t } = useSettings(); const { width: W, height: H } = useWindowDimensions(); const { CameraView, useCameraPermissions } = require('expo-camera'); const [may, ask] = useCameraPermissions();
  const camera = useRef<any>(null); const [busy, setBusy] = useState(false); const gone = useRef(false);
  const width = Math.min(W - 36, 460); const frame = { x: (W - width) / 2, y: Math.round(H * 0.3427), width, height: Math.round((width * 231) / 357) };
  const shoot = async () => {
    if (busy) return; setBusy(true);
    try { const p = await camera.current?.takePictureAsync({ quality: 0.95, exif: false }); if (!p?.uri) throw new Error(); const cut = await cutToFrame(p.uri, { width: W, height: H }, frame); if (!gone.current) onPhoto(cut); } catch { if (!gone.current) toast(t('somethingWrong')); } finally { setBusy(false); }
  };
  const close = () => { gone.current = true; onClose(); };
  if (!may) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!may.granted) return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Head close light onBack={close} />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 30, paddingBottom: 90 }}>
        <Icon name="w-camera" size={48} color="#fff" /><T weight="bold" size={18} style={{ color: '#fff', textAlign: 'center' }}>{t('cameraForId')}</T>
        <Press onPress={() => (may.canAskAgain ? ask() : Linking.openSettings())} style={{ height: 48, paddingHorizontal: 24, borderRadius: 16, backgroundColor: '#fff', justifyContent: 'center' }}><T weight="semi" size={16} style={{ color: '#000' }}>{t(may.canAskAgain ? 'continue' : 'openSettings')}</T></Press>
      </View>
    </View>
  );
  const far = 1400;
  return (
    <View style={{ flex: 1, backgroundColor: '#000', overflow: 'hidden' }}>
      <CameraView ref={camera} style={{ position: 'absolute', left: 0, top: 0, width: W, height: H }} facing="back" mode="picture" />
      <View pointerEvents="none" style={{ position: 'absolute', left: frame.x - far, top: frame.y - far, width: frame.width + 2 * far, height: frame.height + 2 * far, borderWidth: far, borderRadius: far + 24, borderColor: 'rgba(0,0,0,0.72)' }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: frame.x, top: frame.y, width: frame.width, height: frame.height, borderRadius: 24, borderWidth: 3, borderColor: '#fff' }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 20, right: 20, top: H * 0.176, alignItems: 'center' }}>
        <T weight="bold" size={24} style={{ color: '#fff', textAlign: 'center' }}>{t('idFront')}</T><T size={16} style={{ color: '#c9cbd1', marginTop: 8, textAlign: 'center' }}>{t('idMayCover')}</T>
      </View>
      <Head close light onBack={close} />
      <Press haptic onPress={shoot} disabled={busy} scaleTo={0.93} accessibilityLabel={t('takePhoto2')} style={{ position: 'absolute', top: Math.min(H * 0.8286, H - 96), alignSelf: 'center', width: 77, height: 77, borderRadius: 39, borderWidth: 4, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 61, height: 61, borderRadius: 31, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>{busy ? <ActivityIndicator color="#000" /> : null}</View></Press>
    </View>
  );
}
