// The rest of what the iPhone lists under the app (like Spotify): tracking, Bluetooth, nearby speakers.
// Asked one after another, once, after the notifications question.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { requestTrackingPermissionsAsync } from 'expo-tracking-transparency';
import { Platform } from 'react-native';
import { askBluetooth, askLocalNetwork } from '../../modules/luka-device';

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export async function askDeviceAccessOnce() {
  if (Platform.OS !== 'ios') return;
  if (await AsyncStorage.getItem('luka.deviceAccess')) return;
  // Let the notifications question be answered first; two system questions at once lose one.
  for (let i = 0; i < 90; i++) {
    const { status } = await Notifications.getPermissionsAsync().catch(() => ({ status: 'granted' as const }));
    if (status !== 'undetermined') break;
    await wait(1000);
  }
  await wait(800);
  await AsyncStorage.setItem('luka.deviceAccess', '1');
  await requestTrackingPermissionsAsync().catch(() => {});
  await wait(600);
  askBluetooth();
  await wait(2500);
  askLocalNetwork();
}
