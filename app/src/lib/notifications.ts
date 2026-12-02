// New-release alerts. Asks once, sends the phone's push token to the server, opens a song when tapped.
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from './api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function registerForAlerts(token: string | null) {
  if (!Device.isDevice) return;
  // Ask first, so the switch shows under the app in the iPhone's Settings even before alerts are wired up.
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return;
  const projectId = (Constants.expoConfig?.extra as any)?.eas?.projectId;
  if (!projectId) return; // The token needs the app linked to an Expo account (see app/README.md).
  const push = await Notifications.getExpoPushTokenAsync({ projectId });
  await api('/api/app/push-token', { method: 'POST', body: { token: push.data, platform: Platform.OS }, token });
}

export function onAlertOpened(handler: (itemId: number) => void) {
  const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
    const itemId = Number((response.notification.request.content.data as any)?.itemId);
    if (itemId) handler(itemId);
  });
  return () => subscription.remove();
}
