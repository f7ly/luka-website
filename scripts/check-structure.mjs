import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const html=read('public/admin.html'),js=read('public/assets/admin/control-room.js'),css=read('public/assets/admin/control-room.css'),worker=read('src/worker/index.js'),entry=read('worker.js'),wrangler=read('wrangler.toml');
assert.ok(html.includes('control-room.js')&&html.includes('control-room.css'),'Admin must load the rebuilt application assets');
assert.ok(js.includes("api('/api/admin/content')")&&js.includes("api('/api/admin/settings')"),'Admin must use the protected CMS APIs');
for(const route of ['/api/admin/content','/api/admin/settings','/api/admin/studio-library','/api/admin/analytics','/api/admin/media','/api/admin/tickets','/api/admin/diagnostics','/api/admin/activity','/api/admin/youtube/status','releaseMetadataMatch = path.match'])assert.ok(worker.includes(route),'Missing Worker API: '+route);
assert.ok(js.includes("'/api/admin/upload'")&&worker.includes("path === '/api/admin/upload'"),'Uploads must use the Supabase-backed API');
assert.ok(worker.includes("from './supabase-db.js'")&&!/env\.DB/.test(worker),'Worker must use Supabase, not D1');
assert.ok(!/SUPABASE_SERVICE_ROLE_KEY\s*=/.test(js),'Service role key must never be in browser code');
assert.ok(entry.includes("./src/worker/index.js")&&wrangler.includes('main = "worker.js"'),'Worker entrypoint must remain intact');
assert.ok(css.includes('@media(max-width:700px)'),'Admin must remain mobile responsive');
assert.ok(js.includes("data-form=\"yt-upload\"")&&js.includes("/api/admin/youtube/upload-session"),'YouTube upload workflow must be present');
assert.ok(js.includes("data-form=\"ambience\"")&&js.includes("background_audio_enabled"),'Background sound controls must be present');
assert.ok(js.includes("data-form=\"media-upload\"")&&js.includes("/api/admin/upload"),'Media upload workflow must be present');
assert.ok(js.includes("user_replies")&&js.includes("data-form=\"ticket\""),'Support inbox must show replies and allow ticket updates');

// Every visible admin action must have a delegated handler.
const actionNames = [...js.matchAll(/data-action="([a-z-]+)"/g)].map(match => match[1]);
const handledActions = [...js.matchAll(/a==='([a-z-]+)'/g)].map(match => match[1]);
for (const action of actionNames.filter(action => !['bulk-publish','bulk-unpublish','bulk-delete'].includes(action))) assert.ok(handledActions.includes(action), 'Unwired admin action: ' + action);
assert.ok(js.includes("['bulk-publish','bulk-unpublish','bulk-delete'].includes(a)"), 'Bulk content actions must be handled');
assert.ok(js.includes("S.youtube.connected?'youtube-disconnect':'youtube-connect'"), 'YouTube connection action must be wired');
assert.ok(js.includes("a==='load-more-media'") && js.includes("mediaCursor"), 'Media pagination must be wired');
assert.ok(js.includes("a==='preview-link'")&&js.includes("/api/media/preview?url="), 'Content platform link preview must be wired');
assert.ok(js.includes('visualPresets')&&js.includes('cropVisualFile')&&js.includes('visualCropCanvas'), 'Visual image crop presets and export must be present');
assert.ok(js.includes('safeAssetUrl')&&js.includes("startsWith('/media/uploads/')"), 'Existing Supabase media paths must remain valid artwork URLs');
assert.ok(js.includes('resetVisualCrop()')&&js.includes('visualBitmap?.close'), 'Visual crop bitmap must be released when leaving the editor');
assert.ok(js.includes("for(let key of ['youtube','instagram','x','spotify','apple_music','music_link_url'])")&&js.includes("for(let key of ['spotify_url','apple_music_url','youtube_music_url','soundcloud_url','tidal_url'])"), 'Artist and release links must be validated before saving');
assert.ok(js.includes('Metadata completeness:')&&js.includes("a==='export-releases'")&&js.includes("a==='export-activity'"), 'Release completeness and report exports must be present');

