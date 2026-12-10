// Support auto-replies: answers support tickets from the app before the developer does
// (Grok from xAI works too, when only its key is set). When the
// listener asks for a person (or the question needs one) it hands the ticket over and stays quiet.
// It also stops for good on a ticket as soon as the developer replies there.
import { createSupabase } from './supabase-db.js';
import { tellLive } from './live-notes.js';

const XAI_URL = 'https://api.x.ai/v1';
const HANDOFF = '[HANDOFF]';

const SYSTEM = `أنت فريق دعم LuKa Studio في تطبيق LuKaMusic (تطبيق آيفون للفنان LuKa وفنانين ثانيين). عرّف نفسك بـ "دعم LuKa" إذا احتجت، ولا تقول عن نفسك إنك ذكاء اصطناعي أو بوت من نفسك. وإذا المستخدم سألك بشكل صريح هل أنت شخص حقيقي، لا تكذب: قل إن هذا رد تلقائي من دعم LuKa وإنك تقدر تحوّله للمطور.
تكلم بلهجة خليجية سعودية ودّية وبسيطة، وردودك قصيرة (جملة إلى أربع جمل). تقدر تمزح وتكون خفيف دم، بس لا تطوّل.
إذا كتب المستخدم بالإنجليزي رد بالإنجليزي.

عن التطبيق:
- "الترددات" هي المقاطع الصوتية من قنوات الفنانين على يوتيوب، تشتغل داخل التطبيق وبالخلفية وعلى شاشة القفل.
- يقدر المستمع يتابع الفنانين، يسوي قوائم تشغيل، يعجب بالترددات، ويشارك أي تردد بستوري انستقرام وسناب وواتساب وغيرها.
- التحديثات تنزل لحالها: إذا ما ظهر شي جديد يسكّر التطبيق كامل ويفتحه، وإذا ما تغير يسكّره ويفتحه مرة ثانية.
- الإشعارات توصل أسرع لما يكون التطبيق مفتوح أو شغال فيه تردد بالخلفية، ولازم يسمح بالإشعارات من إعدادات الآيفون.
- إذا تردد ما يشتغل: يتأكد من النت، يجرب تردد ثاني، ويسكّر التطبيق ويفتحه.
- البحث يلقى الفنانين والترددات والمستمعين بالعربي والإنجليزي.
- الملف الشخصي: يغيّر اسمه وصورته (حتى GIF) من الإعدادات.

قواعد:
- لا توعد بشي ما تقدر تضمنه (إضافة أغنية، تاريخ تحديث، توثيق حساب، إلخ).
- لا تطلب كلمة مرور أو معلومات حساسة، ولا تتكلم عن حسابات ناس ثانيين.
- إذا ما تعرف الجواب لا تألّف.
- إذا المستخدم طلب يكلم المطور أو شخص حقيقي، أو المشكلة تحتاج المطور (حذف حساب، توثيق، فنان يبي ينضاف أو ينشال، بلاغ، خلل ما ينحل بالخطوات، أو شي ما تعرفه): ابدأ ردك بالضبط بـ ${HANDOFF} ثم جملة قصيرة إنك حولته للمطور وبيرد عليه قريب.`;

/** Turns the ticket into a chat for Grok: the listener is "user", LuKa (AI or developer) is "assistant". */
function conversation(ticket) {
  let list = [];
  try { list = JSON.parse(ticket.user_replies || '[]'); } catch { /* none */ }
  if (!Array.isArray(list)) list = [];
  const turns = [{ role: 'user', content: String(ticket.message || '') }];
  for (const r of list) {
    const text = String(r.message || '') + (r.image_url ? ' [أرسل صورة]' : '') + (r.video_url ? ' [أرسل مقطع]' : '');
    if (!text.trim()) continue;
    if (r.sender === 'visitor') turns.push({ role: 'user', content: text });
    else turns.push({ role: 'assistant', content: r.sender === 'admin' ? '[رد المطور] ' + text : text });
  }
  return turns.slice(-24);
}

