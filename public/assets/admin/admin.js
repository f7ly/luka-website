/* LuKa Studio, core: session, navigation, language, shared UI helpers,
 * site preview, drag-and-drop uploads and message notifications.
 * Every page lives in its own file under sections/ and receives `ctx`.
 * UI patterns adapted from MIT-licensed satnaing/shadcn-admin and 6sfy/guns.lol.
 */
(function(){
'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>Array.from(r.querySelectorAll(s));
const I18N=window.LuKaI18n||{t:s=>s,lang:()=>'en',setLang(){}};
const t=(text,vars)=>I18N.t(text,vars);
const lang=()=>I18N.lang();
const state={session:null,members:[],section:'overview',content:[],settings:{},campaigns:[],milestones:[],tickets:[],activity:[],metrics:[],analytics:{},diagnostics:{},library:[],media:[],youtube:null,range:30,pageController:null,previewDraft:null,waiting:0,maintenance:null};

/* ---------- Navigation model ---------- */
const ICONS={
  overview:'<path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z"/>',
  catalog:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/>',
  releases:'<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
  library:'<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  media:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  builder:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 9v11"/>',
  profile:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  links:'<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1"/><path d="M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
  analytics:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  campaigns:'<path d="M3 11v2l13 5V6z"/><path d="M16 9a3 3 0 0 1 0 6M7 14l1 6h3l-1-5"/>',
  milestones:'<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>',
  youtube:'<rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="m10 9 5 3-5 3z"/>',
  inbox:'<path d="M4 5h16v11H8l-4 4z"/>',
  team:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
  activity:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  system:'<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/><circle cx="12" cy="12" r="3.5"/>'
};
const groups=[
  {label:'Home',items:['overview']},
  {label:'Music',items:['catalog','releases','library','media']},
  {label:'Website',items:['builder','profile','links']},
  {label:'Growth',items:['analytics','campaigns','milestones','youtube']},
  {label:'Workspace',items:['inbox','team','activity','system']}
];
const titleText={overview:'Overview',catalog:'Catalog',releases:'Release info',library:'Player library',media:'Files',builder:'Homepage',profile:'Artist profile',links:'Links',analytics:'Analytics',campaigns:'Campaigns',milestones:'Milestones',youtube:'YouTube',inbox:'Messages',team:'Team',activity:'Activity log',system:'System health'};
const titles=new Proxy(titleText,{get:(o,k)=>o[k]?t(o[k]):undefined});
const groupOf=k=>groups.find(g=>g.items.includes(k))?.label||'';
// Which pages each role can open. The Worker enforces the same rules on every request.
function allowedPages(){
  const role=state.session?.role||'owner';
  if(role==='support')return ['inbox'];
  if(role==='editor')return Object.keys(titleText).filter(k=>!['inbox','team'].includes(k));
  if(role==='analyst')return Object.keys(titleText).filter(k=>k!=='team');
  return Object.keys(titleText);
}
const canSeeTickets=()=>['owner','admin','support','analyst'].includes(state.session?.role||'owner');
const canManageSite=()=>['owner','admin'].includes(state.session?.role||'owner');

/* ---------- Formatting ---------- */
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>Number(v||0).toLocaleString('en-US');
const locale=()=>lang()==='ar'?'ar-u-ca-gregory-nu-latn':'en-GB';
const date=v=>{if(!v)return '—';const d=new Date(v);return Number.isNaN(d.getTime())?'—':d.toLocaleDateString(locale(),{day:'numeric',month:'short',year:'numeric'})};
const dateTime=v=>{if(!v)return '—';const d=new Date(v);return Number.isNaN(d.getTime())?'—':d.toLocaleString(locale(),{day:'numeric',month:'short',hour:'numeric',minute:'2-digit',timeZone:'Asia/Riyadh'})};
const money=v=>Number(v||0).toLocaleString('en-US',{maximumFractionDigits:0})+' '+t('SAR');
const bytes=v=>{const n=Number(v||0);if(n>=1073741824)return (n/1073741824).toFixed(1)+' GB';if(n>=1048576)return (n/1048576).toFixed(1)+' MB';if(n>=1024)return Math.round(n/1024)+' KB';return n+' B'};

/* ---------- Feedback ---------- */
function toast(message,error){const node=$('#toast');node.textContent=message;node.classList.toggle('error',!!error);node.hidden=true;void node.offsetWidth;node.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>node.hidden=true,4200)}
const confirmAction=message=>window.confirm(message);

/* ---------- API ---------- */
async function api(path,options){const opts=options||{};const headers=new Headers(opts.headers||{});if(opts.body&&!(opts.body instanceof FormData)&&!headers.has('content-type'))headers.set('content-type','application/json');const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),20000);const pageSignal=String(opts.method||'GET').toUpperCase()==='GET'&&!opts.background?state.pageController?.signal:null;const abortPage=()=>controller.abort();if(pageSignal){if(pageSignal.aborted)controller.abort();else pageSignal.addEventListener('abort',abortPage,{once:true})}try{const response=await fetch(path,{credentials:'same-origin',cache:'no-store',method:opts.method,body:opts.body,headers,signal:controller.signal});const data=await response.json().catch(()=>({}));if(!response.ok){const error=new Error([data.error,data.detail,data.message].filter(Boolean).join(', ')||t('The server returned an error ({status}). Try again.',{status:response.status}));error.status=response.status;throw error}return data}catch(error){if(error.name==='AbortError'){const aborted=new Error(t('The server took too long to answer. Try again.'));aborted.name=pageSignal?.aborted?'AbortError':'TimeoutError';throw aborted}throw error}finally{clearTimeout(timer);if(pageSignal)pageSignal.removeEventListener('abort',abortPage)}}
const json=data=>JSON.stringify(data);
// Upload one file to storage with progress; resolves with {url,key}.
function uploadFile(file,onProgress){return new Promise((resolve,reject)=>{const data=new FormData();data.append('file',file,file.name);const xhr=new XMLHttpRequest();xhr.open('POST','/api/admin/upload');xhr.withCredentials=true;xhr.timeout=15*60*1000;xhr.upload.onprogress=ev=>{if(ev.lengthComputable&&onProgress)onProgress(ev.loaded/ev.total)};xhr.onload=()=>{let d={};try{d=JSON.parse(xhr.responseText)}catch{}if(xhr.status>=200&&xhr.status<300&&d.url)resolve(d);else reject(new Error(d.error||t('Upload failed ({status}).',{status:xhr.status})))};xhr.onerror=()=>reject(new Error(t('The connection dropped during the upload.')));xhr.ontimeout=()=>reject(new Error(t('The upload took longer than 15 minutes.')));xhr.send(data)})}

