// What's sent, in Arabic and English. The owner can change each one from the dashboard; what's here is what they start as.
export const WORDS = {
  code: { needs: 'code', ar: '*{code}* رمز دخولك إلى LuKaWaves\n\nصالح لمدة 5 دقائق.\nلا تعطِ الرمز لأي أحد، وفريقنا ما يطلبه منك أبداً.', en: '*{code}* is your LuKaWaves sign-in code\n\nIt’s good for 5 minutes.\nDon’t give it to anyone. Our team will never ask for it.' },
  ticket_new: { needs: 'number', ar: '*وصلتنا تذكرتك رقم {number}*\n\nفريق LuKaWaves بيراجعها ويرد عليك، وبنرسل لك هنا أول ما يوصل الرد.', en: '*We got your ticket #{number}*\n\nThe LuKaWaves team will look at it, and we’ll message you here when there’s a reply.' },
  ticket_reply: { needs: 'number', ar: '*رد جديد على تذكرتك رقم {number}*\n\nفريق LuKaWaves رد عليك. افتح التذكرة في التطبيق عشان تقرأ الرد وتكمل المحادثة.', en: '*New reply on your ticket #{number}*\n\nThe LuKaWaves team replied. Open the ticket in the app to read it and answer.' },
  ticket_in_progress: { needs: 'number', ar: '*تذكرتك رقم {number} قيد المعالجة*\n\nفريق LuKaWaves يشتغل عليها الحين، وبنبلغك بأي جديد.', en: '*We’re working on your ticket #{number}*\n\nThe LuKaWaves team is on it, and we’ll let you know what’s new.' },
  ticket_closed: { needs: 'number', ar: '*تم إغلاق تذكرتك رقم {number}*\n\nنتمنى إن موضوعك انحل. إذا احتجت شي ثاني، افتح تذكرة جديدة من التطبيق.\n\nشكراً لك، فريق LuKaWaves', en: '*Your ticket #{number} is closed*\n\nWe hope it’s sorted. If you need anything else, open a new ticket in the app.\n\nThank you, the LuKaWaves team' },
  ticket_open: { needs: 'number', ar: '*انفتحت تذكرتك رقم {number} من جديد*\n\nفريق LuKaWaves بيراجعها مرة ثانية ويرد عليك.', en: '*Your ticket #{number} is open again*\n\nThe LuKaWaves team will take another look and reply to you.' },
};
export const MOST_WORDS = 600;
/** What's wrong with one the owner wrote, or ''. */
export const wrongWords = (kind, lang, text) => (!WORDS[kind] || !['ar', 'en'].includes(lang) ? 'kind' : !String(text).trim() ? 'empty' : String(text).length > MOST_WORDS ? 'long' : !String(text).includes('{' + WORDS[kind].needs + '}') ? 'needs' : '');
export const fill = (text, values) => String(text).replace(/\{(\w+)\}/g, (all, k) => (values?.[k] === undefined ? '' : String(values[k]).slice(0, 80)));
