import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const admin=read('public/admin.html');
const platform=read('public/assets/admin/admin.js');
const sectionNames=["overview","analytics","releases","catalog","library","media","campaigns","milestones","youtube","profile","builder","links","inbox","team","activity","system"];
const sectionSources=Object.fromEntries(sectionNames.map(name=>[name,read('public/assets/admin/sections/'+name+'.js')]));
const platformCss=read('public/assets/admin/platform.css');
const sectionCss=read('public/assets/admin/sections/sections.css');
const youtubeSection=read('public/assets/admin/sections/youtube.js');
const teamSection=read('public/assets/admin/sections/team.js');
const profileSection=read('public/assets/admin/sections/profile.js');
const overviewSection=read('public/assets/admin/sections/overview.js');
const analyticsSection=read('public/assets/admin/sections/analytics.js');
const catalogSection=read('public/assets/admin/sections/catalog.js');
const releasesSection=read('public/assets/admin/sections/releases.js');
const campaignsSection=read('public/assets/admin/sections/campaigns.js');
const milestonesSection=read('public/assets/admin/sections/milestones.js');
const librarySection=read('public/assets/admin/sections/library.js');
const mediaSection=read('public/assets/admin/sections/media.js');
const builderSection=read('public/assets/admin/sections/builder.js');
const linksSection=read('public/assets/admin/sections/links.js');
const inboxSection=read('public/assets/admin/sections/inbox.js');
const activitySection=read('public/assets/admin/sections/activity.js');
const systemSection=read('public/assets/admin/sections/system.js');
const worker=read('src/worker/index.js');
const entry=read('worker.js');
const wrangler=read('wrangler.toml');
const publicHtml=read('public/index.html');
const publicScript=read('public/website/runtime/site-runtime.js');
const publicEntry=read('public/website/core/app.js');
const publicStyles=read('public/website/styles/site.css');
const ticketScript=read('public/ticket.js');
const profileCss=read('public/assets/artist-profile.css');
const artistProfileModule=read('public/website/sections/artist-profile.js');
const navigationPreferencesModule=read('public/website/sections/navigation-preferences.js');
const visualInteractionsModule=read('public/website/sections/visual-interactions.js');
const ticketFormModule=read('public/website/sections/ticket-form.js');
const youtubeIntegrationModule=read('public/website/sections/youtube-integration.js');
const audioPlayerModule=read('public/website/sections/audio-player.js');
const frequencyDeckModule=read('public/website/sections/frequency-deck.js');
const inviteHtml=read('public/accept-invite.html');
const migration=read('supabase/migrations/20261107000200_studio_team_access.sql');
const pkg=JSON.parse(read('package.json'));