/* ---------- UI building blocks ---------- */
function heading(title,desc,actions){return '<div class="page-heading"><div><h2>'+esc(title)+'</h2>'+(desc?'<p>'+esc(desc)+'</p>':'')+'</div><div class="heading-actions">'+(actions||'')+'</div></div>'}
function panelHead(title,sub,aside){return '<div class="panel-head"><div><h3>'+esc(title)+'</h3>'+(sub?'<small>'+esc(sub)+'</small>':'')+'</div>'+(aside||'')+'</div>'}
function kpi(label,value,note){return '<article class="kpi"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong>'+(note?'<span>'+esc(note)+'</span>':'')+'</article>'}
function empty(title,desc){return '<div class="empty-state"><b>'+esc(title)+'</b>'+(desc?'<span>'+esc(desc)+'</span>':'')+'</div>'}
const STATUS={published:['Published','good'],active:['Active','good'],completed:['Completed','good'],connected:['Connected','good'],ready:['Working','good'],open:['Open','good'],live:['Live','good'],draft:['Draft','warn'],planned:['Planned','warn'],in_progress:['In progress','warn'],paused:['Paused','warn'],invited:['Invitation sent','warn'],waiting:['Waiting for reply','bad'],private:['Private',''],closed:['Closed',''],suspended:['Suspended','bad'],failed:['Failed','bad'],error:['Not working','bad'],'not connected':['Not connected',''],owner:['Owner','good'],admin:['Admin',''],editor:['Editor',''],analyst:['Analyst',''],support:['Support',''],created:['Created','good'],updated:['Updated',''],deleted:['Deleted','bad'],uploaded:['Uploaded','good'],imported:['Imported','good'],invited_action:['Invited','']};
function statusBadge(v){const key=String(v||'');const s=STATUS[key];return '<span class="badge '+(s?s[1]:'')+'">'+esc(s?t(s[0]):key.replaceAll('_',' '))+'</span>'}
function modal(title,body){$('#modalRoot').innerHTML='<div class="modal-backdrop" data-action="backdrop"><section class="modal" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><div class="modal-head"><h3>'+esc(title)+'</h3><button class="modal-close" data-action="close-modal" aria-label="'+esc(t('Close'))+'">×</button></div>'+body+'</section></div>';const first=$('#modalRoot input:not([type=hidden]):not([disabled]),#modalRoot select,#modalRoot textarea');if(first)first.focus()}
function closeModal(){$('#modalRoot').innerHTML=''}
function field(label,name,value,type,wide,placeholder,hint){return '<div class="field '+(wide?'wide':'')+'"><label for="f_'+esc(name)+'">'+esc(label)+'</label><input id="f_'+esc(name)+'" name="'+esc(name)+'" type="'+(type||'text')+'" value="'+esc(value??'')+'" placeholder="'+esc(placeholder||'')+'"'+(type==='url'?' dir="ltr"':'')+'>'+(hint?'<span class="hint">'+esc(hint)+'</span>':'')+'</div>'}
function textarea(label,name,value,wide,hint){return '<div class="field '+(wide?'wide':'')+'"><label for="f_'+esc(name)+'">'+esc(label)+'</label><textarea id="f_'+esc(name)+'" name="'+esc(name)+'">'+esc(value??'')+'</textarea>'+(hint?'<span class="hint">'+esc(hint)+'</span>':'')+'</div>'}
function selectField(label,name,value,options,wide){return '<div class="field '+(wide?'wide':'')+'"><label for="f_'+esc(name)+'">'+esc(label)+'</label><select id="f_'+esc(name)+'" name="'+esc(name)+'">'+options.map(o=>'<option value="'+esc(o[0])+'" '+(String(o[0])===String(value)?'selected':'')+'>'+esc(o[1])+'</option>').join('')+'</select></div>'}
function fileField(label,name,accept,hint,wide){return '<div class="field '+(wide===false?'':'wide')+'"><label>'+esc(label)+'</label><input type="file" name="'+esc(name)+'" accept="'+esc(accept||'')+'">'+(hint?'<span class="hint">'+esc(hint)+'</span>':'')+'</div>'}
function switchRow(name,title,desc,checked){return '<label class="switch-row"><span class="grow"><b>'+esc(title)+'</b>'+(desc?'<small>'+esc(desc)+'</small>':'')+'</span><span class="switch"><input type="checkbox" name="'+esc(name)+'" value="true" '+(checked?'checked':'')+'><span></span></span></label>'}
function table(headers,rows){return '<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+(rows||[]).join('')+'</tbody></table></div>'}

/* ---------- Drag & drop for every file input ---------- */
const UPLOAD_ICON='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>';
function enhanceFileInputs(root){
  $$('input[type=file]:not([data-dropzone])',root).forEach(input=>{
    input.dataset.dropzone='1';
    const zone=document.createElement('div');zone.className='dropzone';
    const info=document.createElement('div');info.className='dropzone-info';
    info.innerHTML=UPLOAD_ICON+'<b>'+esc(t('Drop a file here or click to choose'))+'</b><small>'+esc(acceptLabel(input.accept))+'</small>';
    const preview=document.createElement('div');preview.className='dropzone-file';preview.hidden=true;
    input.parentNode.insertBefore(zone,input);zone.append(info,preview,input);
    const render=()=>{
      const file=input.files?.[0];
      if(preview.dataset.url){URL.revokeObjectURL(preview.dataset.url);delete preview.dataset.url}
      if(!file){zone.classList.remove('has-file');preview.hidden=true;info.hidden=false;return}
      const url=URL.createObjectURL(file);preview.dataset.url=url;
      let media='<span class="file-icon">'+esc((file.name.split('.').pop()||'').toUpperCase().slice(0,4))+'</span>';
      if(file.type.startsWith('image/'))media='<img src="'+url+'" alt="">';
      const player=file.type.startsWith('audio/')?'<audio controls src="'+url+'"></audio>':'';
      preview.innerHTML=media+'<div class="grow"><b>'+esc(file.name)+'</b><small class="muted">'+esc(bytes(file.size))+' · '+esc(t('Click or drop to replace'))+'</small>'+player+'</div>';
      zone.classList.add('has-file');preview.hidden=false;info.hidden=true;
    };
    input.addEventListener('change',render);
    ['dragenter','dragover'].forEach(type=>zone.addEventListener(type,e=>{e.preventDefault();zone.classList.add('is-over')}));
    ['dragleave','drop'].forEach(type=>zone.addEventListener(type,e=>{e.preventDefault();zone.classList.remove('is-over')}));
    zone.addEventListener('drop',e=>{const files=e.dataTransfer?.files;if(!files?.length)return;const dt=new DataTransfer();dt.items.add(files[0]);input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))});
  });
}
function acceptLabel(accept){const a=String(accept||'');if(a.includes('audio')&&a.includes('video'))return t('Images, audio or video');if(a.includes('audio'))return t('Audio files');if(a.includes('video'))return t('Video files');if(a.includes('image'))return t('Images');if(a.includes('csv'))return t('CSV file');return t('Any file')}
new MutationObserver(()=>{enhanceFileInputs(document.getElementById('page'));enhanceFileInputs(document.getElementById('modalRoot'))}).observe(document.body,{childList:true,subtree:true});

