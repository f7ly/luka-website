// The comments someone doesn't want under their waves: their own words, and spam. Whoever wrote one still sees it.
export function filteredBy(conf) {
  const words = (conf?.filter_words || []).map((x) => String(x).toLowerCase()).filter(Boolean); const spam = conf?.filter_spam !== false;
  return (body) => { const said = String(body || ''); const low = said.toLowerCase(); return words.some((x) => low.includes(x)) || (spam && (/(https?:\/\/|www\.|\.com\b|t\.me\/)/i.test(said) || /(.)\1{9,}/.test(said))); };
}
