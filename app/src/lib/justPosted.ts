// What you've just posted is on this phone already: until the app closes it's shown from here, not fetched back.
const here = new Map<string, string>();
export const keepPosted = (url?: string | null, file?: string | null) => { if (url && file && /^(file|blob|data):/.test(file)) here.set(url, file); };
export const posted = (url: string) => here.get(url) || url;
export const isPosted = (url: string) => here.has(url);
/** The file is gone after all: the one on the server from now on. */
export const dropPosted = (url: string) => { here.delete(url); };
