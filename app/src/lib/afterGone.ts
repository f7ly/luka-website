// What a tap in a window over the page does next, once that window is really gone. On the iPhone, something opened while
// one is still closing (Photos, another sheet) closes with it, and the empty window stays over the page: nothing can be tapped.
export function afterGone(longest = 600) {
  let next: (() => void) | null = null; let clock: ReturnType<typeof setTimeout> | null = null;
  const go = () => { if (clock) clearTimeout(clock); clock = null; const f = next; next = null; f?.(); };
  return {
    /** What comes after. */ then: (f: (() => void) | null) => { next = f; },
    /** It started closing: `now` where nothing has to be waited for; else when `gone` is told (or after a moment, if it never is). */
    closing: (now: boolean) => { if (now) go(); else { if (clock) clearTimeout(clock); clock = setTimeout(go, longest); } },
    gone: go,
  };
}