assert.ok(admin.includes('/assets/admin/admin.js')&&admin.includes('/assets/admin/platform.css'),'Admin must load the modular Studio platform');
for(const pageName of sectionNames) assert.ok(admin.indexOf('/sections/'+pageName+'.js')>=0&&admin.indexOf('/sections/'+pageName+'.js')<admin.indexOf('/assets/admin/admin.js'),'Section must load before core: '+pageName);
assert.ok(admin.includes('/assets/admin/sections/sections.css')&&platform.includes("$('#page').dataset.section=k")&&sectionCss.includes('#page[data-section="overview"]')&&sectionCss.includes('#page[data-section="system"]'),'Every Studio section must receive scoped page styling.');
assert.ok(!platform.includes('async function loadCatalog')&&!platform.includes('async function loadCampaigns')&&!platform.includes('async function loadYoutube')&&!platform.includes('async function loadTeam')&&!platform.includes('async function loadProfile'),'Feature page implementations must live outside the routing core');
assert.ok(!admin.includes('control-room.js')&&!admin.includes('control-room.css'),'Admin must not load the retired monolithic control room');
assert.ok(admin.includes('admin.js?v=20261108-support-fix-01')&&!admin.includes('/modules/insights.js'),'Studio must load the current core and independent analytics sections, not the retired combined insights module');
assert.ok(admin.includes('loginForm')&&platform.includes("api(team?'/api/team/login':'/api/login'"),'Owner and team login paths must be wired');
assert.ok(platform.includes('pageLoadSequence')&&platform.includes('pageSignal'),'Admin navigation must abort stale section reads and ignore late responses.');
assert.ok(inboxSection.includes('href="/ticket.html?id=')&&inboxSection.includes('&admin=1'),'Ticket inbox must open the full ticket conversation page in admin mode.');
assert.ok(!publicHtml.includes('id="email"')&&worker.includes("const email = ''; // Public tickets no longer collect email."),'Public ticket submission must not collect email while preserving legacy DB compatibility.');
assert.ok(!publicScript.includes('data.message.length < 10')&&worker.includes("const message = cleanText(body.message, 50000);"),'Ticket messages must accept short messages without a 10-character minimum.');
assert.ok(!worker.includes("message.length < 2")&&!sectionSources.inbox.includes('x.email'),'Ticket replies must allow one-character messages and omit email from the inbox.');
const ticketPage=read('public/ticket.html');
assert.ok(ticketPage.includes('.ticket-summary')&&ticketPage.includes('savedTicketsView')&&ticketPage.includes('ticket-workspace-04'),'Ticket page must provide its dark-glass detail view, saved-ticket list and fresh script version.');
assert.ok(!publicHtml.includes('id="subject"')&&!publicHtml.includes('Track it here')&&!publicHtml.includes('collaboration request')&&!ticketScript.includes('تعاون'),'Public ticket creation must not show irrelevant subject categories or tracking prompts.');
assert.ok(!ticketScript.includes('GMT+3')&&!inboxSection.includes('GMT+3'),'Ticket timestamps must show local time only without a timezone suffix.');
assert.ok(!ticketScript.includes('adminUpdateStatus')&&ticketScript.includes("statusSelect.addEventListener('change'")&&ticketScript.includes("JSON.stringify({status:selectedStatus})")&&worker.includes("const verification = await supabase.select('tickets','select=id,status&id=eq.'+id+'&limit=1')"),'Ticket status must autosave on selection and be verified against the database.');
assert.ok(!ticketPage.includes('TRACK YOUR TICKET')&&!ticketPage.includes('Track your ticket'),'Ticket page must not show redundant tracking prompts.');
assert.ok(frequencyDeckModule.includes('renderTrack(0, true)')&&!frequencyDeckModule.includes('AudioContext')&&!frequencyDeckModule.includes('event.target !== audio'),'Frequency playback must use native audio for background reliability without pausing on unrelated media.');
assert.ok(platform.includes("const pages={")&&platform.includes('team:loadTeam'),'Studio page registry must include team management');
assert.ok(platform.includes('library:loadLibrary')&&!platform.includes('loadLibraryPage'),'Library route must reference the exported module function; an unresolved identifier here prevents the entire login bootstrap from running');
for(const page of sectionNames){
  assert.ok(admin.includes('/sections/'+page+'.js'), 'Admin shell missing section entry: '+page);
  assert.ok(sectionSources[page].includes('LuKaStudioSections.'+page), 'Section entry missing its own registry: '+page);
  const directRoutes={overview:'overview:loadOverview',analytics:'analytics:loadAnalytics',releases:'releases:loadReleases',catalog:'catalog:loadCatalog',library:'library:loadLibrary',media:'media:loadMedia',campaigns:'campaigns:loadCampaigns',milestones:'milestones:loadMilestones',youtube:'youtube:loadYoutube',profile:'profile:loadProfile',builder:'builder:loadBuilder',links:'links:loadLinks',inbox:'inbox:loadInbox',team:'team:loadTeam',activity:'activity:loadActivity',system:'system:loadSystem'};
  assert.ok(platform.includes(directRoutes[page]), 'Core route missing section binding: '+page);
}
const frontendSource=platform+Object.values(sectionSources).join('\\n')+overviewSection+analyticsSection+catalogSection+releasesSection+campaignsSection+milestonesSection+librarySection+mediaSection+builderSection+linksSection+activitySection+systemSection;
for(const endpoint of ['/api/admin/content','/api/admin/analytics','/api/admin/metrics/import','/api/admin/releases/','/api/admin/studio-library','/api/admin/media','/api/admin/campaigns','/api/admin/milestones','/api/admin/youtube/status','/api/admin/settings','/api/admin/tickets','/api/admin/activity','/api/admin/diagnostics','/api/admin/team']){
  assert.ok(frontendSource.includes(endpoint),'Studio frontend missing API integration: '+endpoint);
}
assert.ok(mediaSection.includes('xhr.upload.onprogress')&&mediaSection.includes('new FormData()'),'Media vault must upload real files with progress');
assert.ok(analyticsSection.includes('parseCsv')&&analyticsSection.includes('/api/admin/metrics/import'),'Audience analytics must own CSV parsing and report import.');
assert.ok(overviewSection.includes('async function loadOverview')&&overviewSection.includes('healthSummary'),'Overview must own its page rendering and system summary.');
assert.ok(profileSection.includes('profileExperienceForm')&&profileSection.includes('profile_config'),'Artist profile editor must persist its structured configuration');
assert.ok(platform.includes('commandPalette')&&platform.includes('metaKey')&&platform.includes('ctrlKey'),'Command palette must support keyboard shortcuts');
assert.ok(platformCss.includes('@media(max-width:800px)')&&platformCss.includes('.sidebar.open'),'Studio must have a responsive mobile navigation drawer');

