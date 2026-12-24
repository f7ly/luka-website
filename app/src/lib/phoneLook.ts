// The phone's own light/dark, kept right the whole time. React Native drops the change when it happens while the app is away,
// and goes on answering with the old one: so on coming back the phone is asked afresh. When someone picked a look of their
// own, the phone's own parts (keyboard, menus, questions) are told to wear it too.
export type Look = 'light' | 'dark';
type Phone = {
  getColorScheme(): Look | null | undefined | string;
  setColorScheme?(look: any): void;
  addChangeListener(f: (now: { colorScheme: any }) => void): { remove(): void };
};

export function followPhone(phone: Phone, onLook: (look: Look) => void) {
  let picked = false; let off = false;
  let known: Look = phone.getColorScheme() === 'light' ? 'light' : 'dark';
  const said = (v: unknown) => { if (picked || off || (v !== 'light' && v !== 'dark') || v === known) return; known = v; onLook(v); };
  const read = () => said(phone.getColorScheme());
  const sub = phone.addChangeListener(({ colorScheme }) => said(colorScheme));
  return {
    look: () => known,
    /** The look chosen in Settings: one of its own, or the phone's. */
    pick(choice: 'system' | Look) {
      if (!phone.setColorScheme) return;
      if (choice !== 'system') { picked = true; phone.setColorScheme(choice); return; }
      if (!picked) return;
      picked = false; phone.setColorScheme('auto'); setTimeout(read, 120);
    },
    /** The app is in front again. Holding the look it has and letting go makes the phone say its own, if it's another. */
    back() {
      if (!phone.setColorScheme) { read(); return; }
      if (picked) return;
      phone.setColorScheme(known);
      setTimeout(() => { if (picked || off) return; phone.setColorScheme!('auto'); setTimeout(read, 120); }, 50);
    },
    stop() { off = true; sub.remove(); },
  };
}
