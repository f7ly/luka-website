import { Alert, Platform } from 'react-native';

/** Asks before something that can't be undone. (The browser has no Alert: its own question is used there.) */
export const ask = (title: string, hint: string, yes: string, no: string) => new Promise<boolean>((done) => {
  if (Platform.OS === 'web') { done(Boolean((globalThis as any).confirm?.([title, hint].filter(Boolean).join('\n')))); return; }
  Alert.alert(title, hint || undefined, [{ text: no, style: 'cancel', onPress: () => done(false) }, { text: yes, style: 'destructive', onPress: () => done(true) }], { cancelable: true, onDismiss: () => done(false) });
});
