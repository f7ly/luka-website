// Changing the whole app's colours without a flash: ThemeFade holds a picture of the screen over it for a moment, the
// colours change underneath, and the picture fades away. With nothing to hold it, they just change.
type Fade = (change: () => void) => void;
let fade: Fade | null = null;
export const onFade = (f: Fade) => { fade = f; return () => { if (fade === f) fade = null; }; };
export const smoothly: Fade = (change) => (fade ? fade(change) : change());
