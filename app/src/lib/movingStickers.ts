// Stickers that move: the app's own (public/assets/stickers, each with the emoji it is), and GIFs looked for on the server.
import { API_BASE, api } from './api';
import { EMOJI_GROUPS } from './emojis';

export type Pic = { u: string; w: number; h: number };
/** `s`: its small picture, for the list. */ export type WebPic = Pic & { s: string };
/** The emoji of each, and its file. */
const ALL = '😂:1f602 🤣:1f923 😭:1f62d 😍:1f60d 🥰:1f970 😘:1f618 🤩:1f929 😎:1f60e 🥹:1f979 🥲:1f972 😊:1f60a 😇:1f607 😉:1f609 😜:1f61c 🤪:1f92a 😝:1f61d 🤑:1f911 🤗:1f917 🤭:1f92d 🤫:1f92b 🤔:1f914 🫡:1fae1 🤐:1f910 🤨:1f928 😐:1f610 😑:1f611 😶:1f636 😏:1f60f 😒:1f612 🙄:1f644 😬:1f62c 😌:1f60c 😔:1f614 😴:1f634 😷:1f637 🤒:1f912 🤢:1f922 🤮:1f92e 🥵:1f975 🥶:1f976 🥴:1f974 😵:1f635 🤯:1f92f 🤠:1f920 🥳:1f973 🥸:1f978 🤓:1f913 🧐:1f9d0 😕:1f615 😟:1f61f 😮:1f62e 😲:1f632 😳:1f633 🥺:1f97a 😨:1f628 😰:1f630 😱:1f631 😤:1f624 😡:1f621 🤬:1f92c 😈:1f608 💀:1f480 💩:1f4a9 🤡:1f921 👻:1f47b 👽:1f47d 🤖:1f916 🙈:1f648 🙉:1f649 🙊:1f64a ❤️:2764_fe0f 🧡:1f9e1 💛:1f49b 💚:1f49a 💙:1f499 💜:1f49c 🖤:1f5a4 🤍:1f90d 💖:1f496 💓:1f493 💞:1f49e 💘:1f498 💔:1f494 ❤️‍🔥:2764_fe0f_200d_1f525 💋:1f48b 💯:1f4af 💥:1f4a5 💫:1f4ab 👍:1f44d 👎:1f44e 👏:1f44f 🙌:1f64c 🙏:1f64f 💪:1f4aa 🤘:1f918 👋:1f44b ✌️:270c_fe0f 🤞:1f91e 🫶:1faf6 🤝:1f91d 🔥:1f525 ✨:2728 🌟:1f31f ⚡:26a1 🌈:1f308 🎉:1f389 🎊:1f38a 🎂:1f382 🎁:1f381 🎈:1f388 🏆:1f3c6 🥇:1f947 👑:1f451 🚀:1f680 🚗:1f697 🏎️:1f3ce_fe0f 🐎:1f40e 🦋:1f98b 🐢:1f422 🦄:1f984 🐕:1f415 🦕:1f995 🌹:1f339 🥀:1f940 🌲:1f332 🍿:1f37f ☕:2615 💸:1f4b8 🚨:1f6a8 🔔:1f514 🎶:1f3b6 ⚽:26bd 👀:1f440 👿:1f47f 😻:1f63b 🫠:1fae0 🫣:1fae3 🫢:1fae2 👾:1f47e 🌞:1f31e 💣:1f4a3 🎯:1f3af';
export const MOVING: { e: string; u: string }[] = ALL.split(' ').map((x) => { const at = x.lastIndexOf(':'); return { e: x.slice(0, at), u: 's/' + x.slice(at + 1) }; });
const byName = new Map(MOVING.map((x) => [x.u, x.e]));
export const emojiOf = (u: string) => byName.get(u) || '';
/** Where a picture is. */
export const pictureUri = (u: string) => (u.startsWith('s/') ? `${API_BASE}/assets/stickers/${u.slice(2)}.webp` : u);

/** Emoji by a word in either language. */
export function findEmoji(term: string) {
  const q = term.trim().toLowerCase(); if (!q) return [];
  return EMOJI_GROUPS.flatMap((g) => g.emoji.filter((e, i) => e === q || g.names[i].includes(q) || g.namesAr[i].includes(q))).slice(0, 160);
}
/** A list in rows of `n`. */
export const inRows = <X>(list: X[], n: number): X[][] => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

export type Found = { on: boolean; items: WebPic[]; next: number; failed?: boolean };
export const lookFor = (kind: 'gifs' | 'stickers', q: string, page: number, token: string | null) => api<Found>(`/api/app/w/moving?kind=${kind}&page=${page}${q ? '&q=' + encodeURIComponent(q) : ''}`, { token });
