// @names as people write them, and how to look one up.
/** A name in an ilike: _ % and * stand for themselves there, not for any letter. */
export const likeName = (v) => encodeURIComponent(String(v).replace(/[\\%_*]/g, '\\$&'));
/** The @names in some words, in small letters (a full stop after one isn't part of it: names end in a letter or a number). */
export const mentionsOf = (words) => [...new Set([...String(words || '').matchAll(/@([A-Za-z0-9._]{1,30})/g)].map((m) => m[1].toLowerCase().replace(/[._]+$/, '')).filter(Boolean))].slice(0, 10);