/* ---------- Live site preview ---------- */
// Pages put their unsaved settings in state.previewDraft(); the public site
// reads them from localStorage when opened with ?preview=1.
function openPreview(){
  let draft={};
  try{draft=typeof state.previewDraft==='function'?state.previewDraft()||{}:{}}catch(error){toast(error.message,true);return}
  try{localStorage.setItem('luka_studio_preview',JSON.stringify({at:Date.now(),settings:draft}))}catch{toast(t('Your browser blocked the preview storage.'),true);return}
  const anchor=state.section==='profile'?'#lukaProfileExperience':'';
  $('#previewRoot').innerHTML='<div class="preview-drawer" data-action="preview-backdrop"><section class="preview-panel" role="dialog" aria-modal="true" aria-label="'+esc(t('Preview'))+'"><div class="preview-bar"><b>'+esc(t('Preview'))+'</b><button class="btn small" data-action="preview-device" data-device="desktop">'+esc(t('Computer'))+'</button><button class="btn small" data-action="preview-device" data-device="phone">'+esc(t('Phone'))+'</button><button class="btn small" data-action="preview-reload">'+esc(t('Refresh'))+'</button><button class="btn small primary" data-action="preview-close">'+esc(t('Close'))+'</button><small>'+esc(t('Only you see this preview. Nothing is published until you save.'))+'</small></div><div class="preview-stage"><iframe title="'+esc(t('Website preview'))+'" src="/?preview=1'+anchor+'"></iframe></div></section></div>';
}
function closePreview(){$('#previewRoot').innerHTML='';try{localStorage.removeItem('luka_studio_preview')}catch{}}