assert.ok(js.includes("a==='copy-media'")&&js.includes('navigator.clipboard'), 'Media copy-link action must be wired');
assert.ok(js.includes("a==='preview-library'")&&js.includes("a==='duplicate-library'")&&js.includes("a==='toggle-library'"), 'Studio library preview, duplicate and publish actions must be wired');
assert.ok(js.includes("['bulk-publish','bulk-unpublish','bulk-delete'].includes(a)")&&js.includes("$('[data-select-content]')"), 'Bulk content controls must use the visible selection');
assert.ok(js.includes('safeExternal')&&js.includes("u.protocol==='https:'"), 'External links must be restricted to HTTPS');

assert.ok(js.includes("ticketFilter") && js.includes("status==='all'"), 'Ticket status filter must be wired');
assert.ok(js.includes("Promise.allSettled"), 'Dashboard must tolerate partial service failures');
assert.ok(js.includes("d.errors||{}") && js.includes("d.checkedAt"), 'Diagnostics must show table errors and timestamp');
assert.ok(js.includes("d.detail") && js.includes("d.error"), 'API client must expose actionable server errors');
assert.ok(!/Access inactive/i.test(js), 'Admin must not ship inactive-access placeholder copy');
assert.ok(!html.includes('/assets/admin/admin.js'), 'Admin must not load the legacy admin bundle');
assert.ok(js.includes('xhr.upload.onprogress')&&js.includes('xhr.timeout=300000'), 'Large media uploads must show progress and use a mobile-friendly timeout');
assert.ok(js.includes("xhr.setRequestHeader('Content-Range'")&&js.includes("xhr.setRequestHeader('Content-Type'"), 'YouTube resumable upload must send byte-range metadata');
assert.ok(js.includes('loadRevision')&&js.includes('revision!==S.loadRevision'), 'Fast navigation must not be overwritten by stale API responses');
assert.ok(js.includes('analyticsRange')&&js.includes('range=\'+S.analyticsRange'), 'Analytics range selector must call the selected range');
assert.ok(js.includes("error.status=r.status")&&js.includes("e.status===401"), 'Expired admin sessions must return to login');
assert.ok(css.includes('[hidden]{display:none!important}'), 'Hidden admin panels must remain hidden');
assert.ok(worker.includes("releaseMetadataMatch = path.match(/^\\/api\\/admin\\/releases\\/(\\d+)\\/metadata$/)"), 'Release metadata route must match the admin client');
assert.ok(worker.includes("String(featured?.[0]?.value || '') === String(id)"), 'Deleting non-featured content must not clear the featured release');
assert.ok(worker.includes("recordStudioActivity(env, 'updated', 'ticket'")&&worker.includes("recordStudioActivity(env, 'deleted', 'ticket'"), 'Support ticket changes must be audited');


console.log('LuKa rebuilt admin checks passed.');
assert.ok(js.includes("['overview','analytics','places','content']"), 'Measure must expose Overview, Trends, Places and Your Music');
assert.ok(js.includes('data-action="promo-download"') && js.includes("a==='promo-save'") && js.includes("function drawPromo()"), 'Promo Assets must generate, download and save real artwork');
assert.ok(js.includes('data-form="lyrics"') && js.includes('function loadLyrics(id)'), 'Lyrics section must load and save release lyrics');
assert.ok(js.includes('data-form="milestone"') && js.includes('/api/admin/milestones'), 'Milestones must use persistent CRUD APIs');
assert.ok(worker.includes("increment_site_place") && worker.includes("site_places"), 'Places analytics must store anonymous country aggregates');
assert.ok(worker.includes("path === '/api/admin/milestones'") && worker.includes("lyricsMatch"), 'Worker must expose milestone and lyrics APIs');

