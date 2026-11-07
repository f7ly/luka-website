/* LuKa Studio — resilient Audio & Video library manager. */
(function(root){
'use strict';
root.LuKaStudioSections=root.LuKaStudioSections||Object.create(null);
root.LuKaStudioSections.library=function(ctx){
 const {state,$,api,json,esc,toast,heading,empty,statusBadge,field,textarea,selectField,table,modal,closeModal}=ctx;
 const $id=id=>document.getElementById(id);
 const fileName=value=>String(value||'').split('/').pop().split('?')[0]||'';
 const extension=value=>(fileName(value).match(/\.([a-z0-9]{2,8})$/i)||[])[1]?.toUpperCase()||'LINK';
 const isYouTube=value=>{try{return ['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be'].includes(new URL(value).hostname.toLowerCase())}catch{return false}};
 const isLocalUpload=value=>String(value||'').startsWith('/media/uploads/');
 const audioAccept='audio/*,.mp3,.mp2,.m4a,.m4b,.m4p,.m4r,.aac,.wav,.wave,.ogg,.oga,.opus,.flac,.aiff,.aif,.alac,.wma,.amr,.3gp,.mka,.caf,.au,.mid,.midi,.ape,.mpc,.wv,.dsf,.dff,.tta,.tak,.ra,.ram,.ac3,.eac3,.dts,.voc,.snd,.spx';
 let filterText='';
 let filterStatus='all';
 async function loadLibrary(){
  const requested=new URLSearchParams(location.search).get('category')||state.libraryCategory||'audio';
  const category=['audio','video','frequency'].includes(requested)?requested:'audio';
  state.libraryCategory=category;
  const r=await api('/api/admin/studio-library?category='+encodeURIComponent(category));
  state.library=Array.isArray(r.items)?r.items:[];
  const published=state.library.filter(x=>Number(x.published)===1).length;
  const drafts=state.library.length-published;
  const tabs=['audio','video','frequency'].map(k=>'<button class="btn '+(k===category?'primary':'')+'" data-action="library-tab" data-category="'+k+'">'+k.toUpperCase()+'</button>').join(' ');
  const toolbar='<div class="library-tools"><label class="library-search"><span>⌕</span><input id="librarySearch" type="search" placeholder="Search titles, files and links…" value="'+esc(filterText)+'"></label><select id="libraryStatusFilter" aria-label="Filter by visibility"><option value="all" '+(filterStatus==='all'?'selected':'')+'>All visibility</option><option value="published" '+(filterStatus==='published'?'selected':'')+'>Published</option><option value="draft" '+(filterStatus==='draft'?'selected':'')+'>Drafts</option></select><span class="muted">'+state.library.length+' items · '+published+' live · '+drafts+' drafts</span></div>';
  const rowsFor=()=>state.library.filter(x=>(!filterText||[x.title,x.description,x.media_url,x.external_url].join(' ').toLowerCase().includes(filterText.toLowerCase()))&&(filterStatus==='all'||(filterStatus==='published'?Number(x.published)===1:Number(x.published)!==1))).map((x,index)=>{
   const source=x.external_url?(isYouTube(x.external_url)?'YouTube':/spotify/i.test(x.external_url)?'Spotify':/apple\.com/i.test(x.external_url)?'Apple Music':'Platform'):x.media_url?'Device / direct URL':'No source';
   const cover=x.artwork_url?'<img class="library-row-cover" loading="lazy" src="'+esc(x.artwork_url)+'" alt="">':'<span class="library-row-cover library-row-cover-empty">♫</span>';
   return '<tr><td><div class="library-row-title">'+cover+'<span><b>'+esc(x.title||'Untitled')+'</b><small>'+esc(fileName(x.media_url)||source)+'</small></span></div></td><td>'+esc(x.category)+'</td><td>'+esc(source)+'</td><td>'+(x.artwork_url?'<span class="badge good">Cover</span>':'<span class="muted">No cover</span>')+'</td><td>'+statusBadge(Number(x.published)?'published':'draft')+'</td><td>'+esc(String(x.sort_order??0))+'</td><td><div class="row-actions"><button class="btn small" data-action="library-move" data-id="'+esc(x.id)+'" data-direction="up" aria-label="Move up" title="Move up">↑</button><button class="btn small" data-action="library-move" data-id="'+esc(x.id)+'" data-direction="down" aria-label="Move down" title="Move down">↓</button><button class="btn small" data-action="edit-library" data-id="'+esc(x.id)+'">Edit</button><button class="btn small" data-action="duplicate-library" data-id="'+esc(x.id)+'">Duplicate</button><button class="btn small danger" data-action="delete-library" data-id="'+esc(x.id)+'">Delete</button></div></td></tr>';
  });
  const renderRows=()=>{const rows=rowsFor();const target=$id('libraryRows');if(target)target.innerHTML=rows.length?table(['TITLE / FILE','COLLECTION','SOURCE','ARTWORK','STATUS','ORDER','ACTIONS'],rows):empty('No matching items','Try another search or change the visibility filter.');};
  const actions='<button class="btn primary" data-action="new-library">＋ Add item</button>';
  $('#page').innerHTML=heading('Audio & Video',category==='audio'?'Your audio library — uploads, streaming links, covers, playlist order and publishing.':'Manage video and frequency assets, artwork, order and publishing.',actions)+'<div class="toolbar library-toolbar">'+tabs+'</div>'+toolbar+'<div id="libraryRows">'+(rowsFor().length?table(['TITLE / FILE','COLLECTION','SOURCE','ARTWORK','STATUS','ORDER','ACTIONS'],rowsFor()):empty('Library is empty','Add an audio file or paste a streaming link to get started.'))+'</div>';
  $id('librarySearch')?.addEventListener('input',e=>{filterText=e.target.value;renderRows()});
  $id('libraryStatusFilter')?.addEventListener('change',e=>{filterStatus=e.target.value;renderRows()});
 }
 function libraryForm(x){
  const v=x||{},category=v.category||state.libraryCategory||'audio',audio=category==='audio'||category==='frequency';
  const initialMode=v.external_url?'platform':(isLocalUpload(v.media_url)?'upload':(v.media_url?'direct':'upload'));
  const coverPreview=v.artwork_url?'<div class="library-cover-preview"><img src="'+esc(v.artwork_url)+'" alt="Current artwork"><span>Current cover</span></div>':'<div class="library-cover-preview is-empty"><span>♫</span><small>Artwork preview</small></div>';
  const mediaPreview=v.media_url?'<div class="library-current"><span>Current media</span><a href="'+esc(v.media_url)+'" target="_blank" rel="noopener">'+esc(fileName(v.media_url))+'</a></div>':'';
  const sourceOptions=audio?[['upload','Upload from device'],['platform','Spotify / Apple Music / SoundCloud'],['direct','Direct audio URL or YouTube']]:[['upload','Upload from device'],['direct','Direct media URL']];
  const body='<form id="libraryForm" data-id="'+esc(v.id||'')+'" novalidate>'+
   '<div class="form-grid">'+
   selectField('Collection','category',category,[['audio','Audio'],['video','Video'],['frequency','Frequency']])+
   selectField('Add using','source_mode',initialMode,sourceOptions)+
   field('Title (optional)','title',v.title||'')+
   textarea('Description (optional)','description',v.description||'',true)+
   '<div class="field wide library-source-field" id="libraryPlatformField" hidden><label>STREAMING LINK</label><input type="url" name="external_url" id="libraryPlatformUrl" value="'+esc(v.external_url||'')+'" placeholder="Paste Spotify, Apple Music or SoundCloud track link"><div class="library-preview-actions"><button type="button" class="btn small" id="libraryPreviewLink">Fetch title & cover</button><span id="libraryPreviewStatus" class="muted" aria-live="polite">We’ll try to retrieve the title and cover automatically.</span></div><div id="libraryLinkPreview" class="library-link-preview" hidden></div></div>'+
   '<div class="field wide library-source-field" id="libraryDirectField" hidden><label>DIRECT AUDIO URL OR YOUTUBE LINK</label><input type="url" name="media_url" id="libraryDirectUrl" value="'+esc(initialMode==='direct'?v.media_url||'':'')+'" placeholder="https://…"><div class="library-preview-actions"><button type="button" class="btn small" id="libraryPreviewDirect">Fetch title & cover</button><span id="libraryDirectPreviewStatus" class="muted" aria-live="polite">YouTube details and thumbnail can be fetched automatically.</span></div><div id="libraryDirectPreview" class="library-link-preview" hidden></div></div>'+
   '<input type="hidden" name="artwork_url" value="'+esc(v.artwork_url||'')+'"><input type="hidden" name="current_media_url" value="'+esc(v.media_url||'')+'">'+
   '<div class="field wide library-source-field" id="libraryUploadField"><label>'+(audio?'AUDIO FILE':'MEDIA FILE')+' (OPTIONAL)</label><input type="file" name="audio_file" id="libraryAudioFile" accept="'+(audio?audioAccept:'audio/*,video/*,image/*')+'"><small class="hint">'+(audio?'Choose an audio file. Upload accepts a broad range of extensions; actual playback support depends on the browser codec.':'Choose a media file supported by the browser.')+' Leave empty to keep the current file.</small>'+mediaPreview+'<label class="library-check"><input type="checkbox" name="remove_media" value="1" '+(!v.media_url?'disabled':'')+'> Remove current media file</label><div class="library-upload-progress" id="libraryAudioProgress" hidden><i></i><span>0%</span></div></div>'+
   '<div class="field wide"><label>ARTWORK / COVER (OPTIONAL)</label><input type="file" name="artwork_file" id="libraryArtworkFile" accept="image/*"><small class="hint">Choose a cover image from your device. No image URL needed.</small>'+coverPreview+'<label class="library-check"><input type="checkbox" name="remove_artwork" value="1" '+(!v.artwork_url?'disabled':'')+'> Remove current cover</label></div>'+
   field('Sort order','sort_order',v.sort_order??0,'number')+
   selectField('Visibility','published',String(v.published??1),[['1','Published'],['0','Draft']])+
   '</div><div class="library-save-status" id="librarySaveStatus" role="status" aria-live="polite"></div>'+
   '<div class="form-actions"><button type="button" class="btn" data-action="close-modal">Cancel</button><button class="btn primary" type="submit" data-library-save>Save item</button></div></form>';
  modal(v.id?'Edit library item':'New library item',body);
  const form=$id('libraryForm');if(!form)return;
  const node=name=>form.querySelector('[name="'+name+'"]');
  const mode=node('source_mode'),platformField=$id('libraryPlatformField'),directField=$id('libraryDirectField'),uploadField=$id('libraryUploadField');
  const syncMode=()=>{const m=mode?.value||'upload';if(platformField)platformField.hidden=m!=='platform';if(directField)directField.hidden=m!=='direct';if(uploadField)uploadField.hidden=m!=='upload';};
  mode?.addEventListener('change',syncMode);syncMode();
  const setStatus=(id,msg)=>{const n=$id(id);if(n)n.textContent=msg};
  let previewSequence=0;
  const fetchPreview=async(link,kind)=>{
   const sequence=++previewSequence,button=$id(kind==='platform'?'libraryPreviewLink':'libraryPreviewDirect'),statusId=kind==='platform'?'libraryPreviewStatus':'libraryDirectPreviewStatus',box=$id(kind==='platform'?'libraryLinkPreview':'libraryDirectPreview');
   if(!link){setStatus(statusId,'Paste a link first.');return null;}
   if(button){button.disabled=true;button.textContent='Fetching…';}
   setStatus(statusId,'Fetching title and artwork…');
   try{
    const response=await fetch('/api/media/preview?url='+encodeURIComponent(link),{credentials:'same-origin',cache:'force-cache'});
    const data=await response.json();if(!response.ok||!data.ok)throw new Error(data.error||'Could not read this link.');
    if(sequence!==previewSequence)return null;
    if(data.title&&!String(node('title')?.value||'').trim())node('title').value=data.title;
    if(data.thumbnail&&!String(node('artwork_url')?.value||'').trim())node('artwork_url').value=data.thumbnail;
    if(box){box.innerHTML=(data.thumbnail?'<img src="'+esc(data.thumbnail)+'" alt="Artwork">':'<span class="library-preview-placeholder">♫</span>')+'<div><strong>'+esc(data.title||'Track found')+'</strong><small>'+esc(data.provider||'Streaming platform')+'</small></div>';box.hidden=false;}
    setStatus(statusId,data.thumbnail?'Title and cover detected.':'Title detected; cover was not supplied by the platform.');
    return data;
   }catch(error){setStatus(statusId,error.message);return null;}
   finally{if(button){button.disabled=false;button.textContent='Fetch title & cover';}}
  };
  const platformInput=$id('libraryPlatformUrl'),directInput=$id('libraryDirectUrl');
  $id('libraryPreviewLink')?.addEventListener('click',()=>fetchPreview(platformInput?.value,'platform'));
  $id('libraryPreviewDirect')?.addEventListener('click',()=>fetchPreview(directInput?.value,'direct'));
  let debounceTimer;
  platformInput?.addEventListener('change',()=>fetchPreview(platformInput.value,'platform'));
  directInput?.addEventListener('change',()=>{if(isYouTube(directInput.value))fetchPreview(directInput.value,'direct')});
  [platformInput,directInput].forEach(input=>input?.addEventListener('paste',()=>{clearTimeout(debounceTimer);debounceTimer=setTimeout(()=>{if(input===platformInput&&input.value)fetchPreview(input.value,'platform');if(input===directInput&&isYouTube(input.value))fetchPreview(input.value,'direct')},500)}));
  const audioInput=$id('libraryAudioFile');
  audioInput?.addEventListener('change',()=>{
   const file=audioInput.files?.[0],box=$id('libraryLocalPreview');if(!box)return;
   box.innerHTML='';if(!file){box.hidden=true;return;}
   const url=URL.createObjectURL(file),player=document.createElement('audio');player.controls=true;player.preload='metadata';player.src=url;player.style.width='100%';
   const label=document.createElement('small');label.textContent=file.name+' · '+(file.size/1024/1024).toFixed(1)+' MB';
   box.append(player,label);box.hidden=false;
  });
  const artworkInput=$id('libraryArtworkFile');
  artworkInput?.addEventListener('change',()=>{const file=artworkInput.files?.[0];if(!file)return;const preview=artworkInput.parentElement.querySelector('.library-cover-preview');if(!preview)return;const url=URL.createObjectURL(file);preview.classList.remove('is-empty');preview.innerHTML='<img src="'+url+'" alt="Selected artwork"><span>'+esc(file.name)+'</span>';});
 }
 function uploadOptionalFile(file,progressId){
  if(!file)return Promise.resolve(null);
  return new Promise((resolve,reject)=>{
   const data=new FormData();data.append('file',file,file.name);
   const xhr=new XMLHttpRequest();xhr.open('POST','/api/admin/upload');xhr.withCredentials=true;xhr.timeout=300000;
   const progress=$id(progressId),bar=progress?.querySelector('i'),label=progress?.querySelector('span');
   if(progress)progress.hidden=false;
   xhr.upload.onprogress=event=>{if(event.lengthComputable){const pct=Math.round(event.loaded/event.total*100);if(bar)bar.style.width=pct+'%';if(label)label.textContent=pct+'%';}};
   xhr.onload=()=>{let result={};try{result=JSON.parse(xhr.responseText)}catch{}if(xhr.status>=200&&xhr.status<300&&result.url)resolve(result.url);else reject(new Error(result.error||result.detail||'Upload failed ('+xhr.status+').'));};
   xhr.onerror=()=>reject(new Error('Network error while uploading. Check your connection and retry.'));
   xhr.ontimeout=()=>reject(new Error('Upload timed out. The file may be too large or the connection is slow.'));
   xhr.send(data);
  });
 }
 async function saveLibrary(event){
  event?.preventDefault?.();
  const form=event?.currentTarget?.id==='libraryForm'?event.currentTarget:(event?.target?.id==='libraryForm'?event.target:event?.target?.closest?.('form#libraryForm'));
  if(!form||form.id!=='libraryForm'||!form.elements)throw new Error('Library form not found. Close the window and open it again.');
  if(form.dataset.saving==='1')return;
  form.dataset.saving='1';
  const button=form.querySelector('[data-library-save]'),status=$id('librarySaveStatus');
  const oldLabel=button?.textContent||'Save item';if(button){button.disabled=true;button.textContent='Saving…';}
  const setStatus=msg=>{if(status)status.textContent=msg;};
  try{
   const raw=Object.fromEntries(new FormData(form));
   const id=String(form.getAttribute('data-id')||form.dataset?.id||'').trim();
   const mode=String(raw.source_mode||'upload'),category=String(raw.category||state.libraryCategory||'audio');
   const audioFile=form.elements.namedItem('audio_file')?.files?.[0]||null;
   const artworkFile=form.elements.namedItem('artwork_file')?.files?.[0]||null;
   const removeMedia=!!form.elements.namedItem('remove_media')?.checked;
   const removeArtwork=!!form.elements.namedItem('remove_artwork')?.checked;
   delete raw.audio_file;delete raw.artwork_file;delete raw.source_mode;delete raw.remove_media;delete raw.remove_artwork;
   if(!['audio','video','frequency'].includes(category))throw new Error('Choose a valid collection.');
   let mediaUploadPromise=null,artworkUploadPromise=null;
   if(mode==='upload'){
    raw.external_url='';
    if(audioFile){setStatus('Uploading media…');mediaUploadPromise=uploadOptionalFile(audioFile,'libraryAudioProgress');}
    else raw.media_url=removeMedia?'':String(raw.current_media_url||'');
   }else if(mode==='platform'){
    raw.media_url='';
    const link=String(raw.external_url||'').trim();
    if(link){
     const meta=await fetchPreviewForSave(link);
     raw.external_url=meta?.canonical_url||link;
     if(meta?.title&&!String(raw.title||'').trim())raw.title=meta.title;
     if(meta?.thumbnail&&!raw.artwork_url)raw.artwork_url=meta.thumbnail;
    }
   }else if(mode==='direct'){
    raw.external_url='';
    const link=String(raw.media_url||'').trim();
    if(link){
     let parsed;try{parsed=new URL(link)}catch{throw new Error('Enter a valid direct media URL.');}
     if(!['http:','https:'].includes(parsed.protocol))throw new Error('Media links must use HTTP or HTTPS.');
     if(isYouTube(link)){
      const meta=await fetchPreviewForSave(link);raw.external_url=meta?.canonical_url||link;raw.media_url='';
      if(meta?.title&&!String(raw.title||'').trim())raw.title=meta.title;
      if(meta?.thumbnail&&!raw.artwork_url)raw.artwork_url=meta.thumbnail;
     }else raw.media_url=link;
    }else if(removeMedia)raw.media_url='';
   }else throw new Error('Choose how to add this item.');
   if(artworkFile){setStatus(audioFile?'Uploading audio and cover together…':'Uploading cover…');artworkUploadPromise=uploadOptionalFile(artworkFile,'libraryArtworkProgress');}
   const [uploadedMedia,uploadedArtwork]=await Promise.all([mediaUploadPromise,artworkUploadPromise]);
   if(uploadedMedia)raw.media_url=uploadedMedia;
   if(uploadedArtwork)raw.artwork_url=uploadedArtwork;
   if(removeArtwork)raw.artwork_url='';
   delete raw.current_media_url;
   if(!String(raw.title||'').trim())raw.title=audioFile?audioFile.name.replace(/\.[^.]+$/,''):(state.library.find(item=>String(item.id)===id)?.title||'Untitled');
   raw.published=Number(raw.published??1)?1:0;
   raw.sort_order=Number.isFinite(Number(raw.sort_order))?Number(raw.sort_order):0;
   setStatus('Saving to LuKa Library…');
   await api('/api/admin/studio-library'+(id?'/'+encodeURIComponent(id):''),{method:id?'PUT':'POST',body:json(raw)});
   closeModal();toast('Library item saved');state.libraryCategory=category;history.replaceState({},'',location.pathname+'?category='+encodeURIComponent(category));filterText='';filterStatus='all';await loadLibrary();
  }catch(error){setStatus(error.message);throw error;}
  finally{if(form.isConnected){delete form.dataset.saving;if(button){button.disabled=false;button.textContent=oldLabel;}}}
 }
 async function fetchPreviewForSave(link){
  const response=await fetch('/api/media/preview?url='+encodeURIComponent(link),{credentials:'same-origin',cache:'force-cache'});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.ok)throw new Error(data.error||'Could not fetch platform information.');
  return data;
 }
 return {loadLibrary,libraryForm,saveLibrary};
};
})(window);