/* ---------- Language ---------- */
function applyShellText(){
  $$('[data-i18n]').forEach(el=>{el.textContent=t(el.dataset.i18n)});
  $$('[data-i18n-label]').forEach(el=>{el.setAttribute('aria-label',t(el.dataset.i18nLabel))});
  const narrow=window.matchMedia('(max-width:480px)').matches;$$('.lang-label').forEach(el=>{el.textContent=lang()==='ar'?(narrow?'EN':'English'):(narrow?'ع':'العربية')});
  document.documentElement.classList.remove('i18n-pending');
  document.title='LuKa Studio';
}
function toggleLang(){I18N.setLang(lang()==='ar'?'en':'ar');applyShellText();if(state.session?.authenticated){navigation();renderSiteState();load(state.section)}}

/* ---------- Shell ---------- */
function navigation(){
  const allowed=allowedPages();let out='';
  groups.forEach(g=>{const items=g.items.filter(k=>allowed.includes(k));if(!items.length)return;
    out+='<div class="nav-group"><div class="nav-label">'+esc(t(g.label))+'</div>';
    items.forEach(k=>{const count=k==='inbox'&&state.waiting?'<span class="nav-count" aria-label="'+esc(t('{n} waiting for reply',{n:state.waiting}))+'">'+num(state.waiting)+'</span>':'';
      out+='<button class="nav-item'+(k===state.section?' active':'')+'" data-go="'+k+'"><span class="nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true">'+ICONS[k]+'</svg></span><span class="nav-text">'+esc(titles[k])+'</span>'+count+'</button>'});
    out+='</div>'});
  $('#navigation').innerHTML='<span class="nav-pill" aria-hidden="true"></span>'+out;
  const role=state.session?.role||'owner';$('#userRole').textContent=t(STATUS[role]?.[0]||role);
  requestAnimationFrame(positionPill);
}
// The glass pill slides to the active menu item.
function positionPill(){const pill=$('#navigation .nav-pill'),active=$('#navigation .nav-item.active');if(!pill)return;if(!active){pill.style.opacity='0';return}pill.style.opacity='1';pill.style.setProperty('--pill-y',(active.getBoundingClientRect().top-$('#navigation').getBoundingClientRect().top)+'px')}
async function verify(animate){const s=await api('/api/session');state.session=s;if(!s.authenticated){$('#loginScreen').hidden=false;$('#appShell').hidden=true;return false}if(animate&&!reduceMotion){$('#loginScreen').classList.add('is-leaving');await new Promise(r=>setTimeout(r,420))}$('#loginScreen').hidden=true;$('#loginScreen').classList.remove('is-leaving');$('#appShell').hidden=false;$('#appShell').classList.add('is-arriving');setTimeout(()=>$('#appShell').classList.remove('is-arriving'),900);if(document.activeElement)document.activeElement.blur();window.scrollTo(0,0);navigation();refreshWaiting();refreshSiteState();return true}
async function login(e){e.preventDefault();const card=$('#loginForm'),b=$('button[type=submit]',card),identity=$('#loginUsername').value.trim(),password=$('#loginPassword').value;if(!identity||!password){card.classList.remove('shake');void card.offsetWidth;card.classList.add('shake');(identity?$('#loginPassword'):$('#loginUsername')).focus();return}b.disabled=true;b.innerHTML='<span class="spinner" aria-hidden="true"></span><span>'+esc(t('Checking…'))+'</span>';$('#loginError').hidden=true;try{const team=identity.includes('@');await api(team?'/api/team/login':'/api/login',{method:'POST',body:json(team?{email:identity,password}:{username:identity,password})});const authenticated=await verify(true);if(!authenticated)throw new Error(t('Signed in, but the session could not be confirmed. Try again.'));$('#loginPassword').value='';void load(allowedPages()[0]).catch(err=>toast(err.message,true))}catch(err){$('#appShell').hidden=true;$('#loginScreen').hidden=false;$('#loginError').textContent=err.message||t('Sign-in failed. Try again.');$('#loginError').hidden=false;$('#loginPassword').value='';card.classList.remove('shake');void card.offsetWidth;card.classList.add('shake');$('#loginPassword').focus()}finally{b.disabled=false;b.innerHTML='<span data-i18n="Sign in">'+esc(t('Sign in'))+'</span>'}}
async function logout(){try{await api('/api/logout',{method:'POST'})}catch{}clearInterval(refreshWaiting.timer);state.session=null;$('#appShell').hidden=true;$('#loginScreen').hidden=false;$('#loginPassword').value=''}