assert.ok(js.includes('data-form="metrics-import"') && js.includes("function parseMetricsCsv"), 'Trends must import normalized artist report CSV files');
assert.ok(js.includes('data-action="download-metrics-template"') && js.includes("/api/admin/metrics/import"), 'Trends report template and import action must be wired');
assert.ok(worker.includes("path === '/api/admin/metrics'") && worker.includes("artist_metrics"), 'Worker must query and store imported artist metrics');
assert.ok(js.includes("'campaigns'") && js.includes("function campaignRows()") && js.includes("function campaignForm(x={})"), 'Campaign Manager must render and edit campaign plans');
assert.ok(js.includes("data-form=\"campaign\"") && js.includes("/api/admin/campaigns"), 'Campaign forms must persist through the admin API');
assert.ok(worker.includes("path === '/api/admin/campaigns'") && worker.includes("artist_campaigns"), 'Worker must expose Supabase campaign CRUD');
assert.ok(js.includes("a==='new-campaign'") && js.includes("a==='delete-campaign'"), 'Campaign create and delete actions must be wired');
assert.ok(html.includes('studio-dark.css') && html.includes('content=\"#090a0c\"') && !html.includes('\\\\n<link'), 'Admin must load its dark LuKa theme without malformed stylesheet markup');


// New modular Studio entrypoint: real APIs, separate pages, responsive shell and login.
const platform = read('public/assets/admin/platform.js');
const platformCss = read('public/assets/admin/platform.css');
assert.ok(html.includes('platform.js') && html.includes('platform.css'), 'Admin must load the new Studio platform bundle');
assert.ok(!html.includes('control-room.js') && !html.includes('control-room.css'), 'Admin must not load the retired single-file control room');
for (const page of ['overview','analytics','releases','catalog','library','media','campaigns','milestones','youtube','profile','builder','links','inbox','activity','system']) {
  assert.ok(platform.includes(page+':') || platform.includes("['"+page+"'"), 'Studio page is missing: '+page);
}
for (const endpoint of ['/api/admin/content','/api/admin/analytics','/api/admin/metrics/import','/api/admin/releases/','/api/admin/studio-library','/api/admin/media','/api/admin/campaigns','/api/admin/milestones','/api/admin/youtube/status','/api/admin/settings','/api/admin/tickets','/api/admin/activity','/api/admin/diagnostics']) {
  assert.ok(platform.includes(endpoint), 'Studio frontend is missing API integration: '+endpoint);
}
assert.ok(platform.includes("function commandPalette()") && platform.includes("metaKey") && platform.includes("ctrlKey"), 'Studio command palette must be keyboard accessible');
assert.ok(platform.includes('xhr.upload.onprogress') && platform.includes('Supabase Storage'), 'Media vault must support real upload progress and Supabase storage');
assert.ok(platformCss.includes('@media(max-width:800px)') && platformCss.includes('.sidebar.open'), 'Studio platform must have a mobile navigation drawer');
assert.ok(platform.includes('parseCsv') && platform.includes('/api/admin/metrics/import'), 'Analytics must import real CSV reports');
assert.ok(platform.includes('THIRD_PARTY_NOTICES.md'), 'Third-party inspirations must be documented');


// Artist profile builder is backed by Supabase settings and rendered publicly.
const publicScript = read('public/script.js');
const publicHtml = read('public/index.html');
const profileCss = read('public/assets/artist-profile.css');
assert.ok(worker.includes("'profile_config'") && worker.includes("key === 'profile_config' ? 12000"), 'Worker settings API must persist structured artist profile config');
assert.ok(platform.includes('profileExperienceForm') && platform.includes('saveProfileExperience') && platform.includes('profile_config'), 'Studio must expose the full artist profile builder');
assert.ok(publicScript.includes('renderArtistProfile(s)') && publicScript.includes('lukaProfileExperience'), 'Public website must render the saved artist profile');
assert.ok(publicHtml.includes('artist-profile.css') && profileCss.includes('.lpe-card'), 'Public artist profile must load its dedicated visual system');
assert.ok(publicScript.includes('lpe-effect-') && publicScript.includes('data-lpe-tilt'), 'Profile must support background effects and 3D card interaction');
