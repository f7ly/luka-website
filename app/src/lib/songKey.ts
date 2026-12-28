// A song kept private is opened by its link, which carries a code. Whatever is asked about that song after goes with it.
const keys = new Map<number, string>();
export const keepKey = (id: number, k: string) => { if (id && k) keys.set(id, k); };
export const keyOf = (id: number) => keys.get(id) || '';
const ABOUT = /^\/api\/app\/(?:s\/(?:track|comments|reposts)|likes|tracks|x\/later)\/(\d+)(?:\/reactions?)?$/;
export function withKey(path: string) { if (!keys.size) return path; const k = keys.get(Number(path.match(ABOUT)?.[1]) || 0); return k ? path + '?k=' + encodeURIComponent(k) : path; }