let pageLoadSequence=0;
async function load(k){
  if(!titleText[k])return;
  if(!allowedPages().includes(k))k=allowedPages()[0];
  const sequence=++pageLoadSequence;
  if(state.pageController)state.pageController.abort();
  state.pageController=new AbortController();
  state.section=k;state.previewDraft=null;
  $('#topTitle').innerHTML=esc(t(groupOf(k)))+' › <b>'+esc(titles[k])+'</b>';
  $$('[data-go]').forEach(b=>b.classList.toggle('active',b.dataset.go===k));positionPill();
  $('#sidebar').classList.remove('open');
  $('#page').dataset.section=k;
  $('#page').innerHTML='<div class="loading">'+esc(t('Loading…'))+'</div>';
  try{const fn=pages[k];if(!fn)throw new Error(t('This page is not available.'));await fn();if(sequence===pageLoadSequence)playEntrance()}
  catch(err){if(sequence!==pageLoadSequence||err.name==='AbortError')return;$('#page').innerHTML='<div class="error-banner">'+esc(err.message)+'</div><button class="btn" data-action="reload-page">'+esc(t('Try again'))+'</button>';if(err.status===401)logout()}
  if(sequence===pageLoadSequence)window.scrollTo({top:0});
}

/* ---------- Messages waiting for a reply ---------- */
function lastSender(ticket){let replies=[];try{replies=JSON.parse(ticket.user_replies||'[]')}catch{}if(!Array.isArray(replies))replies=[];const last=replies[replies.length-1];if(last)return last.sender==='admin'||last.type==='admin'?'admin':'visitor';return ticket.admin_reply?'admin':'visitor'}
const isWaiting=ticket=>ticket.status!=='closed'&&lastSender(ticket)==='visitor';
async function refreshWaiting(){
  clearInterval(refreshWaiting.timer);
  if(!canSeeTickets())return;
  const run=async()=>{try{const r=await api('/api/admin/tickets',{background:true});const tickets=Array.isArray(r.tickets)?r.tickets:[];const waiting=tickets.filter(isWaiting).length;const grew=waiting>state.waiting&&refreshWaiting.ready;state.waiting=waiting;refreshWaiting.ready=true;navigation();document.title=(waiting?'('+waiting+') ':'')+'LuKa Studio';if(grew)toast(t('New message waiting for a reply'))}catch{}};
  await run();refreshWaiting.timer=setInterval(()=>{if(!document.hidden)run()},60000);
}

/* ---------- Maintenance mode (shown in the top bar) ---------- */
async function refreshSiteState(){try{const r=await api('/api/admin/settings',{background:true});state.settings=r.settings||{};state.maintenance=String(state.settings.maintenance_mode||'on')!=='off';renderSiteState()}catch{$('#siteState').hidden=true}}
function renderSiteState(){const node=$('#siteState');if(state.maintenance===null||!node)return;node.hidden=false;node.classList.toggle('is-maintenance',state.maintenance);$('#siteStateText').textContent=state.maintenance?t('Maintenance on'):t('Website is live');node.title=canManageSite()?t('Click to change'):''}
async function setMaintenance(on){
  if(!canManageSite())throw new Error(t('Only the owner or an admin can change maintenance mode.'));
  const message=on?t('Turn maintenance on? Visitors will see the maintenance screen.'):t('Turn maintenance off? Everyone will see the full website.');
  if(!confirmAction(message))return false;
  await api('/api/admin/settings',{method:'PUT',body:json({maintenance_mode:on?'on':'off'})});
  state.maintenance=on;state.settings.maintenance_mode=on?'on':'off';renderSiteState();
  toast(on?t('Maintenance is on'):t('The website is live'));return true;
}