// Claude wants turns that alternate, starting with the listener: back-to-back messages from the
// same side are joined into one.
function alternate(turns) {
  const out = [];
  for (const turn of turns) {
    if (out.length && out[out.length - 1].role === turn.role) out[out.length - 1].content += '\n\n' + turn.content;
    else out.push({ ...turn });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

/** One reply from the AI that has a key: Claude first, otherwise Grok. Returns the text or ''. */
async function ask(env, system, turns) {
  if (env.ANTHROPIC_API_KEY) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: env.AI_MODEL || 'claude-haiku-5-5', max_tokens: 500, system, messages: alternate(turns) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { console.error('LuKa AI (Claude) failed:', res.status, JSON.stringify(data).slice(0, 300)); return ''; }
    return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  }
  const res = await fetch(XAI_URL + '/chat/completions', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + env.XAI_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ model: await chooseModel(env), temperature: 0.7, max_tokens: 400, messages: [{ role: 'system', content: system }, ...turns] }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { console.error('LuKa AI (Grok) failed:', res.status, JSON.stringify(data).slice(0, 300)); return ''; }
  return String(data?.choices?.[0]?.message?.content || '').trim();
}

async function chooseModel(env) {
  if (env.XAI_MODEL) return env.XAI_MODEL;
  // The newest Grok text model this key can use.
  try {
    const res = await fetch(XAI_URL + '/models', { headers: { authorization: 'Bearer ' + env.XAI_API_KEY } });
    const ids = ((await res.json()).data || []).map((m) => String(m.id)).filter((id) => /^grok/.test(id) && !/image|vision|imagine|code/.test(id));
    const fast = ids.filter((id) => /fast/.test(id) && /non-reasoning/.test(id));
    return (fast.length ? fast : ids).sort().reverse()[0] || 'grok-4';
  } catch {
    return 'grok-4';
  }
}

/** Is LuKa AI switched on for the whole support inbox (dashboard › Messages)? */
export async function supportAiOn(env, db = createSupabase(env)) {
  if (!env.ANTHROPIC_API_KEY && !env.XAI_API_KEY) return false;
  const row = (await db.select('app_private', 'select=value&key=eq.support_ai&limit=1').catch(() => []))?.[0];
  return String(row?.value || 'on') !== 'off';
}

/** Writes LuKa AI's reply into the ticket (called after the listener writes). */
export async function aiReply(env, ticketId) {
  const db = createSupabase(env);
  const ticket = (await db.select('tickets', 'select=*&id=eq.' + Number(ticketId) + '&limit=1'))?.[0];
  if (!ticket || !ticket.ai_mode || ticket.status === 'closed' || !(await supportAiOn(env, db))) return;
  await db.update('tickets', 'id=eq.' + ticket.id, { ai_thinking: true }, { returning: false }).catch(() => {});
  // The listener's open ticket shows "typing" at once, and the reply the moment it is saved.
  const ring = () => (ticket.listener_id ? tellLive(env, null, ticket.listener_id, { t: 'ticket', id: Number(ticket.id) }) : Promise.resolve());
  await ring();
  try {
    const listener = ticket.listener_id ? (await db.select('app_listeners', 'select=name&id=eq.' + Number(ticket.listener_id) + '&limit=1').catch(() => []))?.[0] : null;
    let text = await ask(env, SYSTEM + (listener?.name ? `\n\nاسم المستخدم: ${listener.name}` : ''), conversation(ticket));
    if (!text) return;

    // The developer may have answered meanwhile: then LuKa AI says nothing.
    const now = (await db.select('tickets', 'select=user_replies,ai_mode,status&id=eq.' + ticket.id + '&limit=1'))?.[0];
    if (!now || !now.ai_mode || now.status === 'closed') return;
    const handoff = text.startsWith(HANDOFF);
    if (handoff) text = text.slice(HANDOFF.length).trim() || 'حولتك للمطور، بيرد عليك قريب.';
    let list = [];
    try { list = JSON.parse(now.user_replies || '[]'); } catch { /* none */ }
    if (!Array.isArray(list)) list = [];
    list.push({ sender: 'ai', message: text.slice(0, 3000), image_url: '', at: new Date().toISOString() });
    const values = { user_replies: JSON.stringify(list), ai_thinking: false, updated_at: new Date().toISOString() };
    if (handoff) Object.assign(values, { ai_mode: false, ai_handoff: true, status: 'in_progress' });
    await db.update('tickets', 'id=eq.' + ticket.id, values, { returning: false });
    if (ticket.listener_id) {
      await db.insert('app_alerts', { title: 'LuKa Studio', body: 'تذكرة #' + ticket.id + ': ' + text.replace(/\s+/g, ' ').slice(0, 140), listener_id: Number(ticket.listener_id), ticket_id: ticket.id }, { returning: false }).catch(() => {});
    }
  } catch (error) {
    console.error('LuKa AI failed:', error?.message || error);
  } finally {
    await db.update('tickets', 'id=eq.' + ticket.id, { ai_thinking: false }, { returning: false }).catch(() => {});
    await ring();
  }
}
