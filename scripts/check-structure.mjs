import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const admin=read('public/admin.html');
const adminDir=new URL('../public/assets/admin/',import.meta.url);
const listJs=(dir)=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?listJs(new URL(e.name+'/',dir)):e.name.endsWith('.js')?[new URL(e.name,dir)]:[]);
const adminFiles=listJs(adminDir);
const frontendSource=adminFiles.map(f=>readFileSync(f,'utf8')).join('\n');
const appSource=read('public/assets/admin/app.js');
const adminCss=read('public/assets/admin/platform.css')+read('public/assets/admin/pages.css');
const pageIds=['home','work','credits','player','files','website','profile','accounts','numbers','promo','milestones','youtube','tickets','team','history','server'];
const worker=read('src/worker/index.js');
const entry=read('worker.js');
const wrangler=read('wrangler.toml');
const publicHtml=read('public/index.html');
const publicScript=readdirSync(new URL('../public/js/',import.meta.url)).filter(f=>f.endsWith('.js')).sort().map(f=>read('public/js/'+f)).join('\n');
const ticketScript=read('public/ticket.js');
const profileCss=read('public/css/profile.css');
const inviteHtml=read('public/accept-invite.html');
const migration=read('supabase/migrations/20261107121151_studio_team_access.sql');
const pkg=JSON.parse(read('package.json'));

assert.ok(!publicHtml.includes('id="email"')&&worker.includes("const email = ''; // Public tickets no longer collect email."),'Public ticket submission must not collect email while preserving legacy DB compatibility.');
assert.ok(!publicScript.includes('data.message.length < 10')&&worker.includes("const message = cleanText(body.message, 50000);"),'Ticket messages must accept short messages without a 10-character minimum.');
const ticketPage=read('public/ticket.html');
assert.ok(read('public/css/ticket.css').includes('.ticket-summary')&&ticketPage.includes('savedTicketsView')&&ticketPage.includes('ticket-glass'),'Ticket page must provide its dark-glass detail view, saved-ticket list and fresh script version.');
assert.ok(!publicHtml.includes('id="subject"')&&!publicHtml.includes('Track it here')&&!publicHtml.includes('collaboration request')&&!ticketScript.includes('تعاون'),'Public ticket creation must not show irrelevant subject categories or tracking prompts.');
assert.ok(!ticketScript.includes('adminUpdateStatus')&&ticketScript.includes("statusSelect.addEventListener('change'")&&ticketScript.includes("JSON.stringify({status:selectedStatus})")&&worker.includes("const verification = await supabase.select('tickets','select=id,status&id=eq.'+id+'&limit=1')"),'Ticket status must autosave on selection and be verified against the database.');
assert.ok(!ticketPage.includes('TRACK YOUR TICKET')&&!ticketPage.includes('Track your ticket'),'Ticket page must not show redundant tracking prompts.');
assert.ok(publicScript.includes('show(first, options.autoplay ?? !PREVIEW_MODE)')&&publicScript.includes('fileEngine')&&!publicScript.includes('AudioContext')&&!publicScript.includes("event.target !== audio"),'Frequency playback must use native audio for background reliability without pausing on unrelated media.');

for(const route of ['/api/login','/api/team/login','/api/team/accept','/api/session','/api/admin/team','/api/admin/team/invite','/api/admin/content','/api/admin/settings','/api/admin/studio-library','/api/admin/analytics','/api/admin/metrics/import','/api/admin/media','/api/admin/tickets','/api/admin/diagnostics','/api/admin/activity','/api/admin/youtube/status']){
  assert.ok(worker.includes(route),'Missing Worker route: '+route);
}
assert.ok(worker.includes('getAdminSession')&&worker.includes("role==='analyst'")&&worker.includes("role==='support'")&&worker.includes("role==='editor'"),'Worker must enforce server-side role-based access');
assert.ok(worker.includes("auth/v1/invite?redirect_to=")&&worker.includes("auth/v1/token?grant_type=password"),'Team access must use Supabase Auth invitations and password login');
assert.ok(worker.includes("'profile_config'")&&worker.includes("['profile_config', 'app_config'].includes(key) ? 12000"),'Worker must persist structured artist profile config');
assert.ok(worker.includes("from './supabase-db.js'")&&!/env\.DB/.test(worker),'Worker must use Supabase rather than D1');
assert.ok(entry.includes("./src/worker/index.js")&&wrangler.includes('main = "worker.js"'),'Worker entrypoint must remain intact');