for(const route of ['/api/login','/api/team/login','/api/team/accept','/api/session','/api/admin/team','/api/admin/team/invite','/api/admin/content','/api/admin/settings','/api/admin/studio-library','/api/admin/analytics','/api/admin/metrics/import','/api/admin/media','/api/admin/tickets','/api/admin/diagnostics','/api/admin/activity','/api/admin/youtube/status']){
  assert.ok(worker.includes(route),'Missing Worker route: '+route);
}
assert.ok(worker.includes('getAdminSession')&&worker.includes("role==='analyst'")&&worker.includes("role==='support'")&&worker.includes("role==='editor'"),'Worker must enforce server-side role-based access');
assert.ok(worker.includes("auth/v1/invite?redirect_to=")&&worker.includes("auth/v1/token?grant_type=password"),'Team access must use Supabase Auth invitations and password login');
assert.ok(worker.includes("'profile_config'")&&worker.includes("key === 'profile_config' ? 12000"),'Worker must persist structured artist profile config');
assert.ok(worker.includes("from './supabase-db.js'")&&!/env\.DB/.test(worker),'Worker must use Supabase rather than D1');
assert.ok(!/SUPABASE_SERVICE_ROLE_KEY\s*=/.test(frontendSource+publicScript),'Supabase service key must never be in browser code');
assert.ok(entry.includes("./src/worker/index.js")&&wrangler.includes('main = "worker.js"'),'Worker entrypoint must remain intact');