/* ---------- Section modules ---------- */
const moduleContext={state,$,$$,api,json,esc,num,date,dateTime,money,bytes,toast,confirmAction,heading,panelHead,kpi,empty,statusBadge,field,textarea,selectField,fileField,switchRow,table,modal,closeModal,t,lang,uploadFile,isWaiting,lastSender,setMaintenance,canManageSite,refreshWaiting,openPreview};
const sectionRegistry=window.LuKaStudioSections||{};
const makeSection=name=>{
  try{
    const factory=sectionRegistry[name];
    if(typeof factory!=='function')throw new Error('Section script did not register: '+name);
    const instance=factory(moduleContext);
    if(!instance||typeof instance!=='object')throw new Error('Section module is invalid: '+name);
    return instance;
  }catch(error){
    console.error('[LuKa Studio] Section initialization failed:',name,error);
    return new Proxy({},{get:(_,method)=>async()=>{throw new Error(t('This page failed to start. Refresh the page; if it keeps happening, check the browser console.'))}});
  }
};
const overviewSection=makeSection('overview'),analyticsSection=makeSection('analytics'),catalogSection=makeSection('catalog'),releasesSection=makeSection('releases'),campaignsSection=makeSection('campaigns'),milestonesSection=makeSection('milestones'),librarySection=makeSection('library'),mediaSection=makeSection('media'),youtubeSection=makeSection('youtube'),profileSection=makeSection('profile'),builderSection=makeSection('builder'),linksSection=makeSection('links'),inboxSection=makeSection('inbox'),teamSection=makeSection('team'),activitySection=makeSection('activity'),systemSection=makeSection('system');
const {loadOverview}=overviewSection;
const {loadAnalytics,importForm,importMetrics}=analyticsSection;
const {loadCatalog,contentForm,saveContent}=catalogSection;
const {loadReleases,showRelease,saveRelease,saveLyrics}=releasesSection;
const {loadCampaigns,campaignForm,saveCampaign}=campaignsSection;
const {loadMilestones,milestoneForm,saveMilestone}=milestonesSection;
const {loadLibrary,libraryForm,saveLibrary}=librarySection;
const {loadMedia,uploadMedia}=mediaSection;
const {loadYoutube,uploadYoutubeVideo,connectYoutube,disconnectYoutube}=youtubeSection;
const {loadProfile,saveProfile,saveProfileExperience}=profileSection;
const {loadBuilder,saveBuilder}=builderSection;
const {loadLinks,saveLinks}=linksSection;
const {loadInbox,filterInbox,saveQuickReplies}=inboxSection;
const {loadTeam,inviteTeamForm,sendTeamInvite,editTeamForm,saveTeamMember}=teamSection;
const {loadActivity}=activitySection;
const {loadSystem}=systemSection;
const pages={overview:loadOverview,analytics:loadAnalytics,releases:loadReleases,catalog:loadCatalog,library:loadLibrary,media:loadMedia,campaigns:loadCampaigns,milestones:loadMilestones,youtube:loadYoutube,profile:loadProfile,builder:loadBuilder,links:loadLinks,inbox:loadInbox,team:loadTeam,activity:loadActivity,system:loadSystem};

async function deleteRecord(path,label,reload){if(!confirmAction(t('Delete this {item}? This cannot be undone.',{item:label})))return;await api(path,{method:'DELETE'});toast(t('Deleted'));await reload()}

