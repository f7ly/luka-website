// Builds the app for the browser: app.lukahere.com (public/web), also shown in LuKa Studio. Static hosts skip folders named node_modules,
// so the fonts and icons move to assets/m.
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// The look that was picked (or the phone's) from the very first moment, before the app itself has loaded.
const FIRST = "(function(){var a='';try{a=localStorage.getItem('luka.lookReset')&&localStorage.getItem('luka.appearance')||''}catch(e){}var l=a==='light'||(a!=='dark'&&matchMedia('(prefers-color-scheme: light)').matches),r=document.documentElement,m=document.querySelector('meta[name=theme-color]');if(l){r.style.setProperty('--first','#f6f6f7');r.style.colorScheme='light';if(m)m.content='#f6f6f7'}})()";

// Opened at the app's own address, it goes in at Waves: said before the app reads the address. Read again or gone back to, the page stays where it was.
const HOME = "(function(){try{var n=performance.getEntriesByType('navigation')[0],h=n&&n.type;if(location.pathname==='/'&&!/[?&]music\\b/.test(location.search)&&h!=='reload'&&h!=='back_forward'){history.replaceState(history.state,'','/waves'+location.search+location.hash);window.lukaHome=1}}catch(e){}})();";

const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});

for (const [folder, base] of [['web', '']]) {
  const out = new URL(`../public/${folder}/`, import.meta.url).pathname;
  rmSync(out, { recursive: true, force: true });
  execSync(`npx expo export --platform web --output-dir ${out}`, { stdio: 'inherit', env: { ...process.env, LUKA_BASE_URL: base } });
  // The page keeps to the screen it's on: never wider, never zoomed out, under the notch and bars, no bounce or grey taps.
  const page = join(out, 'index.html');
  writeFileSync(page, readFileSync(page, 'utf8').replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, viewport-fit=cover" />')
    .replace('</head>', `<script>${FIRST};${HOME}</script>` + '<style>input,textarea{outline:none}html{direction:ltr;-webkit-text-size-adjust:100%;text-size-adjust:100%}html,body{background:var(--first,#000);overflow:hidden;overscroll-behavior:none;width:100%;max-width:100vw}#root{width:100%;max-width:100vw;min-width:0;overflow:hidden}@supports(height:100dvh){html,body,#root{height:100dvh}}video{width:100%;height:100%}video::-webkit-media-controls-start-playback-button{display:none!important}[aria-modal="true"]{left:var(--at,0)!important;right:auto!important;width:var(--col,100%)!important}body{-webkit-tap-highlight-color:transparent;-webkit-font-smoothing:antialiased}</style></head>'));
  const from = join(out, 'assets/node_modules');
  if (existsSync(from)) renameSync(from, join(out, 'assets/m'));
  for (const file of walk(out).filter((path) => /\.(js|html|json|css)$/.test(path))) {
    const text = readFileSync(file, 'utf8');
    if (text.includes('assets/node_modules/')) writeFileSync(file, text.replaceAll('assets/node_modules/', 'assets/m/'));
  }
  console.log(`Web app ready in public/${folder}`);
}
