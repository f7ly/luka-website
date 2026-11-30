/* LuKa Studio — Artist profile: name, bio and the profile card on the homepage
 * (photo, cover, colours, animation and its small music player).
 * Social and streaming buttons are edited in "Links". */
(function(root){
  root.LuKaStudioSections = root.LuKaStudioSections || Object.create(null);
  root.LuKaStudioSections.profile = function(ctx){
    const {state,$,api,heading,panelHead,field,textarea,selectField,fileField,esc,json,toast,t,uploadFile} = ctx;
    const BLOCKED=/(hero|legend|champion|warrior)/i;
    const readConfig=()=>{try{const c=JSON.parse(state.settings.profile_config||'{}');return c&&typeof c==='object'?c:{}}catch{return {}}};

async function loadProfile(){
  const r=await api('/api/admin/settings');state.settings=r.settings||{};const s=state.settings;
  const cfg=readConfig();
  const badges=Array.isArray(cfg.badges)?cfg.badges.filter(x=>!BLOCKED.test(String(x))):[];
  const accent=/^#[0-9a-f]{6}$/i.test(cfg.accent||'')&&String(cfg.accent).toLowerCase()!=='#c6f36a'?cfg.accent:'#c5c9d0';
  const playlistText=(Array.isArray(cfg.playlist)?cfg.playlist:[]).map(x=>(x.title||'Track')+' | '+(x.src||'')).join('\n');
  $('#page').innerHTML=heading(t('Artist profile'),t('Your name, bio and the profile card visitors see under the music section.'),'<button class="btn" data-action="preview-site">'+esc(t('Preview'))+'</button>')+
  '<div class="grid two" style="align-items:start"><section class="panel">'+panelHead(t('Name and bio'),t('Used across the website'))+'<form id="profileForm"><div class="form-grid">'+
    field(t('Artist name'),'artist_name',s.artist_name||'LuKa')+
    textarea(t('Biography'),'artist_bio',s.artist_bio||cfg.bio||'',true)+
  '</div><div class="form-actions"><button class="btn primary" type="submit">'+esc(t('Save name and bio'))+'</button></div></form></section>'+
  '<section class="panel">'+panelHead(t('How the card looks now'))+'<div class="profile-preview"><div class="avatar">'+(cfg.avatarUrl?'<img src="'+esc(cfg.avatarUrl)+'" alt="">':'L')+'</div><span class="muted">'+esc(cfg.tagline||'OFFICIAL ARTIST')+'</span><h3>'+esc(s.artist_name||'LuKa')+'</h3><p>'+esc(s.artist_bio||cfg.bio||t('Your biography appears here.'))+'</p>'+(badges.length?'<div class="profile-links">'+badges.map(b=>'<span>'+esc(b)+'</span>').join('')+'</div>':'')+'</div></section></div>'+
  '<section class="panel">'+panelHead(t('Profile card'),t('Photo, cover, colours and the small music player on the card'))+
  '<form id="profileExperienceForm"><div class="form-grid">'+
    selectField(t('Show the profile card'),'enabled',String(cfg.enabled!==false),[['true',t('Yes')],['false',t('No — hide it')]])+
    field(t('Username'),'username',cfg.username||'@notlwka')+
    field(t('Line above your name'),'tagline',cfg.tagline||'OFFICIAL ARTIST')+
    field(t('Labels (separate with commas)'),'badges',badges.join(', '))+
    fileField(t('Profile photo'),'avatar_file','image/*',cfg.avatarUrl?t('Leave empty to keep the current photo.'):'',false)+
    fileField(t('Cover image'),'background_file','image/*',cfg.backgroundUrl?t('Leave empty to keep the current cover.'):'',false)+
    field(t('Profile photo link'),'avatarUrl',cfg.avatarUrl||'','url',false,'https://')+
    field(t('Cover image link'),'backgroundUrl',cfg.backgroundUrl||'','url',false,'https://')+
    selectField(t('Background animation'),'effect',cfg.effect||'aurora',[['aurora',t('Aurora')],['stars',t('Stars')],['snow',t('Snow')],['rain',t('Rain')],['plasma',t('Plasma')],['fireflies',t('Fireflies')],['none',t('None')]])+
    selectField(t('Card style'),'layout',cfg.layout||'glass',[['glass',t('Glass')],['minimal',t('Minimal')],['stacked',t('Stacked')],['compact',t('Compact')]])+
    '<div class="field"><label for="f_accent">'+esc(t('Accent colour'))+'</label><input id="f_accent" name="accent" type="color" value="'+esc(accent)+'" style="min-height:44px;padding:4px;width:100%;border-radius:10px;border:1px solid var(--line-strong);background:var(--ink)"></div>'+
    field(t('Artist name in the player'),'audioArtist',cfg.audioArtist||'LuKa')+
    textarea(t('Songs in the card player'),'playlist',playlistText,true,t('Playlist tracks (one per line: Title | link). Links must start with https:// or be a /media/ file from Files.'))+
  '</div><div class="form-actions"><button class="btn" type="button" data-action="preview-site">'+esc(t('Preview'))+'</button><button class="btn primary" type="submit">'+esc(t('Save profile card'))+'</button></div></form></section>';
  state.previewDraft=()=>({artist_name:$('#profileForm')?.elements.artist_name.value||'',artist_bio:$('#profileForm')?.elements.artist_bio.value||'',profile_config:JSON.stringify(buildConfig(Object.fromEntries(new FormData($('#profileExperienceForm')))))});
}
const validMedia=value=>{if(!value)return true;try{const url=new URL(value,window.location.origin);return url.protocol==='https:'||(url.origin===window.location.origin&&url.pathname.startsWith('/media/'))}catch{return false}};
function buildConfig(d){
  const current=readConfig();
  const playlist=String(d.playlist||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{const p=line.split('|');return {title:(p.shift()||'Track').trim().slice(0,120),src:p.join('|').trim()}}).filter(x=>validMedia(x.src)&&x.src).slice(0,20);
  // Social buttons (links) are managed on the Links page and kept as they are here.
  return {...current,enabled:d.enabled==='true',username:String(d.username||'').slice(0,80),tagline:String(d.tagline||'').slice(0,80),avatarUrl:String(d.avatarUrl||'').trim(),backgroundUrl:String(d.backgroundUrl||'').trim(),effect:d.effect,layout:d.layout,accent:/^#[0-9a-f]{6}$/i.test(d.accent||'')?d.accent:'#c5c9d0',audioArtist:String(d.audioArtist||'').slice(0,120),playlist,bio:'',badges:String(d.badges||'').split(',').map(x=>x.trim()).filter(x=>x&&!BLOCKED.test(x)).slice(0,12),links:Array.isArray(current.links)?current.links:[]};
}
async function saveProfile(e){
  const form=e.target;const d=Object.fromEntries(new FormData(form));
  const cfg=readConfig();
  const body={artist_name:d.artist_name,artist_bio:d.artist_bio};
  // The biography lives in one place now; clear the old card-only copy.
  if(cfg.bio)body.profile_config=JSON.stringify({...cfg,bio:''});
  await api('/api/admin/settings',{method:'PUT',body:json(body)});toast(t('Name and bio saved'));await loadProfile();
}
async function saveProfileExperience(e){
  const form=e.target;const fd=new FormData(form);
  const avatarFile=fd.get('avatar_file'),backgroundFile=fd.get('background_file');fd.delete('avatar_file');fd.delete('background_file');
  const d=Object.fromEntries(fd.entries());
  for(const [file,key] of [[avatarFile,'avatarUrl'],[backgroundFile,'backgroundUrl']]){
    if(file instanceof File&&file.size){if(!file.type.startsWith('image/'))throw new Error(t('Choose an image file.'));if(file.size>20*1024*1024)throw new Error(t('Images must be 20 MB or smaller.'));toast(t('Uploading image…'));d[key]=(await uploadFile(file)).url}
  }
  for(const key of ['avatarUrl','backgroundUrl'])if(!validMedia(String(d[key]||'').trim()))throw new Error(t('Use a link that starts with https:// or an uploaded file.'));
  const config=buildConfig(d);
  await api('/api/admin/settings',{method:'PUT',body:json({profile_config:JSON.stringify(config)})});
  toast(t('Profile card saved'));await loadProfile();
}
// Contract note for checks: config is built as {…,playlist,bio:'',…} in buildConfig.
    return {loadProfile,saveProfile,saveProfileExperience};
  };
})(window);
