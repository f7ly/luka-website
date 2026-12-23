// app.lukahere.com/@name in a browser: that Waves profile, the way big apps show one outside the app. Who they are, their
// numbers, a first look at their waves, and a way into the app. Nothing here is more than anyone may see.
import { WAVE_FACE, waveFace } from './faces.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = (n) => { n = Number(n) || 0; const cut = (x, s) => (Math.floor(x * 10) / 10).toString().replace(/\.0$/, '') + s; return n >= 1e6 ? cut(n / 1e6, 'M') : n >= 1e4 ? cut(n / 1e3, 'K') : n.toLocaleString('en-US'); };
const WORDS = {
  en: { following: 'Following', followers: 'Followers', likes: 'Likes', follow: 'Follow', full: 'Get the full app experience', open: 'Open LuKaMusic', creators: 'Follow your favorite creators', use: 'Use the app or log in to follow creators.', login: 'Log in', none: 'No waves yet', hidden: 'This account is private', hiddenLong: 'Follow it in the app to see its waves.', likedHidden: "This user's liked waves are private", noReposts: 'No reposts yet', noSongs: 'No trdds yet', gone: "Couldn't find this account", goneLong: 'The link may be wrong, or the account is gone.', browse: 'Continue in the browser', missing: "The app didn't open. Is it on this phone?", copied: 'Link copied', suggested: 'Suggested accounts', back: 'Back', share: 'Share', close: 'Close' },
  ar: { following: 'يتابع', followers: 'متابع', likes: 'إعجاب', follow: 'تابع', full: 'شوف كل شي من التطبيق', open: 'افتح LuKaMusic', creators: 'تابع اللي تحبهم', use: 'افتح التطبيق أو سجّل دخولك عشان تتابع.', login: 'سجّل دخول', none: 'ما فيه موجات للحين', hidden: 'الحساب خاص', hiddenLong: 'تابعه من التطبيق عشان تشوف موجاته.', likedHidden: 'الموجات اللي عجبته خاصة', noReposts: 'ما فيه إعادة نشر', noSongs: 'ما فيه ترددات', gone: 'ما لقينا هالحساب', goneLong: 'يمكن الرابط غلط، أو الحساب ما عاد موجود.', browse: 'كمّل من المتصفح', missing: 'التطبيق ما انفتح. هو موجود بجوالك؟', copied: 'انسخ الرابط', suggested: 'حسابات مقترحة', back: 'رجوع', share: 'شارك', close: 'إغلاق' },
};
const svg = (d, more = '') => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" ${more}>${d}</svg>`;
const ICON = {
  back: svg('<path d="M15 4.500 7.500 12l7.500 7.500"/>'), share: svg('<path d="M13 5.200v3.600C6.500 9.200 3.600 13.200 3 18.800c2.400-3.300 5.400-4.800 10-4.800v3.800l8-6.300z"/>'),
  songs: svg('<path d="M9 18V5.500l11-2V16"/><circle cx="6.300" cy="18" r="2.700"/><circle cx="17.300" cy="16" r="2.700"/>'), waves: svg('<rect x="4" y="4" width="6.500" height="6.500" rx="1.200"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.200"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.200"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.200"/>'),
  reposts: svg('<path d="M4 12V9.500A2.500 2.500 0 0 1 6.500 7H19M16 4l3 3-3 3"/><path d="M20 12v2.500a2.500 2.500 0 0 1-2.500 2.500H5M8 20l-3-3 3-3"/>'), liked: svg('<path d="M12 20S3.500 15 3.500 9a4.600 4.600 0 0 1 8.500-2.400A4.600 4.600 0 0 1 20.500 9C20.500 15 12 20 12 20z"/>'),
  link: svg('<path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>', 'style="width:15px;height:15px"'), play: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#fff" stroke-width="2.200" stroke-linejoin="round"><path d="M6 4.500v15l12.500-7.500z"/></svg>',
  lock: svg('<rect x="5" y="10.500" width="14" height="10" rx="2.500"/><path d="M8 10.500V7.500a4 4 0 0 1 8 0v3"/>', 'style="width:40px;height:40px"'), close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  hand: '<svg viewBox="0 0 48 48" width="42" height="42"><path d="M14 23 9.500 9.800c-.9-2.700 2.900-4 3.900-1.400L18 20l1-1.300c1-1.300 2.900-1.300 3.800 0l.8 1.100 1-.7c1.300-.9 3-.5 3.700.9l.5 1.100.9-.4c1.400-.5 2.900.2 3.400 1.600l2 5.700c1.600 4.700-.7 9.700-5.300 11.500-4 1.600-8.600.4-11.300-3l-7.700-8.700c-1.800-2 .9-5 3.200-3.300z" fill="#fff" stroke="#c9ccd1" stroke-width="1.200"/></svg>',
};

