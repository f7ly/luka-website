// Something has to be seen now (a page that stands over everything was opened from outside): the opening gives way.
const heard = new Set<() => void>();
export const onSkipOpening = (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; };
export const skipOpening = () => heard.forEach((f) => f());
