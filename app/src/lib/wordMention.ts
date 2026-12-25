// Naming someone in words: an @ at the end, and what's written after it.
/** What's written after the last @ (nothing yet: ''), or null when nobody is being named. */
export const mentioning = (text: string): string | null => { const m = /(?:^|\s)@([A-Za-z0-9._]{0,30})$/.exec(text); return m ? m[1] : null; };
/** The name picked goes in its place, with room after it. */
export const withMention = (text: string, username: string) => text.replace(/@[A-Za-z0-9._]{0,30}$/, '') + '@' + username + ' ';
