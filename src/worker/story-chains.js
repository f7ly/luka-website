// "Add yours": a sticker that starts a chain of stories, or joins one.
import { storyFor } from './story-activity.js';
/** The sticker as it's kept: a chain that exists (its own words), or a new one with yours. */
export async function chainSticker(db, base, k, { text, blockedWith }) {
  const id = Number(k.chain) || 0;
  if (id) {
    const c = ((await db.select('app_story_chains', 'select=id,account_id,prompt&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0];
    if (!c || (await blockedWith()).has(Number(c.account_id))) return null;
    return { ...base, type: 'add', chain: id, prompt: c.prompt };
  }
  const prompt = text(k.prompt, 80);
  return prompt ? { ...base, type: 'add', prompt } : null;
}
/** Once the story is in: a new chain gets its number (on the sticker too), and the story joins it. */
export async function joinChain(db, story, stickers, me, name) {
  const at = stickers.findIndex((k) => k.type === 'add');
  if (at < 0 || !story?.id) return stickers;
  let chain = stickers[at].chain; let list = stickers;
  if (!chain) {
    const made = await db.insert('app_story_chains', { account_id: me, prompt: stickers[at].prompt });
    chain = Number((Array.isArray(made) ? made[0] : made)?.id) || 0;
    if (!chain) return stickers;
    list = stickers.map((k, i) => (i === at ? { ...k, chain } : k));
    await db.update('app_stories', 'id=eq.' + Number(story.id), { stickers: list }, { returning: false });
  } else {
    // Whoever started it hears about each person once.
    const [c, before] = await Promise.all([
      db.select('app_story_chains', 'select=account_id,prompt&id=eq.' + chain + '&limit=1').then((r) => (r || [])[0]).catch(() => null),
      db.select('app_story_chain_items', 'select=story_id&chain_id=eq.' + chain + '&account_id=eq.' + me + '&limit=1').then((r) => (r || []).length).catch(() => 1),
    ]);
    if (c && !before && (await storyFor(db, story, [c.account_id])).length) await db.insert('app_alerts', { title: name || 'LuKaWaves', body: ('Added theirs to “' + c.prompt + '”').slice(0, 140), listener_id: Number(c.account_id), link: '/story-chain?id=' + chain }, { returning: false }).catch(() => {});
  }
  await db.insert('app_story_chain_items', { story_id: Number(story.id), chain_id: chain, account_id: me }, { returning: false });
  return list;
}
/** A chain opened: its words, who started it, and the stories in it that you may see. */
export async function openChain(db, id, me, { storyGroups, storyColumns, liveStories, faces, blockedWith }) {
  const c = ((await db.select('app_story_chains', 'select=id,account_id,prompt,created_at&id=eq.' + id + '&limit=1').catch(() => [])) || [])[0];
  if (!c || (await blockedWith()).has(Number(c.account_id))) return null;
  const items = (await db.select('app_story_chain_items', 'select=story_id&chain_id=eq.' + id + '&order=created_at.desc&limit=200').catch(() => [])) || [];
  const ids = items.map((x) => Number(x.story_id));
  const rows = ids.length ? ((await db.select('app_stories', 'select=' + storyColumns + '&' + liveStories() + '&audience=neq.direct&id=in.(' + ids.join(',') + ')&limit=200').catch(() => [])) || []) : [];
  const groups = rows.length ? await storyGroups(rows) : [];
  const by = (await faces([c.account_id]))(c.account_id);
  return { chain: { id: Number(c.id), prompt: c.prompt, at: c.created_at, by: by ? { id: by.id, name: by.name, avatar: by.avatar } : null, mine: Number(c.account_id) === me }, groups, added: groups.some((g) => g.mine) };
}