/* ---------- Actions ---------- */
const actions={
  'logout':()=>logout(),
  'menu':()=>$('#sidebar').classList.toggle('open'),
  'close-modal':()=>closeModal(),
  'reload-page':()=>load(state.section),'refresh':()=>load(state.section),
  'toggle-lang':()=>toggleLang(),
  'command':()=>commandPalette(),
  'toggle-password':b=>{const input=$('#loginPassword');const show=input.type==='password';input.type=show?'text':'password';b.dataset.i18n=show?'Hide':'Show';b.textContent=t(b.dataset.i18n);input.focus()},
  'site-state':()=>canManageSite()?setMaintenance(!state.maintenance).then(changed=>{if(changed&&state.section==='builder')load('builder')}):load('builder'),
  'preview-site':()=>openPreview(),
  'preview-close':()=>closePreview(),
  'preview-reload':()=>{const frame=$('#previewRoot iframe');if(frame){try{localStorage.setItem('luka_studio_preview',JSON.stringify({at:Date.now(),settings:typeof state.previewDraft==='function'?state.previewDraft()||{}:{}}))}catch{}frame.src=frame.src}},
  'preview-device':b=>$('#previewRoot .preview-stage')?.classList.toggle('is-phone',b.dataset.device==='phone'),
  'new-release':()=>contentForm({kind:'release'}),
  'new-content':()=>contentForm(),
  'edit-content':(b,id)=>contentForm(state.content.find(x=>String(x.id)===id)),
  'delete-content':(b,id)=>deleteRecord('/api/admin/content/'+id,t('catalog item'),loadCatalog),
  'release-details':async(b,id)=>{state.selectedRelease=id;await load('releases')},
  'pick-release':(b,id)=>showRelease(id),
  'invite-team':()=>inviteTeamForm(),
  'edit-team':(b,id)=>{const member=state.members.find(x=>String(x.id)===id);if(member)return editTeamForm(member)},
  'suspend-team':(b,id)=>deleteRecord('/api/admin/team/'+id,t('team member access'),loadTeam),
  'new-campaign':()=>campaignForm(),
  'edit-campaign':(b,id)=>campaignForm(state.campaigns.find(x=>String(x.id)===id)),
  'delete-campaign':(b,id)=>deleteRecord('/api/admin/campaigns/'+id,t('campaign'),loadCampaigns),
  'new-milestone':()=>milestoneForm(),
  'edit-milestone':(b,id)=>milestoneForm(state.milestones.find(x=>String(x.id)===id)),
  'delete-milestone':(b,id)=>deleteRecord('/api/admin/milestones/'+id,t('milestone'),loadMilestones),
  'new-library':()=>libraryForm(),
  'edit-library':(b,id)=>libraryForm(state.library.find(x=>String(x.id)===id)),
  'delete-library':(b,id)=>deleteRecord('/api/admin/studio-library/'+id,t('library item'),loadLibrary),
  'library-tab':b=>{history.replaceState({},'',location.pathname+'?category='+b.dataset.category);state.libraryCategory=b.dataset.category;return loadLibrary()},
  'copy-media':async b=>{await navigator.clipboard.writeText(location.origin+'/media/'+b.dataset.key);toast(t('Link copied'))},
  'delete-media':b=>deleteRecord('/api/admin/media/'+encodeURIComponent(b.dataset.key),t('file'),loadMedia),
  'import-metrics':()=>importForm(),
  'download-template':()=>{const csv='metric_date,metric,value,track_title,country_code,city\n2026-11-01,plays,1200,Example Track,SA,Jeddah\n';const u=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));const link=document.createElement('a');link.href=u;link.download='luka-artist-metrics-template.csv';link.click();URL.revokeObjectURL(u)},
  'youtube-connect':()=>connectYoutube(),
  'youtube-disconnect':()=>disconnectYoutube(),
  'maintenance-on':()=>setMaintenance(true).then(changed=>changed&&load('builder')),
  'maintenance-off':()=>setMaintenance(false).then(changed=>changed&&load('builder'))
};
async function handleAction(b,event){const a=b.dataset.action,id=b.dataset.id;if(a==='backdrop'){if(b===event.target)closeModal();return}if(a==='preview-backdrop'){if(b===event.target)closePreview();return}const fn=actions[a];if(fn)return fn(b,id,event)}

/* ---------- Command palette (Ctrl/⌘ + K) ---------- */
function commandPalette(){const items=allowedPages().map(k=>[k,titles[k],t(groupOf(k))]);$('#commandRoot').innerHTML='<div class="command-palette" id="commandBackdrop"><div class="command-box" role="dialog" aria-label="'+esc(t('Go to a page'))+'"><input id="commandSearch" placeholder="'+esc(t('Go to a page… (Esc to close)'))+'" autocomplete="off"><div class="command-results">'+items.map(x=>'<button data-command="'+x[0]+'" data-search="'+esc((x[1]+' '+titleText[x[0]]).toLowerCase())+'">'+esc(x[1])+' <span class="muted">'+esc(x[2])+'</span></button>').join('')+'</div></div></div>';$('#commandSearch').focus()}

/* ---------- Events ---------- */
document.addEventListener('click',async e=>{
  // On phones, a tap outside the open menu closes it.
  const sidebar=$('#sidebar');if(sidebar?.classList.contains('open')&&!e.target.closest('#sidebar,[data-action="menu"]')){sidebar.classList.remove('open');return}
  const go=e.target.closest('[data-go]');if(go){e.preventDefault();return load(go.dataset.go)}
  const cmd=e.target.closest('[data-command]');if(cmd){$('#commandRoot').innerHTML='';return load(cmd.dataset.command)}
  if(e.target.id==='commandBackdrop'){$('#commandRoot').innerHTML='';return}
  const action=e.target.closest('[data-action]');if(action){try{await handleAction(action,e)}catch(err){toast(err.message,true)}}
});
document.addEventListener('submit',async e=>{const forms={loginForm:login,contentForm:saveContent,releaseForm:saveRelease,lyricsForm:saveLyrics,metricsForm:importMetrics,campaignForm:saveCampaign,milestoneForm:saveMilestone,libraryForm:saveLibrary,mediaUpload:uploadMedia,profileForm:saveProfile,profileExperienceForm:saveProfileExperience,teamInviteForm:sendTeamInvite,teamEditForm:saveTeamMember,builderForm:saveBuilder,linksForm:saveLinks,ytUploadForm:uploadYoutubeVideo,quickRepliesForm:saveQuickReplies};const fn=forms[e.target.id];if(fn){e.preventDefault();const submit=e.target.querySelector('[type=submit]');if(submit)submit.disabled=true;try{await fn(e)}catch(err){toast(err.message,true)}finally{if(submit&&submit.isConnected)submit.disabled=false}}});
document.addEventListener('change',async e=>{if(e.target.id==='analyticsRange'){state.range=Number(e.target.value);try{await loadAnalytics()}catch(err){toast(err.message,true)}}if(e.target.id==='ticketStatusFilter'){try{filterInbox()}catch(err){toast(err.message,true)}}});
document.addEventListener('input',e=>{
  if(e.target.id==='ticketSearch'){try{filterInbox()}catch(err){toast(err.message,true)}}
  if(e.target.id==='catalogSearch'){const q=e.target.value.toLowerCase();$$('#catalogTable tbody tr').forEach(row=>{row.hidden=q&&!row.dataset.search?.includes(q)})}
  if(e.target.id==='commandSearch'){const q=e.target.value.trim().toLowerCase();$$('#commandRoot [data-command]').forEach(b=>{b.hidden=q&&!b.dataset.search.includes(q)})}
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){closeModal();closePreview();$('#commandRoot').innerHTML='';$('#sidebar').classList.remove('open')}
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();commandPalette()}
  if(e.key==='Enter'&&e.target.id==='commandSearch'){const first=$$('#commandRoot [data-command]').find(b=>!b.hidden);if(first){$('#commandRoot').innerHTML='';load(first.dataset.command)}}
});

