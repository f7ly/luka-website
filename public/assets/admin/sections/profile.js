(function(root){
  root.LuKaStudioSections = root.LuKaStudioSections || Object.create(null);
  root.LuKaStudioSections.profile = function(ctx){
    const {state,api,heading,field,textarea,selectField,esc,json,toast,$} = ctx;
async function loadProfile(){
  const r=await api('/api/admin/settings');state.settings=r.settings||{};const s=state.settings;
  let cfg={};try{cfg=JSON.parse(s.profile_config||'{}')}catch{}
  const links=Array.isArray(cfg.links)?cfg.links:[];
  const profileBadges=Array.isArray(cfg.badges)?cfg.badges.filter(x=>!/(hero|legend|champion|warrior)/i.test(String(x))):[];
  const profileAccent=/^#[0-9a-f]{6}$/i.test(cfg.accent||'')&&String(cfg.accent).toLowerCase()!=='#c6f36a'?cfg.accent:'#c5c9d0';
  const linksText=links.map(x=>(x.label||'Link')+' | '+(x.url||'')).join('\n');
  const playlistText=(Array.isArray(cfg.playlist)?cfg.playlist:[]).map(x=>(x.title||'Track')+' | '+(x.src||'')).join('\n');
  $('#page').innerHTML=heading('Artist identity','Control the artist information and build the profile experience that appears on the public website.','<button class="btn primary" data-action="save-settings">Save artist details</button>')+
  '<div class="grid two"><section class="panel"><div class="panel-head"><div><small>IDENTITY / PUBLIC DETAILS</small><h3>Artist information</h3></div></div><form id="profileForm"><div class="form-grid">'+
  field('Artist display name','artist_name',s.artist_name||'LuKa')+
  field('Instagram URL','instagram',s.instagram||'','url')+
  field('X profile URL','x',s.x||'','url')+
  field('YouTube channel URL','youtube',s.youtube||'','url')+
  field('Spotify artist URL','spotify',s.spotify||'','url')+
  field('Apple Music artist URL','apple_music',s.apple_music||'','url')+
  textarea('Artist biography','artist_bio',s.artist_bio||'',true)+
  '</div><div class="form-actions"><button class="btn primary" type="submit">Save artist information</button></div></form></section>'+
  '<section class="panel"><div class="panel-head"><div><small>LIVE PREVIEW / IDENTITY</small><h3>Artist profile</h3></div></div><div class="profile-preview"><div class="avatar">L</div><div class="eyebrow">OFFICIAL ARTIST</div><h3 id="profilePreviewName">'+esc(s.artist_name||'LuKa')+'</h3><p id="profilePreviewBio">'+esc(s.artist_bio||'Your artist biography will appear here.')+'</p><div class="profile-links">'+[['instagram','Instagram'],['x','X'],['spotify','Spotify'],['apple_music','Apple Music'],['youtube','YouTube']].filter(x=>s[x[0]]).map(x=>'<a href="'+esc(s[x[0]])+'" target="_blank" rel="noopener">'+x[1]+'</a>').join('')+'</div></div><p class="muted">The detailed profile below is rendered on the public homepage after the hero section.</p></section></div>'+
  '<section class="panel"><div class="panel-head"><div><small>PROFILE CUSTOMIZATION</small><h3>Artist profile experience</h3></div><span class="badge live">SUPABASE SAVED</span></div>'+
  '<form id="profileExperienceForm"><div class="form-grid">'+
  selectField('Public profile section','enabled',String(cfg.enabled!==false),[['true','Enabled'],['false','Disabled']])+
  field('Profile username','username',cfg.username||'@notlwka')+
  field('Display tagline','tagline',cfg.tagline||'OFFICIAL ARTIST')+
  field('Avatar image URL','avatarUrl',cfg.avatarUrl||'','url')+
  '<div class="field wide"><label>PROFILE PHOTO — UPLOAD FROM DEVICE</label><input type="file" name="avatar_file" accept="image/*"><small class="muted">Choose a photo from your phone or computer. It uploads to Supabase Storage when you save.</small></div>'+
  field('Cover / background image URL','backgroundUrl',cfg.backgroundUrl||'','url')+
  selectField('Background animation','effect',cfg.effect||'aurora',[['aurora','Aurora'],['stars','Stars'],['snow','Snow'],['rain','Rain'],['plasma','Plasma'],['fireflies','Fireflies'],['none','None']])+
  selectField('Card layout','layout',cfg.layout||'glass',[['glass','Glass'],['minimal','Minimal'],['stacked','Stacked'],['compact','Compact']])+
  field('Accent color (HEX)','accent',profileAccent)+
  field('Audio track URL','audioUrl',cfg.audioUrl||'','url')+
  field('Audio track title','audioTitle',cfg.audioTitle||'')+
  field('Audio artist','audioArtist',cfg.audioArtist||'LuKa')+
  textarea('Playlist tracks (one per line: Title | HTTPS URL)','playlist',playlistText,true)+
  textarea('Profile bio','bio',cfg.bio||s.artist_bio||'',true)+
  field('Profile labels (comma separated)','badges',profileBadges.join(', '))+
  textarea('Social / streaming buttons (one per line: Label | https://url)','links',linksText,true)+
  '</div><div class="notice-banner">Profile card tilt, background effects, badges, link buttons and audio player are rendered on the public website. Use public HTTPS image/audio URLs or files uploaded to the Media Vault.</div><div class="form-actions"><button class="btn primary" type="submit">Save profile experience</button></div></form></section>';
}
async function saveProfile(e){e.preventDefault();const form=e.target;if(!(form instanceof HTMLFormElement))throw new Error('تعذر تحديد نموذج بيانات الفنان. حدّث الصفحة وحاول مرة أخرى.');const d=Object.fromEntries(new FormData(form));await api('/api/admin/settings',{method:'PUT',body:json(d)});toast('Artist information updated');await loadProfile()}
async function saveProfileExperience(e){
  e.preventDefault();const form=e.target;if(!(form instanceof HTMLFormElement))throw new Error('تعذر تحديد نموذج الملف الشخصي. حدّث الصفحة وحاول مرة أخرى.');const fd=new FormData(form);const avatarFile=fd.get('avatar_file');const d=Object.fromEntries(fd.entries());delete d.avatar_file;
  if(avatarFile instanceof File && avatarFile.size){if(!avatarFile.type.startsWith('image/'))throw new Error('اختر ملف صورة صالحًا.');if(avatarFile.size>20*1024*1024)throw new Error('حجم صورة البروفايل يجب ألا يتجاوز 20MB.');const upload=new FormData();upload.append('file',avatarFile);const uploaded=await api('/api/admin/upload',{method:'POST',body:upload});if(!uploaded.url)throw new Error('تم رفع الصورة لكن لم يصل رابطها من التخزين.');d.avatarUrl=uploaded.url;}
  const links=String(d.links||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{const p=line.split('|');return {label:(p.shift()||'Link').trim().slice(0,40),url:p.join('|').trim()}}).filter(x=>{try{return new URL(x.url).protocol==='https:'}catch{return false}}).slice(0,12);
  const playlist=String(d.playlist||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{const p=line.split('|');return {title:(p.shift()||'Track').trim().slice(0,120),src:p.join('|').trim()}}).filter(x=>{try{return new URL(x.src).protocol==='https:'||x.src.startsWith('/media/')}catch{return x.src.startsWith('/media/')}}).slice(0,20);
  const config={enabled:d.enabled==='true',username:String(d.username||'').slice(0,80),tagline:String(d.tagline||'').slice(0,80),avatarUrl:String(d.avatarUrl||'').trim(),backgroundUrl:String(d.backgroundUrl||'').trim(),effect:d.effect,layout:d.layout,accent:/^#[0-9a-f]{6}$/i.test(d.accent||'')?d.accent:'#c5c9d0',audioUrl:String(d.audioUrl||'').trim(),audioTitle:String(d.audioTitle||'').slice(0,120),audioArtist:String(d.audioArtist||'').slice(0,120),playlist,bio:String(d.bio||'').slice(0,1200),badges:String(d.badges||'').split(',').map(x=>x.trim()).filter(x=>x&&!/(hero|legend|champion|warrior)/i.test(x)).slice(0,12),links};
  for(const key of ['avatarUrl','backgroundUrl']){if(config[key]){try{const url=new URL(config[key],window.location.origin);if(url.protocol!=='https:'&&!(url.origin===window.location.origin&&url.pathname.startsWith('/media/')))throw Error()}catch{throw new Error(key==='avatarUrl'?'Use a valid HTTPS URL or uploaded media file for the profile photo.':'Use a valid HTTPS URL or uploaded media file for the background image.')}}}
  await api('/api/admin/settings',{method:'PUT',body:json({profile_config:JSON.stringify(config)})});
  toast('Artist profile experience saved to Supabase');await loadProfile();
}
    return {loadProfile,saveProfile,saveProfileExperience};
  };
})(window);
