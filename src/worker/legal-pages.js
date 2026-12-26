// app.lukahere.com/terms and /privacy: whole pages from the server, readable by anyone and without scripts. The words
// are the app's own (app/src/lib/legalText.ts).
import { DOCS } from '../../app/src/lib/legalText.ts';
import { APP_ICONS } from './brand.js';

const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** An address written in the words can be pressed. */
const words = (v) => esc(v).replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (m) => `<a dir="ltr" href="mailto:${m}">${m}</a>`);
const STYLE = `:root{color-scheme:light dark;--page:#fff;--text:#000;--soft:#5c6066;--line:#e4e6e9;--button:#eff0f3}
@media(prefers-color-scheme:dark){:root{--page:#000;--text:#fff;--soft:#9a9ea6;--line:#22242a;--button:#1d1f24}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--page);color:var(--text);font:16px/1.7 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"SF Arabic","Noto Sans Arabic",Tahoma,Arial,sans-serif}
.in{max-width:720px;margin:0 auto;padding:0 20px}
header .in{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:max(18px,env(safe-area-inset-top));padding-bottom:18px}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:19px;line-height:1}
.logo{width:36px;height:36px;background:var(--text);-webkit-mask:url(/assets/brand/mark.svg) center/contain no-repeat;mask:url(/assets/brand/mark.svg) center/contain no-repeat}
.lang{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:22px;background:var(--button);color:var(--text);font-weight:700;font-size:15px;text-decoration:none}
h1{font-size:clamp(28px,7vw,38px);line-height:1.25;margin:22px 0 4px}h2{font-size:19px;line-height:1.4;margin:28px 0 4px}p{margin:0;overflow-wrap:anywhere}
.soft{color:var(--soft);font-size:14px}main a,footer a{color:var(--text)}
footer{margin-top:44px;border-top:1px solid var(--line)}footer .in{padding-top:20px;padding-bottom:max(32px,env(safe-area-inset-bottom));display:flex;gap:22px;flex-wrap:wrap;font-size:15px}
footer a{padding:8px 0}footer [aria-current]{font-weight:700;text-decoration:none}a:focus-visible{outline:2px solid var(--text);outline-offset:3px}`;

export function legalPage(request, url, name) {
  const asked = url.searchParams.get('lang');
  const lang = asked === 'ar' || asked === 'en' ? asked : /^\s*ar\b/i.test(request.headers.get('accept-language') || '') ? 'ar' : 'en';
  const other = lang === 'ar' ? 'en' : 'ar'; const d = DOCS[name][lang]; const here = url.origin + '/' + name;
  const link = (n) => `<a href="/${n}?lang=${lang}"${n === name ? ' aria-current="page"' : ''}>${esc(DOCS[n][lang].title)}</a>`;
  const html = `<!doctype html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(d.title)} · LuKaWaves</title>
<meta name="description" content="${esc(d.title)} · LuKaWaves">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">
<link rel="canonical" href="${esc(here)}"><link rel="alternate" hreflang="en" href="${esc(here)}?lang=en"><link rel="alternate" hreflang="ar" href="${esc(here)}?lang=ar">
${APP_ICONS}
<style>${STYLE}</style>
</head>
<body>
<header><div class="in"><div class="brand" dir="ltr"><span class="logo" aria-hidden="true"></span>LuKaWaves</div><a class="lang" lang="${other}" hreflang="${other}" href="/${name}?lang=${other}">${other === 'ar' ? 'العربية' : 'English'}</a></div></header>
<main class="in">
<h1>${esc(d.title)}</h1>
<p class="soft">${esc(d.updated)}</p>
${d.parts.map(([h, p]) => `<section><h2>${esc(h)}</h2><p>${words(p)}</p></section>`).join('\n')}
</main>
<footer><div class="in">${link('terms')}${link('privacy')}</div></footer>
</body>
</html>`;
  return new Response(request.method === 'HEAD' ? null : html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', vary: 'accept-language' } });
}
