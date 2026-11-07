/* LuKa Studio — Audio & Video library manager. */
(function(root){
'use strict';
root.LuKaStudioSections=root.LuKaStudioSections||Object.create(null);
root.LuKaStudioSections.library=function(ctx){
 const {state,$,api,json,esc,toast,heading,empty,statusBadge,field,textarea,selectField,table,modal,closeModal}=ctx;
 const fileName=value=>String(value||'').split('/').pop().split('?')[0]||'';
 const mediaType=category=>category==='audio'||category==='frequency'?'audio':'media';
 async function loadLibrary(){
  const requested=new URLSearchParams(location.search).get('category')||state.libraryCategory||'audio';
  const category=['audio','video','frequency'].includes(requested)?requested:'audio';
  state.libraryCategory=category;
  const r=await api('/api/admin/studio-library?category='+encodeURIComponent(category));
  state.library=Array.isArray(r.items)?r.items:[];
  const tabs=['audio','video','frequency'].map(k=>'<button class="btn '+(k===category?'primary':'')+'" data-action="library-tab" data-category="'+k+'">'+k.toUpperCase()+'</button>').join(' ');
  const rows=state.library.map(x=>'<tr><td><span class="table-title">'+esc(x.title||'Untitled')+'</span><small class="muted">'+esc(fileName(x.media_url)||'No media file')+'</small></td><td>'+esc(x.category)+'</td><td>'+(x.artwork_url?'<span class="badge good">Cover</span>':'<span class="muted">No cover</span>')+'</td><td>'+statusBadge(Number(x.published)?'published':'draft')+'</td><td>'+esc(String(x.sort_order??0))+'</td><td><div class="row-actions"><button class="btn small" data-action="edit-library" data-id="'+esc(x.id)+'">Edit</button><button class="btn small danger" data-action="delete-library" data-id="'+esc(x.id)+'">Delete</button></div></td></tr>');
  const actions='<button class="btn primary" data-action="new-library">＋ Add item</button>';
  $('#page').innerHTML=heading('Audio & Video',category==='audio'?'Manage your audio files, cover artwork, playlist order and visibility.':'Manage your media files, artwork, order and visibility.',actions)+'<div class="toolbar library-toolbar">'+tabs+'<span class="muted">'+state.library.length+' items</span></div>'+(rows.length?table(['TITLE / FILE','COLLECTION','ARTWORK','STATUS','ORDER','ACTIONS'],rows):empty('Library is empty','Nothing has been added to this collection yet.'));
 }
 function libraryForm(x){
  const v=x||{},category=v.category||state.libraryCategory||'audio',audio=category==='audio'||category==='frequency';
  const existingMedia=v.media_url?'<div class="library-current"><span>Current file</span><a href="'+esc(v.media_url)+'" target="_blank" rel="noopener">'+esc(fileName(v.media_url))+'</a></div>':'';
  const existingCover=v.artwork_url?'<div class="library-cover-preview"><img src="'+esc(v.artwork_url)+'" alt="Current artwork"><span>Current cover</span></div>':'';
  const fileLabel=audio?'Audio file':'Media file';
  const accept=audio?'audio/*,.mp3,.m4a,.m4b,.m4p,.aac,.wav,.wave,.ogg,.oga,.opus,.flac,.aiff,.aif,.alac,.wma,.amr,.3gp,.mka,.caf,.au,.mid,.midi,.ape,.mpc,.wv,.dsf,.dff': 'audio/*,video/*,image/*';
  const coverField='<div class="field wide"><label>ARTWORK / COVER (OPTIONAL)</label><input type="file" name="artwork_file" accept="image/*"><small class="hint">Choose a cover image from your device. No image URL is needed.</small>'+existingCover+(v.artwork_url?'<label class="library-check"><input type="checkbox" name="remove_artwork" value="1"> Remove current cover</label>':'')+'</div>';
  const mediaField='<div class="field wide"><label>'+fileLabel.toUpperCase()+' (OPTIONAL)</label><input type="file" name="audio_file" accept="'+accept+'"><small class="hint">'+(audio?'Choose an audio file. Upload accepts common audio formats; playback depends on the visitor’s browser codec support. MP3, M4A, AAC, WAV, OGG and FLAC are included.':'Choose a media file supported by the browser.')+' Leave empty to keep the current file.</small>'+existingMedia+(v.media_url?'<label class="library-check"><input type="checkbox" name="remove_media" value="1"> Remove current file</label>':'')+'</div>';
  const body='<form id="libraryForm" data-id="'+esc(v.id||'')+'" novalidate><div class="form-grid">'+selectField('Collection','category',category,[['audio','Audio'],['video','Video'],['frequency','Frequency']])+selectField('Add using','source_mode',v.external_url?'platform':(v.media_url?'direct':'upload'),[['upload','Upload from device'],['platform','Spotify / Apple Music link'],['direct','Direct audio URL']])+field('Title (optional)','title',v.title||'')+textarea('Description (optional)','description',v.description||'',true)+'<div class="field wide"><label>PLATFORM LINK (OPTIONAL)</label><input type="url" name="external_url" id="libraryPlatformUrl" value="'+esc(v.external_url||'')+'" placeholder="Paste Spotify or Apple Music track link"><div class="library-preview-actions"><button type="button" class="btn small" id="libraryPreviewLink">Fetch title & cover</button><span id="libraryPreviewStatus" class="muted" aria-live="polite">Artwork and title can be fetched automatically.</span></div><div id="libraryLinkPreview" class="library-link-preview" hidden></div></div>'+'<input type="hidden" name="artwork_url" value="'+esc(v.artwork_url||'')+'"><div class="field wide" id="libraryDirectUrlField"><label>DIRECT AUDIO URL OR YOUTUBE LINK (OPTIONAL)</label><input type="url" name="media_url" id="libraryDirectUrl" value="'+esc(v.media_url||'')+'" placeholder="Direct MP3 / M4A URL or YouTube video link"><div class="library-preview-actions"><button type="button" class="btn small" id="libraryPreviewDirect">Fetch title & cover</button><span id="libraryDirectPreviewStatus" class="muted" aria-live="polite">Paste a YouTube link to fetch its title and cover automatically.</span></div><div id="libraryDirectPreview" class="library-link-preview" hidden></div></div>'+mediaField+coverField+field('Sort order','sort_order',v.sort_order??0,'number')+selectField('Visibility','published',String(v.published??1),[['1','Published'],['0','Draft']])+'</div><p class="library-form-note">Choose one source: upload audio, paste a streaming-platform link, or use a direct audio URL / YouTube video link. YouTube title and cover are fetched automatically. No manual cover URL is required.</p><p class="library-upload-status" data-library-status role="status" aria-live="polite"></p><div class="form-actions"><button type="button" class="btn" data-action="close-modal">Cancel</button><button class="btn primary" type="submit" data-library-save>Save item</button></div></form>';
  modal(v.id?'Edit library item':'New library item',body);
  const form=document.getElementById('libraryForm');
  const urlInput=form?.querySelector('#libraryPlatformUrl');
  const previewButton=form?.querySelector('#libraryPreviewLink');
  const previewBox=form?.querySelector('#libraryLinkPreview');
  const previewStatus=form?.querySelector('#libraryPreviewStatus');
  const preview=async()=>{
   const link=String(urlInput?.value||'').trim();
   if(!link){if(previewStatus)previewStatus.textContent='Paste a Spotify or Apple Music link first.';return null;}
   if(previewButton){previewButton.disabled=true;previewButton.textContent='Fetching…';}
   if(previewStatus)previewStatus.textContent='Looking up track details…';
   try{
    const response=await fetch('/api/media/preview?url='+encodeURIComponent(link),{credentials:'same-origin',cache:'no-store'});
    const data=await response.json();
    if(!response.ok||!data.ok)throw new Error(data.error||'Could not read this platform link.');
    const titleInput=form.querySelector('[name="title"]');
    const coverInput=form.querySelector('[name="artwork_url"]');
    if(titleInput&&data.title)titleInput.value=data.title;
    if(coverInput&&data.thumbnail)coverInput.value=data.thumbnail;
    const image=data.thumbnail?'<img src="'+esc(data.thumbnail)+'" alt="Track cover">':'<span class="library-preview-placeholder">♫</span>';
    if(previewBox){previewBox.innerHTML=image+'<div><strong>'+esc(data.title||'Track found')+'</strong><small>'+esc(data.provider||'Platform')+'</small></div>';previewBox.hidden=false;}
    if(previewStatus)previewStatus.textContent=data.thumbnail?'Track details and cover found.':'Track found; this platform did not provide a cover.';
    return data;
   }catch(error){if(previewStatus)previewStatus.textContent=error.message;return null;}
   finally{if(previewButton){previewButton.disabled=false;previewButton.textContent='Fetch title & cover';}}
  };
  previewButton?.addEventListener('click',preview);
  if(urlInput&&v.external_url&&v.artwork_url&&v.title&&previewBox){previewBox.innerHTML='<img src="'+esc(v.artwork_url)+'" alt="Track cover"><div><strong>'+esc(v.title)+'</strong><small>Saved platform artwork</small></div>';previewBox.hidden=false;}
  const directInput=form?.querySelector('#libraryDirectUrl');
  const directButton=form?.querySelector('#libraryPreviewDirect');
  const directStatus=form?.querySelector('#libraryDirectPreviewStatus');
  const directBox=form?.querySelector('#libraryDirectPreview');
  const previewDirect=async()=>{
   const link=String(directInput?.value||'').trim();
   if(!link){if(directStatus)directStatus.textContent='Paste a YouTube or direct audio URL first.';return null;}
   let parsed;try{parsed=new URL(link);}catch{if(directStatus)directStatus.textContent='Enter a valid HTTPS URL.';return null;}
   if(!['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be'].includes(parsed.hostname)) {
    if(directStatus)directStatus.textContent='Direct audio URL detected. YouTube metadata is fetched automatically for YouTube links.';
    return null;
   }
   if(directButton){directButton.disabled=true;directButton.textContent='Fetching…';}
   if(directStatus)directStatus.textContent='Fetching YouTube title and thumbnail…';
   try{
    const response=await fetch('/api/media/preview?url='+encodeURIComponent(link),{credentials:'same-origin',cache:'no-store'});
    const data=await response.json();
    if(!response.ok||!data.ok)throw new Error(data.error||'Could not read this YouTube link.');
    const titleInput=form.querySelector('[name="title"]');
    const coverInput=form.querySelector('[name="artwork_url"]');
    if(titleInput&&data.title)titleInput.value=data.title;
    if(coverInput&&data.thumbnail)coverInput.value=data.thumbnail;
    if(directBox){directBox.innerHTML=(data.thumbnail?'<img src="'+esc(data.thumbnail)+'" alt="YouTube cover">':'<span class="library-preview-placeholder">▶</span>')+'<div><strong>'+esc(data.title||'YouTube video found')+'</strong><small>YouTube</small></div>';directBox.hidden=false;}
    if(directStatus)directStatus.textContent='YouTube title and cover fetched automatically.';
    return data;
   }catch(error){if(directStatus)directStatus.textContent=error.message;return null;}
   finally{if(directButton){directButton.disabled=false;directButton.textContent='Fetch title & cover';}}
  };
  directButton?.addEventListener('click',previewDirect);
  directInput?.addEventListener('change',previewDirect);
  directInput?.addEventListener('blur',()=>{if(String(directInput.value||'').includes('youtu'))previewDirect();});
  const sourceSelect=form?.querySelector('[name="source_mode"]');
  const sourceFields={
   platform:form?.querySelector('#libraryPlatformUrl')?.closest('.field'),
   direct:form?.querySelector('[name="media_url"]')?.closest('.field'),
   upload:form?.querySelector('[name="audio_file"]')?.closest('.field')
  };
  const syncSourceFields=()=>{const mode=sourceSelect?.value||'upload';Object.entries(sourceFields).forEach(([key,node])=>{if(node)node.hidden=mode!==key;});};
  sourceSelect?.addEventListener('change',syncSourceFields);syncSourceFields();
  if(urlInput)urlInput.addEventListener('change',preview);

 }
 async function uploadOptionalFile(file){
  if(!file)return null;
  const upload=new FormData();upload.append('file',file,file.name);
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),15*60*1000);
  try{
   const response=await fetch('/api/admin/upload',{method:'POST',body:upload,credentials:'same-origin',cache:'no-store',signal:controller.signal});
   const result=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(result.error||result.detail||('Upload failed ('+response.status+').'));
   if(!result.url)throw new Error('Upload completed but the server did not return a file URL.');
   return result.url;
  }catch(error){
   if(error?.name==='AbortError')throw new Error('انتهت مهلة رفع الملف بعد 15 دقيقة. تحقق من الاتصال وحجم الملف ثم أعد المحاولة.');
   throw error;
  }finally{clearTimeout(timeout);}
 }
 async function saveLibrary(e){
  e.preventDefault();
  const form=e?.currentTarget?.id==='libraryForm'?e.currentTarget:(e?.target?.id==='libraryForm'?e.target:e?.target?.closest?.('form#libraryForm'));
  if(!form||form.id!=='libraryForm'||!form.elements)throw new Error('Could not find the library form. Close it and open it again.');
  if(form.dataset.saving==='1')return;
  form.dataset.saving='1';
  const saveButton=form.querySelector('[data-library-save]');
  const statusNode=form.querySelector('[data-library-status]');
  const setStage=message=>{if(statusNode)statusNode.textContent=message||'';};
  const setSaveLabel=message=>{if(saveButton)saveButton.textContent=message;};
  if(saveButton){saveButton.disabled=true;setSaveLabel('Preparing…');}
  setStage('Preparing your item…');
  try{
   const data=Object.fromEntries(new FormData(form));
   const id=String(form.dataset?.id||'').trim();
   const audioFile=form.elements.namedItem('audio_file')?.files?.[0]||null;
   const artworkFile=form.elements.namedItem('artwork_file')?.files?.[0]||null;
   delete data.audio_file;delete data.artwork_file;delete data.remove_media;delete data.remove_artwork;
   if(audioFile){setSaveLabel('Uploading audio…');setStage('Uploading audio file ('+(audioFile.size/1048576).toFixed(1)+' MB)… Keep this window open.');data.media_url=await uploadOptionalFile(audioFile);}
   if(artworkFile){setSaveLabel('Uploading cover…');setStage('Uploading cover artwork…');data.artwork_url=await uploadOptionalFile(artworkFile);}
   if(form.elements.namedItem('remove_media')?.checked)data.media_url='';
   if(form.elements.namedItem('remove_artwork')?.checked)data.artwork_url='';
   const directLink=String(data.media_url||'').trim();
   let directIsYouTube=false;
   if(directLink){
    try{
     const parsedDirect=new URL(directLink);
     directIsYouTube=['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be'].includes(parsedDirect.hostname);
    }catch{}
   }
   if(directIsYouTube){
    const response=await fetch('/api/media/preview?url='+encodeURIComponent(directLink),{credentials:'same-origin',cache:'no-store'});
    const meta=await response.json().catch(()=>({}));
    if(!response.ok||!meta.ok)throw new Error(meta.error||'Could not fetch YouTube video details.');
    data.external_url=meta.canonical_url||directLink;
    data.media_url='';
    if(!String(data.title||'').trim()&&meta.title)data.title=meta.title;
    if(!data.artwork_url&&meta.thumbnail)data.artwork_url=meta.thumbnail;
   }
   const platformLink=String(data.external_url||'').trim();
   if(platformLink){
    try{
     const response=await fetch('/api/media/preview?url='+encodeURIComponent(platformLink),{credentials:'same-origin',cache:'no-store'});
     const meta=await response.json();
     if(response.ok&&meta.ok){data.external_url=meta.canonical_url||platformLink;if(!String(data.title||'').trim()&&meta.title)data.title=meta.title;if(!data.artwork_url&&meta.thumbnail)data.artwork_url=meta.thumbnail;}
    }catch(error){console.warn('Platform metadata lookup skipped:',error);}
   }
   if(!String(data.title||'').trim())data.title=audioFile?audioFile.name.replace(/\.[^.]+$/,''):(id?(state.library.find(item=>String(item.id)===id)?.title||'Untitled'):'Untitled');
   data.published=Number(data.published??1)?1:0;
   data.sort_order=Number.isFinite(Number(data.sort_order))?Number(data.sort_order):0;
   const category=String(data.category||state.libraryCategory||'audio');
   if(!['audio','video','frequency'].includes(category))throw new Error('Choose a valid collection.');
   setSaveLabel('Saving details…');setStage('Saving item details to the library…');
   const result=await api('/api/admin/studio-library'+(id?'/'+encodeURIComponent(id):''),{method:id?'PUT':'POST',body:json(data)});
   closeModal();toast('Library item saved');state.libraryCategory=category;history.replaceState({},'',location.pathname+'?category='+encodeURIComponent(category));await loadLibrary();
   return result;
  }catch(error){throw error}
  finally{
   if(form.isConnected){delete form.dataset.saving;if(saveButton){saveButton.disabled=false;saveButton.textContent='Save item';}}
  }
 }
 return {loadLibrary,libraryForm,saveLibrary};
};
})(window);
