// Something sent to another app: the app itself, or its page on the web where it isn't on the phone. It always leads somewhere.
import { Linking, Share } from 'react-native';
const first = async (urls: string[], words: string) => {
  for (const url of urls) { try { await Linking.openURL(url); return true; } catch { /* the next one */ } }
  return Share.share({ message: words }).then((r) => (r as any)?.action !== 'dismissedAction', () => false);
};
export const toWhatsApp = (words: string) => first([`whatsapp://send?text=${encodeURIComponent(words)}`, `https://wa.me/?text=${encodeURIComponent(words)}`], words);
export const toTelegram = (words: string) => first([`tg://msg?text=${encodeURIComponent(words)}`, `https://t.me/share/url?url=${encodeURIComponent(words.split('\n').at(-1) || '')}&text=${encodeURIComponent(words.split('\n').slice(0, -1).join('\n'))}`], words);
export const toMessages = (words: string) => first([`sms:&body=${encodeURIComponent(words)}`], words);