assert.ok(publicHtml.includes('/css/profile.css')&&profileCss.includes('.lpe-spread')&&profileCss.includes('.lpe-photo'),'Public website must load the artist profile visual system');
assert.ok(publicScript.includes('renderArtistProfile(s)')&&publicScript.includes('lukaProfileExperience'),'Public site must render the profile configuration');
assert.ok(publicScript.includes('lpe-effect-')&&publicScript.includes('lpe-layout-'),'Artist profile must honour the effect and card style chosen in the Studio');
assert.ok(inviteHtml.includes('/api/team/accept')&&inviteHtml.includes('access_token'),'Invitation acceptance must create a password and establish a Worker session');
assert.ok(migration.includes('CREATE TABLE IF NOT EXISTS public.studio_members')&&migration.includes('ENABLE ROW LEVEL SECURITY'),'Team membership must be stored in an RLS-protected Supabase table');
assert.ok(migration.includes('GRANT ALL ON TABLE public.studio_members TO service_role')&&migration.includes('REVOKE ALL ON TABLE public.studio_members FROM anon, authenticated'),'Only service_role may access team membership records');
assert.ok(pkg.scripts.check.includes('check:syntax')&&pkg.scripts['check:syntax'].includes('scripts/check-modules.mjs')&&pkg.scripts['check:syntax'].includes('scripts/check-modules.mjs'),'CI must syntax-check all Studio modules and public profile code');


assert.ok(publicScript.includes('initializeProfileAudio'),'Artist profile keeps its playlist player');
assert.ok(publicScript.includes('data-lpe-prev')&&publicScript.includes('data-lpe-next')&&publicScript.includes('data-lpe-seek'),'Artist audio player must provide playlist navigation and seeking');

assert.ok(/<script type="module" src="\/assets\/admin\/app\.js/.test(admin)&&admin.includes('/assets/admin/platform.css')&&admin.includes('/assets/admin/pages.css'),'Admin must load the module entry point and both stylesheets');
assert.ok(!/<script src="\/assets\/admin\//.test(admin),'Admin must not load classic scripts');
const pageIndex=read('public/assets/admin/pages/index.js');
for(const id of pageIds){
  const file=read('public/assets/admin/pages/'+id+'.js');
  assert.ok(pageIndex.includes("from './"+id+".js'"),'Page not registered: '+id);
  assert.ok(file.includes("id: '"+id+"'")&&file.includes('export default')&&/access: '/.test(file)&&/load[,(]/.test(file),'Page must follow the page contract: '+id);
}
assert.ok(appSource.includes('startRouter')&&appSource.includes('loginForm')&&frontendSource.includes("'/api/team/login'")&&frontendSource.includes("'/api/login'"),'Owner and team login paths must be wired');
assert.ok(frontendSource.includes('AbortController'),'Navigation must abort stale page requests');
assert.ok(read('public/assets/admin/pages/tickets.js').includes('/ticket.html?id=')&&read('public/assets/admin/pages/tickets.js').includes('&admin=1'),'Ticket list must open the full ticket page in admin mode');
assert.ok(adminCss.includes('.sidebar.open'),'Studio must have a responsive mobile navigation drawer');
assert.ok(adminCss.includes('--glass')||adminCss.includes('backdrop-filter'),'Studio keeps its glass styling');
for(const endpoint of ['/api/admin/content','/api/admin/analytics','/api/admin/metrics/import','/api/admin/releases/','/api/admin/studio-library','/api/admin/media','/api/admin/campaigns','/api/admin/milestones','/api/admin/youtube/status','/api/admin/settings','/api/admin/tickets','/api/admin/activity','/api/admin/diagnostics','/api/admin/team']){
  assert.ok(frontendSource.includes(endpoint),'Studio frontend missing API integration: '+endpoint);
}
assert.ok(frontendSource.includes('xhr.upload.onprogress'),'Uploads must report real progress');
assert.ok(!/SUPABASE_SERVICE_ROLE_KEY\s*=/.test(frontendSource+publicScript),'Supabase service key must never be in browser code');
assert.ok(frontendSource.includes("setRequestHeader('Content-Range'")&&frontendSource.includes('8 * 1024 * 1024'),'YouTube upload must use resumable byte-range chunks');
assert.ok(!/innerHTML\s*=/.test(read('public/assets/admin/pages/home.js')),'Pages render through the html template, not raw innerHTML');

assert.ok(!worker.includes('message.length < 2')&&!ticketScript.includes('GMT+3'),'Ticket replies allow one character and show local time only.');
console.log('LuKa Studio platform structure checks passed.');
