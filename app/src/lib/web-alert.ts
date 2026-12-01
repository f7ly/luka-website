// On the web, React Native's Alert does nothing. In the Studio preview it uses the browser's boxes instead.
import { Alert, Platform } from 'react-native';

type Button = { text?: string; style?: string; onPress?: () => void };

if (Platform.OS === 'web' && typeof window !== 'undefined') {
  (Alert as any).alert = (title: string, message?: string, buttons?: Button[]) => {
    const text = [title, message].filter(Boolean).join('\n\n');
    const actions = (buttons || []).filter((b) => b.style !== 'cancel');
    if (!actions.length) { window.alert(text); return; }
    if (actions.length === 1) { if (window.confirm(text)) actions[0].onPress?.(); return; }
    const list = actions.map((b, i) => `${i + 1}. ${b.text}`).join('\n');
    const answer = Number(window.prompt(`${text}\n\n${list}`, '1'));
    actions[answer - 1]?.onPress?.();
  };
}