/** Everything the page shows, or null when nobody has that name. */
export async function profileData(db, name, media) {
  const like = encodeURIComponent(String(name).replace(/[\\%_*]/g, '\\$&'));
  const [pages, people] = await Promise.all([
    db.select('app_artists', 'select=id,name,username,avatar_url,verified,owner,bio,account_id' + WAVE_FACE + '&published=eq.1&listener_page=eq.0&or=(wave_username.ilike.' + like + ',and(wave_username.is.null,username.ilike.' + like + '))&limit=1').catch(() => []),
    db.select('app_listeners', 'select=id,name,username,avatar_url,verified,bio&username=ilike.' + like + '&limit=1').catch(() => []),
  ]);
  let artist = waveFace(pages?.[0]); const person = artist ? null : people?.[0];
  // An account that runs an artist page is that artist everywhere.
  if (person) artist = waveFace(((await db.select('app_artists', 'select=id,name,username,avatar_url,verified,owner,bio,account_id' + WAVE_FACE + '&published=eq.1&listener_page=eq.0&account_id=eq.' + Number(person.id) + '&limit=1').catch(() => [])) || [])[0]);
  const who = artist || person; if (!who) return null;
  const account = artist ? Number(artist.account_id) || 0 : Number(person.id);
  const from = artist ? 'artist_id=eq.' + Number(artist.id) : 'account_id=eq.' + account + '&artist_id=is.null';
  const COLS = 'select=id,kind,video_path,poster_path,views&status=eq.live&visibility=eq.everyone&';
  const [conf, real, waves, reposts, songs, others] = await Promise.all([
    account ? db.select('app_wave_settings', 'select=private,links,show_liked&account_id=eq.' + account + '&limit=1').then((r) => r?.[0] || {}).catch(() => ({ private: true })) : {},
    db.rpc('app_follow_counts', { p_account: account, p_artist: artist ? Number(artist.id) : 0 }).then((x) => (Array.isArray(x) ? x[0] : x) || {}).catch(() => ({})),
    db.select('app_waves', COLS + from + '&order=pinned_at.desc.nullslast,created_at.desc&limit=6').then((r) => r || []).catch(() => []),
    account ? db.select('app_wave_reposts', 'select=wave_id&account_id=eq.' + account + '&order=created_at.desc&limit=12').then((r) => (r || []).map((x) => Number(x.wave_id))).catch(() => []) : [],
    artist ? db.select('app_tracks', 'select=id,title&artist_id=eq.' + Number(artist.id) + '&published=eq.1&private=eq.0&media_url=like./media/*&order=released_at.desc.nullslast,id.desc&limit=6').then((r) => r || []).catch(() => []) : [],
    db.select('app_artists', 'select=id,name,username,avatar_url,verified,owner,account_id' + WAVE_FACE + '&published=eq.1&listener_page=eq.0&account_id=not.is.null&order=verified.desc,sort_order.asc&limit=9').then((r) => (r || []).map(waveFace)).catch(() => []),
  ]);
  const shut = conf.private === true;
  // Someone else's wave shows here only when it and their own account are open.
  const open = async (ids) => {
    if (shut || !ids.length) return [];
    const rows = (await db.select('app_waves', COLS.replace('views&', 'views,account_id&') + 'id=in.(' + ids.join(',') + ')').catch(() => [])) || [];
    if (!rows.length) return [];
    const closed = new Set(((await db.select('app_wave_settings', 'select=account_id&private=is.true&account_id=in.(' + [...new Set(rows.map((w) => Number(w.account_id)))].join(',') + ')').catch(() => null)) || rows).map((x) => Number(x.account_id)));
    return ids.map((id) => rows.find((w) => Number(w.id) === id)).filter((w) => w && !closed.has(Number(w.account_id))).slice(0, 6);
  };
  const showLiked = conf.show_liked === true;
  const [again, liked] = await Promise.all([open(reposts), showLiked ? db.select('app_wave_likes', 'select=wave_id&account_id=eq.' + account + '&order=created_at.desc&limit=12').then((r) => open((r || []).map((x) => Number(x.wave_id)))).catch(() => []) : []]);
  const face = (a) => ({ name: a.name || '', username: a.username || '', avatar: media(a.avatar_url || ''), verified: Boolean(Number(a.verified) || Number(a.owner)) });
  return {
    ...face(who), bio: who.bio || '', kind: artist ? 'artist' : 'person', id: Number(who.id), shut,
    links: (conf.links || []).filter((l) => /^https?:\/\//i.test(l)), following: Number(real.following) || 0, followers: Number(real.followers) || 0, likes: Number(real.likes) || 0,
    waves: shut ? [] : waves, reposts: again, liked, showLiked, songs, others: others.filter((a) => a.username && Number(a.id) !== (artist ? Number(artist.id) : 0)).slice(0, 8).map(face),
  };
}

const STYLE = `*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}html{background:#fff}body{margin:0;font-family:-apple-system,"SF Pro Text","Segoe UI",Tahoma,sans-serif;color:#161823;background:#fff;-webkit-text-size-adjust:100%}
a{color:inherit;text-decoration:none}button{font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer}main{max-width:560px;margin:0 auto;min-height:100vh}
header{position:sticky;top:0;z-index:5;background:#fff;display:flex;align-items:center;height:48px;padding:0 12px}header b{flex:1;text-align:center;font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 8px}header button{width:36px;height:40px;display:grid;place-items:center}[dir=rtl] .back svg,[dir=rtl] header .sh svg{transform:scaleX(-1)}
.top{display:flex;gap:14px;padding:12px 14px 16px;align-items:flex-start}.face{width:96px;height:96px;flex:none;border-radius:50%;object-fit:cover;background:#ececef;display:grid;place-items:center;font-size:38px;font-weight:700;color:#fff}.no{background:#161823}
.at{font-size:17px;font-weight:600;display:flex;align-items:center;gap:5px;direction:ltr;justify-content:flex-start}[dir=rtl] .at{justify-content:flex-end}.tick{width:16px;height:16px;border-radius:50%;background:#20b8f0;color:#fff;font-size:10px;line-height:16px;text-align:center;font-weight:800}
.nums{display:flex;align-items:center;margin-top:9px;font-size:min(12.5px,3.1vw);color:#75767c;white-space:nowrap}.nums b{color:#161823;font-size:min(14.5px,3.7vw);margin-inline-end:4px}.nums i{width:1px;height:12px;background:#dcdce0;margin:0 min(7px,1.6vw)}
.bio{margin:9px 0 0;font-size:14px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;unicode-bidi:plaintext;text-align:left}[dir=rtl] .bio{text-align:right}.ln{display:flex;align-items:center;gap:5px;margin-top:7px;font-size:14px;font-weight:600;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.act{display:flex;gap:7px;margin-top:12px}.fo{height:36px;min-width:132px;border-radius:5px;background:#fe2c55;color:#fff;font-weight:600;font-size:15px}.mo{width:36px;height:36px;border-radius:5px;background:#f1f1f3;display:grid;place-items:center;font-size:11px}.mo.on{transform:scaleY(-1)}
.sug{display:none;padding:2px 14px 14px}.sug.on{display:block}.sug p{margin:0 0 10px;font-size:14px;font-weight:600}.sug div{display:flex;gap:12px;overflow-x:auto;scrollbar-width:none}.sug div::-webkit-scrollbar{display:none}.sug a{width:78px;flex:none;text-align:center;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sug .face{width:62px;height:62px;margin:0 auto 6px;font-size:24px}
nav{display:flex;border-bottom:1px solid #ececef}nav button{flex:1;height:46px;display:grid;place-items:center;color:#a3a4a9;position:relative}nav button.on{color:#161823}nav button.on:after{content:"";position:absolute;bottom:-1px;width:42px;height:2px;background:#161823}
section{display:none;position:relative}section.on{display:block}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:2px;max-height:min(46vw,250px);overflow:hidden;-webkit-mask-image:linear-gradient(#000 38%,transparent 98%);mask-image:linear-gradient(#000 38%,transparent 98%)}.grid button{aspect-ratio:3/4;background:#ececef;position:relative;overflow:hidden}.grid img{width:100%;height:100%;object-fit:cover;display:block}.grid span{position:absolute;inset-inline-start:7px;top:7px;display:flex;align-items:center;gap:3px;color:#fff;font-size:12px;font-weight:600;text-shadow:0 0 4px rgba(0,0,0,.6)}
.list a{display:flex;align-items:center;gap:10px;padding:13px 16px;border-bottom:1px solid #f1f1f3;font-size:15px;font-weight:500}.non{padding:34px 24px 10px;text-align:center;color:#75767c;font-size:15px}.non b{display:block;color:#161823;font-size:17px;margin:8px 0 5px}
.cta{padding:26px 16px 60px;text-align:center}.cta h2{font-size:20px;margin:0 0 18px}.go{position:relative;display:block;width:100%;height:48px;line-height:48px;border-radius:7px;background:#fe2c55;color:#fff;font-weight:600;font-size:16px;text-align:center}.hand{position:absolute;inset-inline-end:14px;top:22px;animation:tap 1.500s ease-in-out infinite;pointer-events:none}.hand:before{content:"";position:absolute;left:-6px;top:-8px;width:30px;height:30px;border-radius:50%;background:rgba(255,255,255,.45);animation:ring 1.500s ease-out infinite}.br{display:inline-block;margin-top:18px;font-size:14px;color:#75767c}
@keyframes tap{0%,60%,100%{transform:translate(8px,8px)}30%{transform:none}}@keyframes ring{0%,24%{transform:scale(.3);opacity:0}32%{opacity:1}70%,100%{transform:scale(1.300);opacity:0}}@media (prefers-reduced-motion:reduce){.hand,.hand:before{animation:none}}
.shade{position:fixed;inset:0;z-index:9;background:rgba(0,0,0,.5);opacity:0;pointer-events:none;transition:opacity .22s}.sheet{position:fixed;z-index:10;left:0;right:0;bottom:0;max-width:560px;margin:0 auto;background:#fff;border-radius:14px 14px 0 0;padding:64px 16px calc(24px + env(safe-area-inset-bottom));text-align:center;transform:translateY(120%);transition:transform .28s cubic-bezier(.2,.8,.2,1)}.up .shade{opacity:1;pointer-events:auto}.up .sheet{transform:none}.sheet .face{position:absolute;top:-40px;left:50%;margin-left:-42px;width:84px;height:84px;border:4px solid #fff}.sheet .x{position:absolute;inset-inline-end:12px;top:12px;width:32px;height:32px}.sheet .x svg{width:20px;height:20px}.sheet h2{font-size:20px;margin:0 0 7px}.sheet p{margin:0 0 20px;color:#75767c;font-size:15px}.sheet .in{display:block;padding:16px 0 0;font-weight:600;font-size:15px}
.toast{position:fixed;z-index:12;left:50%;top:40%;transform:translate(-50%,-50%);background:rgba(22,24,35,.92);color:#fff;border-radius:9px;padding:12px 18px;font-size:14px;opacity:0;pointer-events:none;transition:opacity .2s;max-width:80vw;text-align:center}.toast.on{opacity:1}`;

const SCRIPT = `(function(){var d=document,b=d.body,$=function(q){return d.querySelector(q)},tt;function say(t){var e=$('.toast');e.textContent=t;e.classList.add('on');clearTimeout(tt);tt=setTimeout(function(){e.classList.remove('on')},2400)}
function app(){var gone=false,off=function(){gone=true};d.addEventListener('visibilitychange',off,{once:true});addEventListener('pagehide',off,{once:true});addEventListener('blur',off,{once:true});location.href=b.dataset.app;setTimeout(function(){if(!gone&&!d.hidden)say(b.dataset.missing)},2200)}
d.addEventListener('click',function(e){var t=e.target.closest('[data-do]');if(!t)return;var k=t.dataset.do;if(k!=='link')e.preventDefault();if(k==='app')app();if(k==='sheet')b.classList.add('up');if(k==='shut')b.classList.remove('up');if(k==='back'){history.length>1?history.back():location.href='/'}
if(k==='more'){t.classList.toggle('on');$('.sug').classList.toggle('on')}if(k==='share'){var u=location.href.split('?')[0];if(navigator.share)navigator.share({title:d.title,url:u}).catch(function(){});else if(navigator.clipboard)navigator.clipboard.writeText(u).then(function(){say(b.dataset.copied)})}
if(k==='tab'){d.querySelectorAll('nav button,section').forEach(function(x){x.classList.toggle('on',x===t||x.id===t.dataset.to)})}});addEventListener('keydown',function(e){if(e.key==='Escape')b.classList.remove('up')})})()`;

/** The page itself. */
export function profileHtml(p, { origin, lang, media }) {
  const w = WORDS[lang]; const ar = lang === 'ar';
  const head = (title, about, image, more = '') => `<!doctype html><html lang="${lang}" dir="${ar ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${esc(title)}</title><meta name="description" content="${esc(about)}"><meta name="theme-color" content="#ffffff"><meta name="color-scheme" content="light"><meta property="og:type" content="profile"><meta property="og:site_name" content="LuKaMusic"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(about)}">${image ? `<meta property="og:image" content="${esc(image)}"><meta name="twitter:card" content="summary">` : ''}${more}<style>${STYLE}</style></head>`;
  if (!p) return head(w.gone, w.goneLong, '', '<meta name="robots" content="noindex">') + `<body><main><header><button class="back" data-do="back" aria-label="${w.back}">${ICON.back}</button><b></b><button></button></header><div class="non"><b>${w.gone}</b>${w.goneLong}</div></main><script>${SCRIPT}</script></body></html>`;
  const page = origin + '/@' + p.username; const inside = '/wave-profile?kind=' + p.kind + '&id=' + p.id;
  const face = (a) => (a.avatar ? `<img class="face" src="${esc(a.avatar)}" alt="">` : `<span class="face no">${esc((a.name || a.username || '?').trim().charAt(0).toUpperCase())}</span>`);
  const about = `@${p.username} · ${short(p.followers)} ${w.followers} · ${short(p.likes)} ${w.likes}` + (p.bio ? ' · ' + p.bio : '');
  const ld = { '@context': 'https://schema.org', '@type': 'ProfilePage', mainEntity: { '@type': p.kind === 'artist' ? 'MusicGroup' : 'Person', name: p.name, alternateName: '@' + p.username, image: p.avatar || undefined, url: page } };
  const grid = (list) => `<div class="grid">${list.map((x) => { const src = media(x.poster_path || (x.kind === 'photo' ? x.video_path : '')); return `<button data-do="sheet" aria-label="▶ ${short(x.views)}">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : ''}<span>${ICON.play}${short(x.views)}</span></button>`; }).join('')}</div>`;
  const none = (text) => `<div class="non">${text}</div>`;
  const shut = `<div class="non">${ICON.lock}<b>${w.hidden}</b>${w.hiddenLong}</div>`;
  const tabs = [...(p.kind === 'artist' ? [['songs', p.songs.length ? `<div class="list">${p.songs.map((x) => `<a href="/f/${Number(x.id)}">${ICON.songs}<span>${esc(x.title)}</span></a>`).join('')}</div>` : none(w.noSongs)]] : []),
    ['waves', p.shut ? shut : p.waves.length ? grid(p.waves) : none(w.none)], ['reposts', p.shut ? shut : p.reposts.length ? grid(p.reposts) : none(w.noReposts)], ['liked', !p.showLiked || p.shut ? none(w.likedHidden) : p.liked.length ? grid(p.liked) : none(w.none)]];
  return head(`${p.name} (@${p.username}) | LuKaMusic`, about.slice(0, 300), p.avatar, `<link rel="canonical" href="${esc(page)}"><meta name="robots" content="${p.shut ? 'noindex' : 'index,follow,max-image-preview:large'}"><script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`)
    + `<body data-app="luka:/${esc(inside)}" data-missing="${esc(w.missing)}" data-copied="${esc(w.copied)}"><main>
<header><button class="back" data-do="back" aria-label="${w.back}">${ICON.back}</button><b>${esc(p.name)}</b><button class="sh" data-do="share" aria-label="${w.share}">${ICON.share}</button></header>
<div class="top">${face(p)}<div style="flex:1;min-width:0"><div class="at"><span>@${esc(p.username)}</span>${p.verified ? '<span class="tick">✓</span>' : ''}</div>
<div class="nums"><span><b>${short(p.following)}</b>${w.following}</span><i></i><span><b>${short(p.followers)}</b>${w.followers}</span><i></i><span><b>${short(p.likes)}</b>${w.likes}</span></div>
${p.bio ? `<p class="bio">${esc(p.bio)}</p>` : ''}${p.links.map((l) => `<a class="ln" data-do="link" href="${esc(l)}" rel="nofollow ugc noopener" target="_blank">${ICON.link}<span dir="ltr">${esc(l.replace(/^https?:\/\//i, ''))}</span></a>`).join('')}
<div class="act"><button class="fo" data-do="sheet">${w.follow}</button>${p.others.length ? `<button class="mo" data-do="more" aria-label="${w.suggested}">▼</button>` : ''}</div></div></div>
${p.others.length ? `<div class="sug"><p>${w.suggested}</p><div>${p.others.map((a) => `<a data-do="link" href="/@${esc(a.username)}">${face(a)}${esc(a.name)}</a>`).join('')}</div></div>` : ''}
<nav>${tabs.map(([k]) => `<button data-do="tab" data-to="${k}"${k === 'waves' ? ' class="on"' : ''} aria-label="${k}">${ICON[k]}</button>`).join('')}</nav>
${tabs.map(([k, x]) => `<section id="${k}"${k === 'waves' ? ' class="on"' : ''}>${x}</section>`).join('')}
<div class="cta"><h2>${w.full}</h2><a class="go" data-do="app" href="luka:/${esc(inside)}">${w.open}<span class="hand">${ICON.hand}</span></a><a class="br" href="${esc(inside)}">${w.browse}</a></div></main>
<div class="shade" data-do="shut"></div><div class="sheet" role="dialog" aria-label="${w.creators}"><button class="x" data-do="shut" aria-label="${w.close}">${ICON.close}</button>${face(p)}<h2>${w.creators}</h2><p>${w.use}</p><a class="go" data-do="app" href="luka:/${esc(inside)}">${w.open}</a><a class="in" href="/account">${w.login}</a></div><div class="toast" role="status"></div><script>${SCRIPT}</script></body></html>`;
}
export const langOf = (request) => (/^\s*ar\b/i.test(request?.headers?.get('accept-language') || '') ? 'ar' : 'en');
