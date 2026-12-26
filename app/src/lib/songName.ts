// A song's name where it's written big. Channels write more in it than the name: the singer (who's right under it), the kind of
// song it is, "most requested", hashtags, and the whole thing again in the other language. Here it's the song's own name, in the
// app's language. A name with nothing of that in it is left as it was.
const BREAK = /\s*(?:\.{3,}|…)\s*|\s+[-–—]\s+/;
const KIND = '(?:ا?غاني|خليجي|عراقي|ليبي|سوري|مصري|مغربي|يمني|ريمكس|احزان|طرب)[هة]?(?:\\s+[^\\s,.،]+){0,2}';
const EXTRA = new RegExp('^(?:' + KIND + '|(?:مطلوب|تعديل|مكس|ميكس)(?:\\s+\\S+){0,3}|(?:#\\S+\\s*)+)\\s*[.,،]?$');
const LEAD = new RegExp('^' + KIND + '\\s+[,.،]\\s+(?=\\S)');
const YEAR = /^\(?\d{4}\)?$/;
const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ـ/g, '');
const arabic = (s: string) => /[\u0600-\u06ff]/.test(s);

export function songName(title: string, artist: string, lang: string): string {
  const singers = [artist, ...artist.split(/\s*[|/]\s*|\s+[lI-]\s+/)].map(flat).filter((x) => x.length > 2);
  const own = title.split(/\s*[|｜]+\s*/).filter((x) => x.trim()).map((side) => {
    const parts = side.replace(LEAD, '').replace(/(?:\s*,?\s*#\S+)+\s*$/, '').split(BREAK).filter((x) => x.trim());
    const sung = parts.some((x) => singers.includes(flat(x)));
    // (With the singer gone, a year on its own says nothing either.)
    const left = parts.map((x) => x.trim()).filter((x) => !singers.includes(flat(x)) && !EXTRA.test(x) && !(sung && YEAR.test(x)));
    return left.length === parts.length && parts.join('').length === side.split(BREAK).filter((x) => x.trim()).join('').length ? side.trim() : left.join(' - ');
  }).filter((x, _, all) => x && !(all.length > 1 && YEAR.test(x)));
  if (!own.length) return title;
  // The same name in both languages: the app's. (Sides all in one language are all part of the name.)
  const mine = own.filter((x) => arabic(x) === (lang === 'ar'));
  return (mine.length ? mine : own).join(' - ').replace(/\s+[.,،-]$/, '') || title;
}
