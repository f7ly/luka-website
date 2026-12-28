// What's sent, in Arabic and English. The owner can change each one from the dashboard; what's here is what they start as.
export const WORDS = {
  code: { needs: 'code', ar: '*{code}* هو رمز الدخول إلى LuKaWaves.\nلا تعطه لأحد. ينتهي خلال 5 دقائق.', en: '*{code}* is your LuKaWaves code.\nDon’t share it. It expires in 5 minutes.' },
  ticket_new: { needs: 'number', ar: 'وصلتنا تذكرتك رقم {number} في LuKaWaves، وبنرد عليك قريب.', en: 'We got your ticket {number} on LuKaWaves and will reply soon.' },
  ticket_reply: { needs: 'number', ar: 'فيه رد جديد على تذكرتك رقم {number}. افتح LuKaWaves وشوفه.', en: 'There’s a new reply on your ticket {number}. Open LuKaWaves to see it.' },
  ticket_state: { needs: 'number', ar: 'تحدثت حالة تذكرتك رقم {number}: {state}.', en: 'Your ticket {number} is now: {state}.' },
};
export const MOST_WORDS = 600;
/** What's wrong with one the owner wrote, or ''. */
export const wrongWords = (kind, lang, text) => (!WORDS[kind] || !['ar', 'en'].includes(lang) ? 'kind' : !String(text).trim() ? 'empty' : String(text).length > MOST_WORDS ? 'long' : !String(text).includes('{' + WORDS[kind].needs + '}') ? 'needs' : '');
export const fill = (text, values) => String(text).replace(/\{(\w+)\}/g, (all, k) => (values?.[k] === undefined ? '' : String(values[k]).slice(0, 80)));
