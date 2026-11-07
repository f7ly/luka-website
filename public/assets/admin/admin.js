/* LuKa Studio Admin Core
 * UI architecture adapted from MIT-licensed satnaing/shadcn-admin patterns.
 * Artist profile interaction ideas adapted from MIT-licensed 6sfy/guns.lol.
 * See THIRD_PARTY_NOTICES.md. This app uses LuKa's own Worker APIs and Supabase data.
 */
(function(){
'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>Array.from(r.querySelectorAll(s));
const state={session:null,members:[],section:'overview',content:[],settings:{},campaigns:[],milestones:[],tickets:[],activity:[],metrics:[],analytics:{},diagnostics:{},library:[],media:[],youtube:null,range:30};
const groups=[
{label:'WORKSPACE',items:[['overview','◈','Overview'],['analytics','⌁','Analytics'],['releases','♫','Releases'],['catalog','▤','Music Catalog'],['library','▧','Audio & Video'],['media','▣','Media Library']]},
{label:'MARKETING',items:[['campaigns','↗','Campaigns'],['milestones','✧','Milestones'],['youtube','▷','YouTube']]},
{label:'ARTIST PROFILE',items:[['profile','◎','Profile'],['builder','◫','Website Editor'],['links','↗','Social Links']]},
{label:'ADMINISTRATION',items:[['inbox','✉','Messages'],['team','♙','Team Access'],['activity','◷','Activity Log'],['system','⌘','System Health']]}
];
const titles={overview:'Overview',analytics:'Analytics',releases:'Releases',catalog:'Music Catalog',library:'Audio & Video',media:'Media Library',campaigns:'Campaigns',milestones:'Milestones',youtube:'YouTube',profile:'Artist Profile',builder:'Website Editor',links:'Social Links',inbox:'Messages',activity:'Activity Log',system:'System Health',team:'Team Access'};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>Number(v||0).toLocaleString('en-US');
const date=v=>v?new Date(v).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}):'—';
const money=v=>Number(v||0).toLocaleString('en-US',{style:'currency',currency:'SAR',maximumFractionDigits:0});
function toast(message,error){const node=$('#toast');node.textContent=message;node.classList.toggle('error',!!error);node.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>node.hidden=true,4200)}
async function api(path,options){const opts=options||{};const headers=new Headers(opts.headers||{});if(opts.body&&!(opts.body instanceof FormData)&&!headers.has('content-type'))headers.set('content-type','application/json');const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),20000);try{const response=await fetch(path,{credentials:'same-origin',cache:'no-store',...opts,headers,signal:controller.signal});const data=await response.json().catch(()=>({}));if(!response.ok){const error=new Error([data.error,data.detail,data.message].filter(Boolean).join(' — ')||('Request failed '+response.status));error.status=response.status;throw error}return data}catch(error){if(error.name==='AbortError')throw new Error('تأخر رد الخادم أكثر من 20 ثانية. أعد المحاولة؛ لم يتم تعليق الصفحة.');throw error}finally{clearTimeout(timer)}}
const json=data=>JSON.stringify(data);
function navigation(){let out='';groups.forEach(g=>{const items=g.items.filter(item=>item[0]!=='team'||['owner','admin'].includes(state.session?.role));if(!items.length)return;out+='<div class="nav-group"><div class="nav-label">'+esc(g.label)+'</div>';items.forEach(item=>{out+='<button class="nav-item" data-go="'+item[0]+'"><span class="nav-icon">'+item[1]+'</span><span>'+esc(item[2])+'</span></button>'});out+='</div>'});$('#navigation').innerHTML=out}
function heading(k,desc,actions){return '<div class="page-heading"><div><small>STUDIO / '+esc(k.toUpperCase())+'</small><h2>'+esc(titles[k]||k)+'</h2><p>'+esc(desc||'Manage this part of the LuKa artist workspace.')+'</p></div><div class="heading-actions">'+(actions||'')+'</div></div>'}
function kpi(label,value,note){return '<article class="kpi"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong><span>'+esc(note||'Live data from Supabase')+'</span></article>'}
function empty(title,desc){return '<div class="empty-state"><b>'+esc(title)+'</b>'+esc(desc||'Nothing here yet. Add your first item to get started.')+'</div>'}
function statusBadge(v){const good=['published','active','completed','connected','open'];const warn=['draft','planned','in_progress','paused'];const bad=['closed','failed','error'];return '<span class="badge '+(good.includes(v)?'good':warn.includes(v)?'warn':bad.includes(v)?'bad':'')+'">'+esc(String(v||'unknown').replaceAll('_',' '))+'</span>'}
function modal(title,body){$('#modalRoot').innerHTML='<div class="modal-backdrop" data-action="backdrop"><section class="modal"><div class="modal-head"><h3>'+esc(title)+'</h3><button class="modal-close" data-action="close-modal">×</button></div>'+body+'</section></div>'}
function closeModal(){$('#modalRoot').innerHTML=''}
function field(label,name,value,type,wide,placeholder){return '<div class="field '+(wide?'wide':'')+'"><label>'+esc(label.toUpperCase())+'</label><input name="'+esc(name)+'" type="'+(type||'text')+'" value="'+esc(value??'')+'" placeholder="'+esc(placeholder||'')+'"></div>'}
function textarea(label,name,value,wide){return '<div class="field '+(wide?'wide':'')+'"><label>'+esc(label.toUpperCase())+'</label><textarea name="'+esc(name)+'">'+esc(value??'')+'</textarea></div>'}
function selectField(label,name,value,options){return '<div class="field"><label>'+esc(label.toUpperCase())+'</label><select name="'+esc(name)+'">'+options.map(o=>'<option value="'+esc(o[0])+'" '+(o[0]===value?'selected':'')+'>'+esc(o[1])+'</option>').join('')+'</select></div>'}
function table(headers,rows){return '<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+(rows||[]).join('')+'</tbody></table></div>'}
async function verify(){const s=await api('/api/session');state.session=s;if(!s.authenticated){$('#loginScreen').hidden=false;$('#appShell').hidden=true;return false}$('#loginScreen').hidden=true;$('#appShell').hidden=false;navigation();const role=$('#sidebar .user-chip small');if(role)role.textContent=(s.role||'owner').toUpperCase()+' · ACCESS';return true}
async function login(e){e.preventDefault();const b=$('button[type=submit]',e.currentTarget),identity=$('#loginUsername').value.trim(),password=$('#loginPassword').value;b.disabled=true;b.textContent='Checking access…';$('#loginError').hidden=true;try{const team=identity.includes('@');await api(team?'/api/team/login':'/api/login',{method:'POST',body:json(team?{email:identity,password}:{username:identity,password})});const authenticated=await verify();if(!authenticated)throw new Error('تم قبول بيانات الدخول لكن لم يتم التحقق من الجلسة. أعد المحاولة.');$('#loginPassword').value='';b.textContent='Opening workspace…';void load('overview').catch(err=>toast(err.message,true))}catch(err){$('#appShell').hidden=true;$('#loginScreen').hidden=false;$('#loginError').textContent=err.message||'تعذر تسجيل الدخول. حاول مرة أخرى.';$('#loginError').hidden=false;$('#loginPassword').value=''}finally{b.disabled=false;b.innerHTML='Enter Studio <span aria-hidden="true">↗</span>'}}
async function logout(){try{await api('/api/logout',{method:'POST'})}catch{}$('#appShell').hidden=true;$('#loginScreen').hidden=false;$('#loginPassword').value=''}
async function load(k){if(!titles[k])return;state.section=k;$('#topTitle').textContent=titles[k];$$('[data-go]').forEach(b=>b.classList.toggle('active',b.dataset.go===k));$('#sidebar').classList.remove('open');$('#page').innerHTML='<div class="loading">LOADING '+esc(k.toUpperCase())+'…</div>';try{const fn=pages[k];if(!fn)throw new Error('Section is not available');await fn()}catch(err){$('#page').innerHTML='<div class="error-banner">'+esc(err.message)+'</div><button class="btn" data-action="reload-page">Retry</button>';if(err.status===401)logout()}}
const moduleContext={state,$,api,json,esc,num,date,money,toast,heading,kpi,empty,statusBadge,field,textarea,selectField,table,modal,closeModal};
const libraryModule=window.LuKaStudioModules?.['library-media']?.(moduleContext)||{};
const websiteModule=window.LuKaStudioModules?.website?.(moduleContext)||{};
const inboxModule=window.LuKaStudioModules?.inbox?.(moduleContext)||{};
const operationsModule=window.LuKaStudioModules?.operations?.(moduleContext)||{};
const youtubeModule=window.LuKaStudioModules?.youtube?.(moduleContext)||{};
const teamModule=window.LuKaStudioModules?.team?.(moduleContext)||{};
const profileModule=window.LuKaStudioModules?.profile?.(moduleContext)||{};
const {loadLibrary,libraryForm,saveLibrary,loadMedia,uploadMedia}=libraryModule;
const {loadBuilder,saveBuilder,loadLinks,saveLinks}=websiteModule;
const {loadInbox,ticketModal,saveTicket}=inboxModule;
const {loadActivity,loadSystem}=operationsModule;
const {loadYoutube,uploadYoutubeVideo,connectYoutube,disconnectYoutube}=youtubeModule;
const {loadTeam,inviteTeamForm,sendTeamInvite,editTeamForm,saveTeamMember}=teamModule;
const {loadProfile,saveProfile,saveProfileExperience}=profileModule;
const domains={library:libraryModule,youtube:youtubeModule,profile:profileModule,website:websiteModule,inbox:inboxModule,operations:operationsModule,team:teamModule};
const sectionRegistry=window.LuKaStudioSections||{};
const overviewSection=sectionRegistry.overview(moduleContext);
const analyticsSection=sectionRegistry.analytics(moduleContext);
const catalogSection=sectionRegistry.catalog(moduleContext);
const releasesSection=sectionRegistry.releases(moduleContext);
const campaignsSection=sectionRegistry.campaigns(moduleContext);
const milestonesSection=sectionRegistry.milestones(moduleContext);
const {loadOverview}=overviewSection;
const {loadAnalytics,importForm,importMetrics}=analyticsSection;
const {loadCatalog,contentForm,saveContent}=catalogSection;
const {loadReleases,showRelease,saveRelease,saveLyrics}=releasesSection;
const {loadCampaigns,campaignForm,saveCampaign}=campaignsSection;
const {loadMilestones,milestoneForm,saveMilestone}=milestonesSection;
const pages={
overview:loadOverview,
analytics:loadAnalytics,
releases:loadReleases,
catalog:loadCatalog,
library:sectionRegistry.library(domains),
media:sectionRegistry.media(domains),
campaigns:loadCampaigns,
milestones:loadMilestones,
youtube:sectionRegistry.youtube(domains),
profile:sectionRegistry.profile(domains),
builder:sectionRegistry.builder(domains),
links:sectionRegistry.links(domains),
inbox:sectionRegistry.inbox(domains),
team:sectionRegistry.team(domains),
activity:sectionRegistry.activity(domains),
system:sectionRegistry.system(domains)
};
async function deleteRecord(path,label,reload){if(!confirm('Delete this '+label+'? This cannot be undone.'))return;await api(path,{method:'DELETE'});toast(label+' deleted');await reload()}
async function handleAction(b,event){const a=b.dataset.action,id=b.dataset.id;if(a==='logout')return logout();if(a==='menu')return $('#sidebar').classList.toggle('open');if(a==='close-modal')return closeModal();if(a==='reload-page'||a==='refresh')return load(state.section);if(a==='new-release')return contentForm({kind:'release'});if(a==='new-content')return contentForm();if(a==='edit-content')return contentForm(state.content.find(x=>String(x.id)===id));if(a==='delete-content')return deleteRecord('/api/admin/content/'+id,'catalog item',loadCatalog);if(a==='release-details'){await load('releases');$('#releaseSelect').value=id;return showRelease(id)}if(a==='invite-team')return inviteTeamForm();if(a==='edit-team'){const member=state.members.find(x=>String(x.id)===id);if(member)return editTeamForm(member)}if(a==='suspend-team')return deleteRecord('/api/admin/team/'+id,'team member access',loadTeam);if(a==='new-campaign')return campaignForm();if(a==='edit-campaign')return campaignForm(state.campaigns.find(x=>String(x.id)===id));if(a==='delete-campaign')return deleteRecord('/api/admin/campaigns/'+id,'campaign',loadCampaigns);if(a==='new-milestone')return milestoneForm();if(a==='edit-milestone')return milestoneForm(state.milestones.find(x=>String(x.id)===id));if(a==='delete-milestone')return deleteRecord('/api/admin/milestones/'+id,'milestone',loadMilestones);if(a==='new-library')return libraryForm();if(a==='edit-library')return libraryForm(state.library.find(x=>String(x.id)===id));if(a==='delete-library')return deleteRecord('/api/admin/studio-library/'+id,'library item',loadLibrary);if(a==='library-tab'){history.replaceState({},'',location.pathname+'?category='+b.dataset.category);return loadLibrary()}if(a==='copy-media'){await navigator.clipboard.writeText(location.origin+'/media/'+b.dataset.key);return toast('Media URL copied')}if(a==='delete-media')return deleteRecord('/api/admin/media/'+encodeURIComponent(b.dataset.key),'media file',loadMedia);if(a==='import-metrics')return importForm();if(a==='download-template'){const csv='metric_date,metric,value,track_title,country_code,city\n2026-11-01,plays,1200,Example Track,SA,Jeddah\n';const u=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));const link=document.createElement('a');link.href=u;link.download='luka-artist-metrics-template.csv';link.click();URL.revokeObjectURL(u);return}if(a==='youtube-connect')return connectYoutube();if(a==='youtube-disconnect')return disconnectYoutube();if(a==='view-ticket'){const x=state.tickets.find(t=>String(t.id)===id);if(x)return ticketModal(x)}if(a==='save-settings')return $('#profileForm').requestSubmit();if(a==='save-profile-experience')return $('#profileExperienceForm').requestSubmit();if(a==='save-builder')return $('#builderForm').requestSubmit();if(a==='save-links')return $('#linksForm').requestSubmit();if(a==='command')return commandPalette();if(a==='backdrop'&&b===event.target)return closeModal()}
function commandPalette(){const items=Object.entries(titles);$('#commandRoot').innerHTML='<div class="command-palette" id="commandBackdrop"><div class="command-box"><input id="commandSearch" placeholder="Jump to a section… (Esc to close)" autocomplete="off"><div class="command-results">'+items.map(x=>'<button data-command="'+x[0]+'">'+esc(x[1])+' <span class="muted">↗</span></button>').join('')+'</div></div></div>';$('#commandSearch').focus()}
document.addEventListener('click',async e=>{const go=e.target.closest('[data-go]');if(go){e.preventDefault();return load(go.dataset.go)}const cmd=e.target.closest('[data-command]');if(cmd){$('#commandRoot').innerHTML='';return load(cmd.dataset.command)}const action=e.target.closest('[data-action]');if(action){try{await handleAction(action,e)}catch(err){toast(err.message,true)}}});
document.addEventListener('submit',async e=>{const forms={loginForm:login,contentForm:saveContent,releaseForm:saveRelease,lyricsForm:saveLyrics,metricsForm:importMetrics,campaignForm:saveCampaign,milestoneForm:saveMilestone,libraryForm:saveLibrary,mediaUpload:uploadMedia,profileForm:saveProfile,profileExperienceForm:saveProfileExperience,teamInviteForm:sendTeamInvite,teamEditForm:saveTeamMember,builderForm:saveBuilder,linksForm:saveLinks,ticketForm:saveTicket,ytUploadForm:uploadYoutubeVideo};const fn=forms[e.target.id];if(fn){try{await fn(e)}catch(err){toast(err.message,true)}}});
document.addEventListener('change',async e=>{if(e.target.id==='releaseSelect'&&e.target.value){try{await showRelease(e.target.value)}catch(err){toast(err.message,true)}}if(e.target.id==='analyticsRange'){state.range=Number(e.target.value);try{await loadAnalytics()}catch(err){toast(err.message,true)}}});
document.addEventListener('input',e=>{if(e.target.id==='catalogSearch'){const q=e.target.value.toLowerCase();const rows=state.content.filter(x=>(x.title+' '+x.description).toLowerCase().includes(q)).map(x=>'<tr><td><span class="table-title">'+esc(x.title)+'</span></td><td>'+esc(x.kind)+'</td><td>'+statusBadge(Number(x.published)?'published':'draft')+'</td><td>'+date(x.created_at)+'</td><td><div class="row-actions"><button class="btn small" data-action="edit-content" data-id="'+x.id+'">Edit</button><button class="btn small" data-action="release-details" data-id="'+x.id+'">Details</button><button class="btn small danger" data-action="delete-content" data-id="'+x.id+'">Delete</button></div></td></tr>');$('#catalogTable').innerHTML=rows.length?table(['TITLE / DESCRIPTION','TYPE','STATUS','CREATED','ACTIONS'],rows):empty('No matches')}if(e.target.name==='artist_name'||e.target.name==='artist_bio'){const n=$('#profilePreviewName'),p=$('#profilePreviewBio');if(n)n.textContent=$('[name=artist_name]').value;if(p)p.textContent=$('[name=artist_bio]').value}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeModal();$('#commandRoot').innerHTML='';$('#sidebar').classList.remove('open')}if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();commandPalette()}});
navigation();
verify().then(ok=>{if(ok)load('overview')}).catch(err=>{toast(err.message,true);$('#loginScreen').hidden=false});
})();