const publicStyleModules=['base.css','interface.css','sections.css','responsive.css','refinements.css'].map(name=>read('public/website/styles/'+name));
const publicStyleLinks=['/website/styles/base.css','/website/styles/interface.css','/website/styles/sections.css','/website/styles/responsive.css','/website/styles/refinements.css'].filter(path=>publicHtml.includes(path));
assert.deepEqual(publicStyleLinks,['/website/styles/base.css','/website/styles/interface.css','/website/styles/sections.css','/website/styles/responsive.css','/website/styles/refinements.css'],'Public CSS modules must load in cascade order');
assert.equal(publicStyleModules.join(''),publicStyles,'Modular CSS must preserve the original stylesheet byte-for-byte');
assert.ok(publicHtml.includes('artist-profile.css')&&profileCss.includes('.lpe-card'),'Public website must retain the artist profile visual system');
assert.ok(publicHtml.includes('/website/core/app.js')&&publicEntry.includes('../runtime/site-runtime.js'),'Public homepage must load its isolated runtime entry point');
assert.ok(publicScript.includes('createNavigationPreferences({ $, $$, createElement, debounce, prefersReducedMotion, SELECTORS })')&&navigationPreferencesModule.includes('HeaderNavigationMotion')&&navigationPreferencesModule.includes('Preferences'),'Public header navigation and preferences must run from their own module');
assert.ok(publicScript.includes('createVisualInteractions({')&&visualInteractionsModule.includes('export function createVisualInteractions')&&visualInteractionsModule.includes('const Preloader = {')&&visualInteractionsModule.includes('const SmoothScroll = {'),'Public visual interactions must live in an injected, independent module.');
assert.ok(!publicScript.includes('const Preloader = {')&&!publicScript.includes('const Cursor = {')&&!publicScript.includes('const SmoothScroll = {'),'Public runtime must not duplicate visual interaction implementations.');
assert.ok(publicScript.includes('createTicketForm({ CONFIG, SELECTORS, $, $$, fetchJSON, logError, MyTickets })')&&ticketFormModule.includes('export function createTicketForm')&&ticketFormModule.includes('async handleSubmit(e)'),'Public support ticket workflow must live in its own injected module.');
assert.ok(publicScript.includes('createYouTubeIntegration({ CONFIG, SELECTORS, $, fetchJSON, logError, escapeHtml, safeURL, formatNumber })')&&youtubeIntegrationModule.includes('export function createYouTubeIntegration')&&youtubeIntegrationModule.includes('renderMainPlayer(video'),'YouTube integration must live in its own injected module.');
assert.ok(!publicScript.includes('const TicketForm = {')&&!publicScript.includes('const YouTube = {'),'Public runtime must delegate ticket and YouTube features to section modules.');
assert.ok(publicScript.includes('createAudioPlayer({ SELECTORS, $, safeURL, logError, formatTime })')&&audioPlayerModule.includes('export function createAudioPlayer')&&audioPlayerModule.includes('playCurrent()'),'Featured audio/video player must live in its own injected module.');
assert.ok(!publicScript.includes('const Player = {'),'Public runtime must delegate featured media playback to the audio player module.');
assert.ok(publicScript.includes('initializeFrequencyDeck(audioItems, { $, safeURL })')&&frequencyDeckModule.includes('export function initializeFrequencyDeck')&&frequencyDeckModule.includes('const fadeDuration = 2400')&&frequencyDeckModule.includes('unlockOnFirstGesture'),'Frequencies deck must be isolated while retaining the existing fade and first-gesture playback fallback.');
assert.ok(!publicScript.includes("const playerRoot = $('#frequencyDeck')"),'Public runtime must not own the frequency deck implementation.');
assert.ok(publicScript.includes("createArtistProfile({ safeURL, escapeHtml, logError })")&&artistProfileModule.includes('renderArtistProfile(settings)')&&artistProfileModule.includes('lukaProfileExperience'),'Public site must load its isolated artist profile module');
assert.ok(artistProfileModule.includes('lpe-effect-')&&artistProfileModule.includes('data-lpe-tilt'),'Artist profile must support motion presets and 3D tilt');
assert.ok(inviteHtml.includes('/api/team/accept')&&inviteHtml.includes('access_token'),'Invitation acceptance must create a password and establish a Worker session');
assert.ok(migration.includes('CREATE TABLE IF NOT EXISTS public.studio_members')&&migration.includes('ENABLE ROW LEVEL SECURITY'),'Team membership must be stored in an RLS-protected Supabase table');
assert.ok(migration.includes('GRANT ALL ON TABLE public.studio_members TO service_role')&&migration.includes('REVOKE ALL ON TABLE public.studio_members FROM anon, authenticated'),'Only service_role may access team membership records');
assert.ok(pkg.scripts.check.includes('check:syntax')&&pkg.scripts['check:syntax'].includes('public/assets/admin/sections/overview.js')&&pkg.scripts['check:syntax'].includes('public/assets/admin/sections/analytics.js')&&pkg.scripts['check:syntax'].includes('public/assets/admin/sections/activity.js')&&pkg.scripts['check:syntax'].includes('public/assets/admin/sections/system.js')&&pkg.scripts['check:syntax'].includes('public/assets/admin/sections/system.js')&&pkg.scripts['check:syntax'].includes('public/script.js'),'CI must syntax-check all Studio modules and public profile code');

assert.ok(platform.includes('ytUploadForm:uploadYoutubeVideo')&&youtubeSection.includes("api('/api/admin/youtube/upload-session'"), 'YouTube Studio must wire the real upload-session API');
assert.ok(youtubeSection.includes("setRequestHeader('Content-Range'")&&youtubeSection.includes('chunkSize=8*1024*1024'), 'YouTube upload must use resumable byte-range chunks');

assert.ok(artistProfileModule.includes('applyPointerPose')&&artistProfileModule.includes('initializeProfileAudio'),'Artist profile must provide its original tilt and playlist audio interactions');
assert.ok(!/guns\\.lol|6sfy/i.test(publicScript+artistProfileModule+profileCss+read('THIRD_PARTY_NOTICES.md')),'Public profile must not retain external profile-clone code or attribution');
assert.ok(artistProfileModule.includes('data-lpe-prev')&&artistProfileModule.includes('data-lpe-next')&&artistProfileModule.includes('data-lpe-seek'),'Artist audio player must provide playlist navigation and seeking');
assert.ok(profileSection.includes('Playlist tracks (one per line')&&profileSection.includes('playlist,bio:'),'Artist profile builder must persist multiple audio tracks');

console.log('LuKa Studio platform structure checks passed.');