/* ---------- Motion & light ---------- */
const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer=window.matchMedia('(pointer: fine)').matches;
function playEntrance(){const page=$('#page');page.classList.remove('page-enter');void page.offsetWidth;page.classList.add('page-enter');countUp(page)}
// Numbers in summary tiles count up from zero when a page opens.
function countUp(root){
  if(reduceMotion)return;
  $$('.kpi strong, .ticket-stat b, .today-item strong',root).forEach(el=>{
    const text=el.textContent.trim();if(!/^[\d,]+$/.test(text)||el.dataset.counted)return;
    const target=Number(text.replace(/,/g,''));if(!target)return;el.dataset.counted='1';
    const start=performance.now(),duration=900;
    const step=now=>{const p=Math.min(1,(now-start)/duration);const eased=1-Math.pow(1-p,4);el.textContent=Math.round(target*eased).toLocaleString('en-US');if(p<1)requestAnimationFrame(step)};
    el.textContent='0';requestAnimationFrame(step);
  });
}
// Surfaces that catch the pointer light.
const LIT='.panel,.today-item,.ticket-card,.kpi,.empty-state,.login-card';
function markLit(root){$$(LIT,root).forEach(el=>el.classList.add('lit'))}
let lightFrame=0,lightEvent=null;
document.addEventListener('pointermove',e=>{
  if(!finePointer)return;lightEvent=e;if(lightFrame)return;
  lightFrame=requestAnimationFrame(()=>{lightFrame=0;const ev=lightEvent;const el=ev.target.closest?.('.lit');
    if(el){const r=el.getBoundingClientRect();el.style.setProperty('--mx',(ev.clientX-r.left)+'px');el.style.setProperty('--my',(ev.clientY-r.top)+'px')}
    // Login: the card tilts toward the pointer and the disc drifts the other way.
    const login=$('#loginScreen');if(login&&!login.hidden&&!reduceMotion){const x=ev.clientX/window.innerWidth-.5,y=ev.clientY/window.innerHeight-.5;const card=$('#loginForm');card.style.setProperty('--ry',(x*6)+'deg');card.style.setProperty('--rx',(-y*6)+'deg');const disc=$('.login-disc');disc.style.setProperty('--px',(-x*30)+'px');disc.style.setProperty('--py',(-y*30)+'px')}
  });
},{passive:true});
document.addEventListener('keyup',e=>{if(e.target.id==='loginPassword'&&e.getModifierState)$('#capsNote').hidden=!e.getModifierState('CapsLock')});
new MutationObserver(()=>markLit(document.body)).observe(document.body,{childList:true,subtree:true});
markLit(document.body);
window.addEventListener('resize',()=>positionPill());

/* ---------- Start ---------- */
applyShellText();
let startupSettled=false;
const startupWatchdog=setTimeout(()=>{if(startupSettled)return;const page=$('#page');if(page&&page.querySelector('.loading'))page.innerHTML='<div class="error-banner">'+esc(t('The workspace did not finish opening. Check your connection and try again.'))+'</div><button class="btn" data-action="reload-page">'+esc(t('Try again'))+'</button>'},12000);
verify().then(async ok=>{if(ok){const params=new URLSearchParams(location.search);if(params.get('youtube')==='connected')toast(t('YouTube channel connected'));await load(allowedPages()[0])}}).catch(err=>{console.error('[LuKa Studio] Startup failed:',err);$('#appShell').hidden=true;$('#loginScreen').hidden=false;const error=$('#loginError');if(error){error.textContent=err.message||t('The workspace could not start. Refresh the page.');error.hidden=false}}).finally(()=>{startupSettled=true;clearTimeout(startupWatchdog)});
})();
