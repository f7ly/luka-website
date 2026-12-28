/**
 * The links in the artist form, however they were pasted: with or without https,
 * an @name, a bare channel id, hidden direction marks from an Arabic keyboard, several with
 * commas between them, or in the wrong box. Each one goes to the box it belongs to.
 */
const HIDDEN = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
const YOUTUBE = /^https:\/\/((www|m|music)\.)?youtube\.com\/./i;
const MUSIC = /(open\.spotify\.com\/(intl-[a-z]{2}\/)?artist\/[A-Za-z0-9]{22})|(music\.apple\.com\/.*artist\/.*\d{4,})|(deezer\.com\/([a-z]{2}\/)?artist\/\d+)/;

function fullLink(word) {
  if (/^@[^\s/@]{2,}$/.test(word)) return 'https://www.youtube.com/' + word;
  if (/^UC[\w-]{22}$/.test(word)) return 'https://www.youtube.com/channel/' + word;
  const video = word.match(/^(?:https?:\/\/)?(?:www\.)?youtu\.be\/([\w-]{11})(?:[?&#/]|$)/i); // a video's link stands for its channel
  if (video) return 'https://www.youtube.com/watch?v=' + video[1];
  if (/^http:\/\//i.test(word)) return word.replace(/^http/i, 'https');
  if (/^((www|m|music)\.)?youtube\.com\/|^(open\.spotify|music\.apple|(www\.)?deezer)\.com\//i.test(word)) return 'https://' + word;
  return word.replace(/^https/i, 'https');
}
const words = (text) => String(text || '').replace(HIDDEN, ' ').split(/[\s,،؛]+/).filter(Boolean).map(fullLink);

/** { channel, topic, music, bad }: links per box, and the first one that could not be read. */
export function sortArtistLinks({ channel_url, topic_url, spotify_url }) {
  const out = { channel: [], topic: [], music: [], bad: '' };
  for (const [box, text] of [['channel', channel_url], ['topic', topic_url], ['music', spotify_url]]) {
    for (const link of words(text)) {
      const to = MUSIC.test(link) ? 'music' : YOUTUBE.test(link) ? (box === 'music' ? 'channel' : box) : '';
      if (!to) out.bad ||= box;
      else if (!out[to].includes(link)) out[to].push(link);
    }
  }
  return out;
}
