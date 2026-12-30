// app.lukahere.com/@name in a browser: that Waves profile, the way big apps show one outside the app. Who they are, their
// numbers, a first look at their waves, and a way into the app, in Waves' own look. Someone signed in here doesn't get this page but the app itself (see index.js).
// Nothing here is more than anyone may see.
import { APP_ICONS } from './brand.js';
import { badge } from './badge.js';
import { WAVE_FACE, waveFace } from './faces.js';
import { pausedOnes } from './blocks.js';
import { HANDLE_STYLE, handleLine, labelsOf, MUSIC_MARK, OFFICIAL_MARK } from './labels.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = (n) => { n = Number(n) || 0; const cut = (x, s) => (Math.floor(x * 10) / 10).toString().replace(/\.0$/, '') + s; return n >= 1e6 ? cut(n / 1e6, 'M') : n >= 1e4 ? cut(n / 1e3, 'K') : n.toLocaleString('en-US'); };
const WORDS = {
  en: { comments: 'Comments', following: 'Following', followers: 'Followers', likes: 'Likes', posts: 'Posts', follow: 'Follow', message: 'Message', full: 'Get the full app experience', open: 'Open LuKaWaves', creators: 'Follow your favorite creators', use: 'Open the app or log in: you follow, like, comment and message right from here.', login: 'Log in', none: 'No waves yet', hidden: 'This account is private', hiddenLong: 'Follow it in the app to see its waves.', likedHidden: "This user's liked waves are private", noReposts: 'No reposts yet', noSongs: 'No trdds yet', gone: "Couldn't find this account", goneLong: 'The link may be wrong, or the account is gone.', missing: "The app didn't open. Is it on this phone?", copied: 'Link copied', original: 'Original sound', suggested: 'Suggested accounts', back: 'Back', share: 'Share', close: 'Close' },
  ar: { comments: 'التعليقات', following: 'يتابع', followers: 'متابع', likes: 'إعجاب', posts: 'منشور', follow: 'تابع', message: 'رسالة', full: 'شوف كل شي من التطبيق', open: 'افتح LuKaWaves', creators: 'تابع اللي تحبهم', use: 'افتح التطبيق أو سجّل دخولك: تتابع وتعجب وتعلّق وتراسل من هنا.', login: 'سجّل دخول', none: 'ما فيه موجات للحين', hidden: 'الحساب خاص', hiddenLong: 'تابعه من التطبيق عشان تشوف موجاته.', likedHidden: 'الموجات اللي عجبته خاصة', noReposts: 'ما فيه إعادة نشر', noSongs: 'ما فيه ترددات', gone: 'ما لقينا هالحساب', goneLong: 'يمكن الرابط غلط، أو الحساب ما عاد موجود.', missing: 'التطبيق ما انفتح. هو موجود بجوالك؟', copied: 'انتسخ الرابط', original: 'صوت أصلي', suggested: 'حسابات مقترحة', back: 'رجوع', share: 'شارك', close: 'إغلاق' },
};
const svg = (d, more = '') => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" ${more}>${d}</svg>`;
const ICON = {
  back: svg('<path d="M15 4.500 7.500 12l7.500 7.500"/>'), share: svg('<path d="M13 5.200v3.600C6.500 9.200 3.600 13.200 3 18.800c2.400-3.300 5.400-4.800 10-4.800v3.800l8-6.300z"/>'),
  songs: svg('<path d="M9 18V5.500l11-2V16"/><circle cx="6.300" cy="18" r="2.700"/><circle cx="17.300" cy="16" r="2.700"/>'), waves: svg('<rect x="4" y="4" width="6.500" height="6.500" rx="1.200"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.200"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.200"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.200"/>'),
  reposts: svg('<path d="M4 12V9.500A2.500 2.500 0 0 1 6.500 7H19M16 4l3 3-3 3"/><path d="M20 12v2.500a2.500 2.500 0 0 1-2.500 2.500H5M8 20l-3-3 3-3"/>'), liked: svg('<path d="M12 20S3.500 15 3.500 9a4.600 4.600 0 0 1 8.500-2.400A4.600 4.600 0 0 1 20.500 9C20.500 15 12 20 12 20z"/>'),
  link: svg('<path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>', 'style="width:15px;height:15px"'), play: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#fff" stroke-width="2.200" stroke-linejoin="round"><path d="M6 4.500v15l12.500-7.500z"/></svg>',
  down: svg('<path d="m6 9 6 6 6-6"/>'), lock: svg('<rect x="5" y="10.500" width="14" height="10" rx="2.500"/><path d="M8 10.500V7.500a4 4 0 0 1 8 0v3"/>', 'style="width:40px;height:40px"'), close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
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
  const off = await pausedOnes(db); if (off.has(account)) return null;
  const from = artist ? 'artist_id=eq.' + Number(artist.id) : 'account_id=eq.' + account + '&artist_id=is.null';
  const COLS = 'select=id,kind,video_path,poster_path,views&status=eq.live&visibility=eq.everyone&';
  const [conf, real, waves, reposts, songs, others, labels, posts] = await Promise.all([
    account ? db.select('app_wave_settings', 'select=private,links,show_liked,background_path&account_id=eq.' + account + '&limit=1').then((r) => r?.[0] || {}).catch(() => ({ private: true })) : {},
    db.rpc('app_follow_counts', { p_account: account, p_artist: artist ? Number(artist.id) : 0 }).then((x) => (Array.isArray(x) ? x[0] : x) || {}).catch(() => ({})),
    db.select('app_waves', COLS + from + '&order=pinned_at.desc.nullslast,created_at.desc&limit=9').then((r) => r || []).catch(() => []),
    account ? db.select('app_wave_reposts', 'select=wave_id&account_id=eq.' + account + '&order=created_at.desc&limit=12').then((r) => (r || []).map((x) => Number(x.wave_id))).catch(() => []) : [],
    artist ? db.select('app_tracks', 'select=id,title&artist_id=eq.' + Number(artist.id) + '&published=eq.1&private=eq.0&media_url=like./media/*&order=released_at.desc.nullslast,id.desc&limit=6').then((r) => r || []).catch(() => []) : [],
    db.select('app_artists', 'select=id,name,username,avatar_url,verified,owner,account_id' + WAVE_FACE + '&published=eq.1&listener_page=eq.0&account_id=not.is.null&order=verified.desc,sort_order.asc&limit=9').then((r) => (r || []).map(waveFace)).catch(() => []),
    labelsOf(db, account, Boolean(artist)),
    db.select('app_waves', 'select=id&status=eq.live&visibility=in.(everyone,followers)&' + from + '&limit=10000').then((r) => (r || []).length).catch(() => 0),
  ]);
  const shut = conf.private === true;
  // Someone else's wave shows here only when it and their own account are open.
  const open = async (ids) => {
    if (shut || !ids.length) return [];
    const rows = (await db.select('app_waves', COLS.replace('views&', 'views,account_id&') + 'id=in.(' + ids.join(',') + ')').catch(() => [])) || [];
    if (!rows.length) return [];
    const closed = new Set([...off, ...((await db.select('app_wave_settings', 'select=account_id&private=is.true&account_id=in.(' + [...new Set(rows.map((w) => Number(w.account_id)))].join(',') + ')').catch(() => null)) || rows).map((x) => Number(x.account_id))]);
    return ids.map((id) => rows.find((w) => Number(w.id) === id)).filter((w) => w && !closed.has(Number(w.account_id))).slice(0, 6);
  };
  const showLiked = conf.show_liked === true;
  const [again, liked] = await Promise.all([open(reposts), showLiked ? db.select('app_wave_likes', 'select=wave_id&account_id=eq.' + account + '&order=created_at.desc&limit=12').then((r) => open((r || []).map((x) => Number(x.wave_id)))).catch(() => []) : []]);
  const face = (a) => ({ name: a.name || '', username: a.username || '', avatar: media(a.avatar_url || ''), verified: badge(a), owner: Boolean(Number(a.owner)) });
  return {
    ...face(who), labels, bio: shut ? '' : who.bio || '', kind: artist ? 'artist' : 'person', id: Number(who.id), shut,
    back: conf.background_path && !shut ? media(conf.background_path) : '', links: (shut ? [] : conf.links || []).filter((l) => /^https?:\/\//i.test(l)), following: Number(real.following) || 0, followers: Number(real.followers) || 0, posts,
    waves: shut ? [] : waves, reposts: again, liked, showLiked, songs, others: others.filter((a) => a.username && !off.has(Number(a.account_id)) && Number(a.id) !== (artist ? Number(artist.id) : 0)).slice(0, 8).map(face),
  };
}

const STYLE = `@font-face{font-family:LG;src:url(/assets/fonts/spacegrotesk-400regular.woff2) format("woff2");font-weight:400;font-display:swap}@font-face{font-family:LG;src:url(/assets/fonts/spacegrotesk-700bold.woff2) format("woff2");font-weight:700;font-display:swap}@font-face{font-family:LC;src:url(/assets/fonts/cairo-400regular.woff2) format("woff2");font-weight:400;font-display:swap;unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF}@font-face{font-family:LC;src:url(/assets/fonts/cairo-700bold.woff2) format("woff2");font-weight:700;font-display:swap;unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}html{background:#000}body{margin:0;font-family:LC,LG,-apple-system,"Segoe UI",sans-serif;color:#fff;background:#000;-webkit-text-size-adjust:100%}
a{color:inherit;text-decoration:none}button{font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer}:focus-visible{outline:2px solid #20b8f0;outline-offset:2px}main{position:relative;max-width:560px;margin:0 auto;min-height:100vh;overflow:hidden}main>*{position:relative;z-index:1}
.back0{position:absolute!important;z-index:0!important;top:0;left:0;right:0;height:230px;background:#16181c center/cover}.back0:after{content:"";position:absolute;inset:0;background:linear-gradient(rgba(0,0,0,.12) 30%,#000)}
header{position:relative;z-index:2;display:flex;justify-content:space-between;padding:10px 12px}header button{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;background:rgba(30,32,36,.55);border:.5px solid rgba(255,255,255,.16);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}header svg{width:21px;height:21px}[dir=rtl] header svg{transform:scaleX(-1)}
.top{position:relative;z-index:1;display:flex;gap:12px;padding:12px 16px 0;align-items:flex-start}.who{flex:1;min-width:0}h1{margin:0;font-size:clamp(24px,7.6vw,31px);line-height:1.22;display:flex;align-items:center;gap:7px;overflow-wrap:anywhere;unicode-bidi:plaintext}${HANDLE_STYLE}
.tick{width:21px;height:21px;flex:none;border-radius:50%;background:#20b8f0;color:#fff;font-size:12px;line-height:21px;text-align:center}.tick.w{background:#fff;color:#000}.tick.p{background:#ff5fa8}
.face{width:112px;height:112px;flex:none;border-radius:50%;object-fit:cover;background:#1a1c20;display:grid;place-items:center;font-size:42px;font-weight:700}
.nums{display:flex;gap:24px;margin-top:8px}.nums b{display:block;font-size:19px;line-height:1.25}.nums span{font-size:14px;color:rgba(255,255,255,.62)}
.bio{margin:16px 16px 0;font-size:14.500px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;unicode-bidi:plaintext;text-align:left}[dir=rtl] .bio{text-align:right}.ln{display:flex;align-items:center;gap:6px;margin:9px 16px 0;font-size:13.500px;font-weight:700;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.act{display:flex;gap:8px;padding:0 16px;margin-top:18px}.act button{height:44px;border-radius:22px;font-weight:700;font-size:15px;background:#1a1c20}.act .fo{flex:1;background:#fff;color:#000}.act .ms{flex:1}.act .mo{width:44px;display:grid;place-items:center}.mo svg{width:18px;transition:transform .2s}.mo.on svg{transform:rotate(180deg)}
.sug{display:none;padding:18px 16px 0}.sug.on{display:block}.sug p{margin:0 0 11px;font-size:14px;color:rgba(255,255,255,.62)}.sug div{display:flex;gap:12px;overflow-x:auto;scrollbar-width:none}.sug div::-webkit-scrollbar{display:none}.sug a{width:76px;flex:none;text-align:center;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sug .face{width:62px;height:62px;margin:0 auto 7px;font-size:24px}
nav{display:flex;margin-top:20px;border-bottom:.5px solid rgba(255,255,255,.14)}nav button{flex:1;height:48px;display:grid;place-items:center;color:rgba(255,255,255,.5);position:relative}nav button.on{color:#fff}nav button.on:after{content:"";position:absolute;bottom:0;width:46px;height:2.500px;border-radius:2px;background:#fff}
section{display:none}section.on{display:block}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:2px}.grid.cut{-webkit-mask-image:linear-gradient(#000 45%,transparent);mask-image:linear-gradient(#000 45%,transparent)}.grid a{display:block;width:100%;height:0;padding-top:133%;background:#16181c;position:relative;overflow:hidden}.grid img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.grid span{position:absolute;left:8px;bottom:7px;direction:ltr;display:flex;align-items:center;gap:4px;font-size:12.500px;font-weight:700;text-shadow:0 0 4px rgba(0,0,0,.7)}
.list a{display:flex;align-items:center;gap:12px;padding:14px 16px;border-bottom:.5px solid rgba(255,255,255,.09);font-size:15px;font-weight:700}.list svg{flex:none;width:20px;color:rgba(255,255,255,.5)}.non{padding:44px 26px 12px;text-align:center;color:rgba(255,255,255,.62);font-size:15px;line-height:1.5}.non b{display:block;color:#fff;font-size:18px;margin:10px 0 4px}
.cta{padding:26px 16px calc(50px + env(safe-area-inset-bottom));text-align:center}.cta h2{font-size:20px;margin:0 0 17px}.go{position:relative;display:block;width:100%;height:50px;line-height:50px;border-radius:25px;background:#fff;color:#000;font-weight:700;font-size:16px;text-align:center}.hand{position:absolute;inset-inline-end:16px;top:23px;animation:tap 1.500s ease-in-out infinite;pointer-events:none;line-height:0}.hand:before{content:"";position:absolute;left:-6px;top:-8px;width:30px;height:30px;border-radius:50%;background:rgba(255,255,255,.45);animation:ring 1.500s ease-out infinite}.br{display:block;height:50px;line-height:50px;margin-top:9px;border-radius:25px;background:#1a1c20;font-weight:700;font-size:15px}
@keyframes tap{0%,60%,100%{transform:translate(8px,8px)}30%{transform:none}}@keyframes ring{0%,24%{transform:scale(.3);opacity:0}32%{opacity:1}70%,100%{transform:scale(1.300);opacity:0}}@media (prefers-reduced-motion:reduce){.hand,.hand:before{animation:none}}
.shade{position:fixed;inset:0;z-index:9;background:rgba(0,0,0,.6);opacity:0;pointer-events:none;transition:opacity .22s}.sheet{position:fixed;z-index:10;left:0;right:0;bottom:0;max-width:560px;margin:0 auto;background:#16181c;border-radius:22px 22px 0 0;padding:62px 16px calc(16px + env(safe-area-inset-bottom));text-align:center;transform:translateY(125%);visibility:hidden;transition:transform .28s cubic-bezier(.2,.8,.2,1),visibility .28s}.up .shade{opacity:1;pointer-events:auto}.up .sheet{transform:none;visibility:visible}.sheet .face{position:absolute;top:-42px;left:50%;margin-left:-44px;width:88px;height:88px;border:4px solid #16181c;font-size:34px}.sheet .x{position:absolute;inset-inline-end:12px;top:12px;width:32px;height:32px}.sheet .x svg{width:20px;height:20px}.sheet h2{font-size:20px;margin:0 0 7px}.sheet p{margin:0 auto 20px;max-width:330px;color:rgba(255,255,255,.62);font-size:14.500px;line-height:1.5}
.toast{position:fixed;z-index:12;left:50%;top:40%;transform:translate(-50%,-50%);background:rgba(44,46,52,.97);border-radius:12px;padding:12px 18px;font-size:14px;opacity:0;pointer-events:none;transition:opacity .2s;max-width:80vw;text-align:center}.toast.on{opacity:1}`;

// Signed in here already: the address is asked again, and the app answers it instead of this page.
export const SIGNED = "(function(){try{if(localStorage.getItem('luka.session')&&!/(^|; )luka_in=1/.test(document.cookie)&&navigator.cookieEnabled){document.cookie='luka_in=1; path=/; max-age=31536000; samesite=lax; secure';if(/(^|; )luka_in=1/.test(document.cookie))location.reload()}}catch(e){}})()";
export const FONTS = STYLE.slice(0, STYLE.indexOf('*{box-sizing'));
const SCRIPT = `(function(){var d=document,b=d.body,$=function(q){return d.querySelector(q)},tt;function say(t){var e=$('.toast');e.textContent=t;e.classList.add('on');clearTimeout(tt);tt=setTimeout(function(){e.classList.remove('on')},2400)}
function app(){var gone=false,off=function(){gone=true};d.addEventListener('visibilitychange',off,{once:true});addEventListener('pagehide',off,{once:true});addEventListener('blur',off,{once:true});location.href=b.dataset.app;setTimeout(function(){if(!gone&&!d.hidden)say(b.dataset.missing)},2200)}
d.addEventListener('click',function(e){var t=e.target.closest('[data-do]');if(!t)return;var k=t.dataset.do;if(k!=='link')e.preventDefault();if(k==='app')app();if(k==='sheet')b.classList.add('up');if(k==='login'){try{sessionStorage.setItem('luka.next',location.pathname+location.search)}catch(x){}location.href='/account'}if(k==='shut')b.classList.remove('up');if(k==='back'){history.length>1?history.back():location.href='/'}
if(k==='more'){t.classList.toggle('on');$('.sug').classList.toggle('on')}if(k==='share'){var u=location.href;if(navigator.share)navigator.share({title:d.title,url:u}).catch(function(){});else if(navigator.clipboard)navigator.clipboard.writeText(u).then(function(){say(b.dataset.copied)})}
if(k==='tab'){d.querySelectorAll('nav button,section').forEach(function(x){x.classList.toggle('on',x===t||x.id===t.dataset.to)})}});addEventListener('keydown',function(e){if(e.key==='Escape')b.classList.remove('up')})})()`;

/** The page itself. */
export function profileHtml(p, { origin, lang, media }) {
  const w = WORDS[lang]; const ar = lang === 'ar';
  const head = (title, about, image, more = '') => `<!doctype html><html lang="${lang}" dir="${ar ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${esc(title)}</title><meta name="description" content="${esc(about)}"><meta name="theme-color" content="#000000"><meta name="color-scheme" content="dark">${APP_ICONS}<script>${SIGNED}</script><meta property="og:type" content="profile"><meta property="og:site_name" content="LuKaWaves"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(about)}">${image ? `<meta property="og:image" content="${esc(image)}"><meta name="twitter:card" content="summary">` : ''}${more}<style>${STYLE}</style></head>`;
  if (!p) return head(w.gone, w.goneLong, '', '<meta name="robots" content="noindex">') + `<body><main><header><button class="back" data-do="back" aria-label="${w.back}">${ICON.back}</button></header><div class="non"><b>${w.gone}</b>${w.goneLong}</div></main><script>${SCRIPT}</script></body></html>`;
  const page = origin + '/@' + p.username; const inside = '/wave-profile?kind=' + p.kind + '&id=' + p.id;
  const face = (a) => (a.avatar ? `<img class="face" src="${esc(a.avatar)}" alt="">` : `<span class="face no">${esc((a.name || a.username || '?').trim().charAt(0).toUpperCase())}</span>`);
  const about = `@${p.username} · ${short(p.followers)} ${w.followers} · ${short(p.posts)} ${w.posts}` + (p.bio ? ' · ' + p.bio : '');
  const ld = { '@context': 'https://schema.org', '@type': 'ProfilePage', mainEntity: { '@type': p.kind === 'artist' ? 'MusicGroup' : 'Person', name: p.name, alternateName: '@' + p.username, image: p.avatar || undefined, url: page } };
  const grid = (list) => `<div class="grid${list.length > 3 ? ' cut' : ''}">${list.map((x) => { const src = media(x.poster_path || (x.kind === 'photo' ? x.video_path : '')); return `<a data-do="link" href="/wave?id=${Number(x.id)}" aria-label="▶ ${short(x.views)}">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : ''}<span>${ICON.play}${short(x.views)}</span></a>`; }).join('')}</div>`;
  const none = (text) => `<div class="non">${text}</div>`;
  const shut = `<div class="non">${ICON.lock}<b>${w.hidden}</b>${w.hiddenLong}</div>`;
  const tabs = [...(p.kind === 'artist' ? [['songs', p.songs.length ? `<div class="list">${p.songs.map((x) => `<a href="/f/${Number(x.id)}">${ICON.songs}<span>${esc(x.title)}</span></a>`).join('')}</div>` : none(w.noSongs)]] : []),
    ['waves', p.shut ? shut : p.waves.length ? grid(p.waves) : none(w.none)], ['reposts', p.shut ? shut : p.reposts.length ? grid(p.reposts) : none(w.noReposts)], ['liked', !p.showLiked || p.shut ? none(w.likedHidden) : p.liked.length ? grid(p.liked) : none(w.none)]];
  return head(`${p.name} (@${p.username}) | LuKaWaves`, about.slice(0, 300), p.avatar, `<link rel="canonical" href="${esc(page)}"><meta name="robots" content="${p.shut ? 'noindex' : 'index,follow,max-image-preview:large'}"><script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`)
    + `<body data-app="luka:/${esc(inside)}" data-missing="${esc(w.missing)}" data-copied="${esc(w.copied)}"><main>
<div class="back0"${p.back ? ` style="background-color:#000;background-image:url(&quot;${esc(p.back)}&quot;)"` : ''}></div><header><button data-do="back" aria-label="${w.back}">${ICON.back}</button><button data-do="share" aria-label="${w.share}">${ICON.share}</button></header>
<div class="top"><div class="who"><h1><span>${esc(p.name)}</span>${p.verified === 'official' ? OFFICIAL_MARK : p.verified === 'music' ? MUSIC_MARK : p.verified ? `<span class="tick${p.owner || p.verified === 'black' ? ' w' : p.verified === 'pink' ? ' p' : ''}">✓</span>` : ''}</h1><div class="at">${handleLine(esc(p.username), p.labels)}</div>
<div class="nums"><span><b>${short(p.following)}</b>${w.following}</span><span><b>${short(p.followers)}</b>${w.followers}</span><span><b>${short(p.posts)}</b>${w.posts}</span></div></div>${face(p)}</div>
${p.bio ? `<p class="bio">${esc(p.bio)}</p>` : ''}${p.links.map((l) => `<a class="ln" data-do="link" href="${esc(l)}" rel="nofollow ugc noopener" target="_blank">${ICON.link}<span dir="ltr">${esc(l.replace(/^https?:\/\//i, ''))}</span></a>`).join('')}
<div class="act"><button class="fo" data-do="sheet">${w.follow}</button><button class="ms" data-do="sheet">${w.message}</button>${p.others.length ? `<button class="mo" data-do="more" aria-label="${w.suggested}">${ICON.down}</button>` : ''}</div>
${p.others.length ? `<div class="sug"><p>${w.suggested}</p><div>${p.others.map((a) => `<a data-do="link" href="/@${esc(a.username)}">${face(a)}${esc(a.name)}</a>`).join('')}</div></div>` : ''}
<nav>${tabs.map(([k]) => `<button data-do="tab" data-to="${k}"${k === 'waves' ? ' class="on"' : ''} aria-label="${k}">${ICON[k]}</button>`).join('')}</nav>
${tabs.map(([k, x]) => `<section id="${k}"${k === 'waves' ? ' class="on"' : ''}>${x}</section>`).join('')}
<div class="cta"><h2>${w.full}</h2><a class="go" data-do="app" href="luka:/${esc(inside)}">${w.open}<span class="hand">${ICON.hand}</span></a><button class="br" style="width:100%" data-do="login">${w.login}</button></div></main>
<div class="shade" data-do="shut"></div><div class="sheet" role="dialog" aria-label="${w.creators}"><button class="x" data-do="shut" aria-label="${w.close}">${ICON.close}</button>${face(p)}<h2>${w.creators}</h2><p>${w.use}</p><a class="go" data-do="app" href="luka:/${esc(inside)}">${w.open}</a><button class="br" style="width:100%;background:#26292f" data-do="login">${w.login}</button></div><div class="toast" role="status"></div><script>${SCRIPT}</script></body></html>`;
}
const WAVE = `body{height:100vh;height:100dvh;overflow:hidden}main{height:100%;min-height:0;background:#000}.stage{position:absolute!important;inset:0 0 78px;background:#000}.stage video,.stage img{width:100%;height:100%;object-fit:contain;display:block}.reel{display:flex;height:100%;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;direction:ltr}.reel::-webkit-scrollbar{display:none}.reel img{flex:none;scroll-snap-align:center}
.tap{position:absolute!important;inset:0 0 78px;z-index:2!important;width:100%;display:grid;place-items:center}.tap.reelon{inset:auto;left:50%;top:44%;width:92px;height:92px;margin-left:-46px}.tap svg{width:74px;height:74px;filter:drop-shadow(0 2px 10px rgba(0,0,0,.5));transition:opacity .2s}.playing .tap svg{opacity:0}
.fade{position:absolute!important;left:0;right:0;bottom:78px;height:240px;background:linear-gradient(transparent,rgba(0,0,0,.6));pointer-events:none}header{z-index:4!important}.rail{position:absolute!important;z-index:3!important;inset-inline-end:10px;bottom:104px;display:flex;flex-direction:column;gap:17px;align-items:center;text-align:center;font-size:12.500px;font-weight:700;text-shadow:0 0 5px rgba(0,0,0,.6)}.rail .face{width:50px;height:50px;font-size:20px;border:1.500px solid #fff}.rail svg{display:block;width:33px;height:33px;margin:0 auto 3px;filter:drop-shadow(0 1px 4px rgba(0,0,0,.45))}
.said{position:absolute!important;z-index:3!important;inset-inline-start:14px;inset-inline-end:84px;bottom:94px;text-shadow:0 0 5px rgba(0,0,0,.6)}.said b{font-size:17px}.said p{margin:6px 0 0;font-size:14.500px;line-height:1.45;unicode-bidi:plaintext;max-height:6em;overflow:hidden}.said .so{display:flex;align-items:center;gap:6px;margin-top:8px;font-size:13.500px;font-weight:700}.said .so svg{width:16px;height:16px;flex:none}
.foot{position:absolute!important;left:0;right:0;bottom:0;height:78px;padding:12px 14px;display:flex;gap:8px}.foot>*{flex:1}`;
const HEART = '<svg viewBox="0 0 24 24" fill="#fff"><path d="M12 21S2.800 15.200 2.800 8.700A5 5 0 0 1 12 6a5 5 0 0 1 9.200 2.700C21.200 15.200 12 21 12 21z"/></svg>';
const TALK = '<svg viewBox="0 0 24 24" fill="#fff"><path d="M12 3C6.500 3 2.500 6.500 2.500 11c0 2.500 1.300 4.700 3.400 6.200L5.500 21l4.200-2.200c.7.100 1.500.200 2.300.200 5.500 0 9.500-3.500 9.500-8S17.500 3 12 3z"/><circle cx="8" cy="11" r="1.300" fill="#333"/><circle cx="12" cy="11" r="1.300" fill="#333"/><circle cx="16" cy="11" r="1.300" fill="#333"/></svg>';
const PLAY = '<svg viewBox="0 0 24 24" fill="rgba(255,255,255,.92)"><path d="M7 4.500v15l12.500-7.500z"/></svg>';
const PLAYER = `(function(){var v=document.querySelector('video'),a=document.querySelector('audio'),b=document.body,on=false;function go(){on=!on;b.classList.toggle('playing',on);if(on){if(v)v.play();if(a){if(!v||a.currentTime<+a.dataset.at)a.currentTime=+a.dataset.at;a.volume=+a.dataset.vol;a.play()}}else{if(v)v.pause();if(a)a.pause()}}document.querySelector('.tap').addEventListener('click',go);if(v&&a)v.addEventListener('seeked',function(){if(v.currentTime<.3)a.currentTime=+a.dataset.at})})()`;

/** The original sound another wave was made with: its file and its maker's name. */
async function originalSound(db, id) {
  const s = (await db.select('app_waves', 'select=account_id,artist_id,own_sound_path&id=eq.' + id + '&limit=1').catch(() => []))?.[0]; if (!s?.own_sound_path) return null;
  const by = s.artist_id ? waveFace((await db.select('app_artists', 'select=name' + WAVE_FACE + '&id=eq.' + Number(s.artist_id) + '&limit=1').catch(() => []))?.[0]) : (await db.select('app_listeners', 'select=name&id=eq.' + Number(s.account_id) + '&limit=1').catch(() => []))?.[0];
  return { path: s.own_sound_path, by: by?.name || '' };
}
/** A wave anyone may watch, or null. */
export async function waveData(db, id, media) {
  const w = (await db.select('app_waves', 'select=id,kind,account_id,artist_id,video_path,poster_path,media,caption,title,track_id,sound_wave_id,sound_start,sound_volume,video_volume,likes,comments,shares,width,height,created_at&status=eq.live&visibility=eq.everyone&id=eq.' + Number(id) + '&limit=1').catch(() => []))?.[0];
  if (!w || (await pausedOnes(db)).has(Number(w.account_id))) return null;
  const [conf, artist, person, track, lent] = await Promise.all([
    db.select('app_wave_settings', 'select=private,hide_likes&account_id=eq.' + Number(w.account_id) + '&limit=1').then((r) => r?.[0] || {}).catch(() => ({ private: true })),
    w.artist_id ? db.select('app_artists', 'select=name,username,avatar_url,verified,owner' + WAVE_FACE + '&id=eq.' + Number(w.artist_id) + '&limit=1').then((r) => waveFace(r?.[0])).catch(() => null) : null,
    db.select('app_listeners', 'select=name,username,avatar_url,verified&id=eq.' + Number(w.account_id) + '&limit=1').then((r) => r?.[0]).catch(() => null),
    w.track_id ? db.select('app_tracks', 'select=id,title,media_url,artist_id&published=eq.1&private=eq.0&id=eq.' + Number(w.track_id) + '&limit=1').then((r) => r?.[0]).catch(() => null) : null,
    w.sound_wave_id && !w.track_id ? originalSound(db, Number(w.sound_wave_id)) : null,
  ]);
  const a = artist || person; if (!a || conf.private === true) return null;
  return { id: Number(w.id), photo: w.kind === 'photo', files: w.kind === 'photo' ? [w.video_path, ...(w.media || [])].map(media) : [media(w.video_path)], poster: media(w.poster_path || (w.kind === 'photo' ? w.video_path : '')), text: [w.title, w.caption].filter(Boolean).join('\n'),
    likes: conf.hide_likes === true ? null : w.likes, comments: w.comments, shares: w.shares, name: a.name || '', username: a.username || '', avatar: media(a.avatar_url || ''), verified: badge(a), owner: Boolean(Number(a.owner)),
    song: track?.media_url ? { title: track.title, url: media(track.media_url), at: Number(w.sound_start) || 0, volume: Number(w.sound_volume ?? 1) } : lent ? { by: lent.by, url: media(lent.path), at: Number(w.sound_start) || 0, volume: Number(w.sound_volume ?? 1) } : null, volume: Number(w.video_volume ?? 1), at: w.created_at };
}
export function waveHtml(p, { origin, lang }) {
  if (!p) return profileHtml(null, { origin, lang });
  const w = WORDS[lang]; const inside = '/wave?id=' + p.id; const page = origin + inside; const title = `${p.name}${p.username ? ` (@${p.username})` : ''} | LuKaWaves`; const about = p.text.slice(0, 200) || p.name;
  const face = p.avatar ? `<img class="face" src="${esc(p.avatar)}" alt="">` : `<span class="face no">${esc((p.name || '?').trim().charAt(0).toUpperCase())}</span>`;
  const act = (icon, n, label) => `<button data-do="sheet" aria-label="${label}">${icon}${n === null ? '' : short(n)}</button>`;
  return `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${esc(title)}</title><meta name="description" content="${esc(about)}"><meta name="theme-color" content="#000000"><meta name="color-scheme" content="dark">${APP_ICONS}<script>${SIGNED}</script><meta property="og:type" content="video.other"><meta property="og:site_name" content="LuKaWaves"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(about)}">${p.poster ? `<meta property="og:image" content="${esc(p.poster)}"><meta name="twitter:card" content="summary_large_image">` : ''}<link rel="canonical" href="${esc(page)}"><style>${STYLE}${WAVE}</style></head>
<body data-app="luka:/${esc(inside)}" data-missing="${esc(w.missing)}" data-copied="${esc(w.copied)}"><main><div class="stage">${p.photo ? `<div class="reel">${p.files.map((f) => `<img src="${esc(f)}" alt="">`).join('')}</div>` : `<video src="${esc(p.files[0])}" poster="${esc(p.poster)}" loop playsinline preload="metadata"${p.volume <= 0.01 ? ' muted' : ''}></video>`}</div>${p.song ? `<audio src="${esc(p.song.url)}" loop preload="none" data-at="${p.song.at}" data-vol="${Math.max(0, Math.min(1, p.song.volume))}"></audio>` : ''}
<div class="fade"></div><button class="tap${p.photo ? ' reelon' : ''}" aria-label="▶"${p.photo && !p.song ? ' hidden style="display:none"' : ''}>${PLAY}</button><header><button data-do="back" aria-label="${w.back}">${ICON.back}</button><button data-do="share" aria-label="${w.share}">${ICON.share}</button></header>
<div class="rail">${p.username ? `<a data-do="link" href="/@${esc(p.username)}">${face}</a>` : face}${act(HEART, p.likes, w.likes)}${act(TALK, p.comments, w.comments)}</div>
<div class="said"><a data-do="link" href="${p.username ? '/@' + esc(p.username) : '#'}"><b>${esc(p.name)}</b></a>${p.text ? `<p>${esc(p.text)}</p>` : ''}${p.song ? `<div class="so">${ICON.songs}<span>${esc(p.song.title ?? w.original + (p.song.by ? ' · ' + p.song.by : ''))}</span></div>` : ''}</div>
<div class="foot"><a class="go" data-do="app" href="luka:/${esc(inside)}">${w.open}</a><button class="br" style="margin:0" data-do="login">${w.login}</button></div></main>
<div class="shade" data-do="shut"></div><div class="sheet" role="dialog" aria-label="${w.creators}"><button class="x" data-do="shut" aria-label="${w.close}">${ICON.close}</button>${face}<h2>${w.creators}</h2><p>${w.use}</p><a class="go" data-do="app" href="luka:/${esc(inside)}">${w.open}</a><button class="br" style="width:100%;background:#26292f" data-do="login">${w.login}</button></div><div class="toast" role="status"></div><script>${SCRIPT};${PLAYER}</script></body></html>`;
}
export const langOf = (request) => (/^\s*ar\b/i.test(request?.headers?.get('accept-language') || '') ? 'ar' : 'en');
