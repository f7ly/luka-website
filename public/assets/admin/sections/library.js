/* LuKa Studio — Audio & Video library manager. */
(function(root){
'use strict';
root.LuKaStudioSections=root.LuKaStudioSections||Object.create(null);
root.LuKaStudioSections.library=function(ctx){
 const {state,$,api,json,esc,toast,heading,empty,statusBadge,field,textarea,selectField,table,modal,closeModal}=ctx;
 const fileName=value=>String(value||'').split('/').pop().split('?')[0]||'';
 function renderLibrary(){
  const category=state.libraryCategory||'audio',query=String(state.librarySearch||'').trim().toLowerCase(),status=String(state.libraryStatus||'all');
  const filtered=state.library.filter(item=>{
   const matchesText=!query||[item.title,item.description,item.media_url,item.external_url].some(value=>String(value||'').toLowerCase().includes(query));
   const matchesStatus=status==='all'||(Number(item.published)?'published':'draft')===status;
   return matchesText&&matchesStatus;
  });
  const rows=filtered.map(x=>{
   const published=Number(x.published)?'published':'draft';
   const preview=x.media_url?'<button class="btn small" data-action="preview-library" data-id="'+esc(x.id)+'">Preview</button>':'';
   return '<tr data-library-published="'+published+'"><td><span class="table-title">'+esc(x.title||'Untitled')+'</span><small class="muted">'+esc(fileName(x.media_url)||x.external_url||'No media file')+'</small></td><td>'+esc(x.category)+'</td><td>'+(x.artwork_url?'<span class="badge good">Cover</span>':'<span class="muted">No cover</span>')+'</td><td>'+statusBadge(published)+'</td><td>'+esc(String(x.sort_order??0))+'</td><td><div class="row-actions">'+preview+'<button class="btn small" data-action="edit-library" data-id="'+esc(x.id)+'">Edit</button><button class="btn small danger" data-action="delete-library" data-id="'+esc(x.id)+'">Delete</button></div></td></tr>';
  });
  const tabs=['audio','video','frequency'].map(k=>'<button class="btn '+(k===category?'primary':'')+'" data-action="library-tab" data-category="'+k+'">'+k.toUpperCase()+'</button>').join(' ');
  const actions='<button class="btn primary" data-action="new-library">＋ Add item</button>';
  const filters='<div class="toolbar library-toolbar">'+tabs+'<input id="librarySearch" type="search" value="'+esc(state.librarySearch||'')+'" placeholder="Search title, description or file" autocomplete="off"><select id="libraryStatusFilter"><option value="all" '+(status==='all'?'selected':'')+'>All statuses</option><option value="published" '+(status==='published'?'selected':'')+'>Published</option><option value="draft" '+(status==='draft'?'selected':'')+'>Draft</option></select><span class="muted" id="libraryCount">'+filtered.length+' / '+state.library.length+' items</span></div>';
  $('#page').innerHTML=heading('Audio & Video',category==='audio'?'Manage audio, artwork, playback, playlist order and visibility.':'Manage your media files, artwork, order and visibility.',actions)+filters+'<div id="libraryRows">'+(rows.length?table(['TITLE / FILE','COLLECTION','ARTWORK','STATUS','ORDER','ACTIONS'],rows):empty('No matching items','Try another search or add a new library item.'))+'</div>';
  const search=$('#librarySearch'),statusFilter=$('#libraryStatusFilter');
  const applyFilters=()=>{
   const q=String(search?.value||'').trim().toLowerCase(),s=String(statusFilter?.value||'all');
   state.librarySearch=q;state.libraryStatus=s;
   const tableRows=document.querySelectorAll('#libraryRows tr[data-library-published]');
   let visible=0;
   tableRows.forEach(row=>{const show=(!q||row.textContent.toLowerCase().includes(q))&&(s==='all'||row.dataset.libraryPublished===s);row.hidden=!show;if(show)visible++;});
   const count=$('#libraryCount');if(count)count.textContent=visible+' / '+state.library.length+' items';
  };
  search?.addEventListener('input',applyFilters);statusFilter?.addEventListener('change',applyFilters);
 }
 async function loadLibrary(){
  const requested=new URLSearchParams(location.search).get('category')||state.libraryCategory||'audio';
  const category=['audio','video','frequency'].includes(requested)?requested:'audio';
  state.libraryCategory=category;
  const r=await api('/api/admin/studio-library?category='+encodeURIComponent(category));
  state.library=Array.isArray(r.items)?r.items:[];
  renderLibrary();
 }
 function previewLibraryItem(id){
  const item=state.library.find(entry=>String(entry.id)===String(id));
  if(!item)throw new Error('Library item not found.');
  const media=String(item.media_url||'');
  const body=media
   ? '<div class="library-audio-preview"><strong>'+esc(item.title||'Untitled')+'</strong><audio controls preload="metadata" src="'+esc(media)+'" style="width:100%;margin-top:14px"></audio><small class="muted">Playback support depends on the browser and the uploaded codec.</small></div>'
   : '<p>This item uses an external platform link.</p><a class="btn" href="'+esc(item.external_url||'#')+'" target="_blank" rel="noopener">Open source link</a>';
  modal('Preview library item',body);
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
   const sequence=++previewSequence.platform;previewControllers.platform?.abort();previewControllers.platform=new AbortController();
   if(previewButton){previewButton.disabled=true;previewButton.textContent='Fetching…';}
   if(previewStatus)previewStatus.textContent='Looking up track details…';
   try{
    const response=await fetch('/api/media/preview?url='+encodeURIComponent(link),{credentials:'same-origin',cache:'no-store',signal:previewControllers.platform.signal});
    const data=await response.json();
    if(sequence!==previewSequence.platform)return null;
    if(!response.ok||!data.ok)throw new Error(data.error||'Could not read this platform link.');
    const titleInput=form.querySelector('[name="title"]');
    const coverInput=form.querySelector('[name="artwork_url"]');
    if(titleInput&&data.title)titleInput.value=data.title;
    if(coverInput&&data.thumbnail)coverInput.value=data.thumbnail;
    const image=data.thumbnail?'<img src="'+esc(data.thumbnail)+'" alt="Track cover">':'<span class="library-preview-placeholder">♫</span>';
    if(previewBox){previewBox.innerHTML=image+'<div><strong>'+esc(data.title||'Track found')+'</strong><small>'+esc(data.provider||'Platform')+'</small></div>';previewBox.hidden=false;}
    if(previewStatus)previewStatus.textContent=data.thumbnail?'Track details and cover found.':'Track found; this platform did not provide a cover.';
    return data;
   }catch(error){if(error.name!=='AbortError'&&sequence===previewSequence.platform&&previewStatus)previewStatus.textContent=error.message;return null;}
   finally{if(sequence===previewSequence.platform&&previewButton){previewButton.disabled=false;previewButton.textContent='Fetch title & cover';}}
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
   const sequence=++previewSequence.direct;previewControllers.direct?.abort();previewControllers.direct=new AbortController();
   if(directButton){directButton.disabled=true;directButton.textContent='Fetching…';}
   if(directStatus)directStatus.textContent='Fetching YouTube title and thumbnail…';
   try{
    const response=await fetch('/api/media/preview?url='+encodeURIComponent(link),{credentials:'same-origin',cache:'no-store',signal:previewControllers.direct.signal});
    const data=await response.json();
    if(sequence!==previewSequence.direct)return null;
    if(!response.ok||!data.ok)throw new Error(data.error||'Could not read this YouTube link.');
    const titleInput=form.querySelector('[name="title"]');
    const coverInput=form.querySelector('[name="artwork_url"]');
    if(titleInput&&data.title)titleInput.value=data.title;
    if(coverInput&&data.thumbnail)coverInput.value=data.thumbnail;
    if(directBox){directBox.innerHTML=(data.thumbnail?'<img src="'+esc(data.thumbnail)+'" alt="YouTube cover">':'<span class="library-preview-placeholder">▶</span>')+'<div><strong>'+esc(data.title||'YouTube video found')+'</strong><small>YouTube</small></div>';directBox.hidden=false;}
    if(directStatus)directStatus.textContent='YouTube title and cover fetched automatically.';
    return data;
   }catch(error){if(error.name!=='AbortError'&&sequence===previewSequence.direct&&directStatus)directStatus.textContent=error.message;return null;}
   finally{if(sequence===previewSequence.direct&&directButton){directButton.disabled=false;directButton.textContent='Fetch title & cover';}}
  };
  directButton?.addEventListener('click',previewDirect);
  directInput?.addEventListener('change',previewDirect);
  directInput?.addEventListener('blur',()=>{if(String(directInput.value||'').includes('youtu'))previewDirect();});
  const categorySelect=form?.querySelector('[name="category"]');
  const uploadInput=form?.querySelector('[name="audio_file"]');
  const uploadLabel=form?.querySelector('[name="audio_file"]')?.closest('.field')?.querySelector('label');
  const uploadHint=form?.querySelector('[name="audio_file"]')?.closest('.field')?.querySelector('.hint');
  const syncCategory=()=>{
   const isAudio=['audio','frequency'].includes(categorySelect?.value||category);
   if(uploadLabel)uploadLabel.textContent=(isAudio?'AUDIO':'VIDEO / MEDIA')+' FILE (OPTIONAL)';
   if(uploadInput)uploadInput.accept=isAudio?'audio/*,.mp3,.m4a,.m4b,.m4p,.aac,.wav,.wave,.ogg,.oga,.opus,.flac,.aiff,.aif,.alac,.wma,.amr,.3gp,.mka,.caf,.au,.mid,.midi,.ape,.mpc,.wv,.dsf,.dff':'audio/*,video/*,image/*';
   if(uploadHint)uploadHint.textContent=isAudio?'Choose an audio file. Playback depends on browser codec support. MP3, M4A, AAC, WAV, OGG and FLAC are included.':'Choose a video or media file supported by the browser.';
  };
  categorySelect?.addEventListener('change',syncCategory);syncCategory();
  const sourceSelect=form?.querySelector('[name="source_mode"]');
  const sourceFields={
   platform:form?.querySelector('#libraryPlatformUrl')?.closest('.field'),
   direct:form?.querySelector('[name="media_url"]')?.closest('.field'),
   upload:form?.querySelector('[name="audio_file"]')?.closest('.field')
  };
  const syncSourceFields=()=>{const mode=sourceSelect?.value||'upload';Object.entries(sourceFields).forEach(([key,node])=>{if(node)node.hidden=mode!==key;});};
  const previewControllers={platform:null,direct:null};
  let previewSequence={platform:0,direct:0};
  sourceSelect?.addEventListener('change',syncSourceFields);syncSourceFields();
  if(urlInput)urlInput.addEventListener('change',preview);

 }
 async function uploadResumable(file,signed,onProgress){
  if(!signed.tusEndpoint||!signed.uploadToken)throw new Error('خدمة الرفع المتواصل غير مهيأة لهذا الملف.');
  const chunkSize=6*1024*1024,contentType=signed.contentType||file.type||'application/octet-stream';
  const encode=value=>btoa(String(value));
  const metadata=[
   'bucketName '+encode('luka-media'),
   'objectName '+encode(signed.key),
   'contentType '+encode(contentType),
   'cacheControl '+encode('3600')
  ].join(',');
  const request=(method,url,headers,body,progressBase=0)=>new Promise((resolve,reject)=>{
   const xhr=new XMLHttpRequest();xhr.open(method,url);xhr.timeout=15*60*1000;
   Object.entries(headers).forEach(([key,value])=>xhr.setRequestHeader(key,value));
   if(method==='PATCH'&&typeof onProgress==='function')xhr.upload.onprogress=event=>{
    if(event.lengthComputable)onProgress(Math.min(100,Math.round(((progressBase+event.loaded)/file.size)*100)));
   };
   xhr.onload=()=>{
    if(xhr.status<200||xhr.status>=300){let detail='';try{const parsed=JSON.parse(xhr.responseText||'{}');detail=parsed.message||parsed.error||parsed.statusCode||'';}catch{}reject(new Error(detail||('Supabase resumable upload failed ('+xhr.status+').')));return;}
    resolve({status:xhr.status,location:xhr.getResponseHeader('Location'),offset:xhr.getResponseHeader('Upload-Offset')});
   };
   xhr.onerror=()=>reject(new Error('انقطع الاتصال أثناء الرفع المتواصل.'));
   xhr.ontimeout=()=>reject(new Error('انتهت مهلة الاتصال أثناء الرفع.'));
   xhr.send(body||null);
  });
  const created=await request('POST',signed.tusEndpoint,{
   'Tus-Resumable':'1.0.0','Upload-Length':String(file.size),'Upload-Metadata':metadata,
   'x-signature':signed.uploadToken,'x-upsert':'false'
  },null);
  if(!created.location)throw new Error('Supabase لم يُرجع رابط جلسة الرفع المتواصل.');
  const uploadUrl=new URL(created.location,signed.tusEndpoint).toString();
  let offset=Number(created.offset||0);
  while(offset<file.size){
   const end=Math.min(offset+chunkSize,file.size);
   let completed=false,lastError=null;
   for(let attempt=0;attempt<4&&!completed;attempt++){
    try{
     const result=await request('PATCH',uploadUrl,{
      'Tus-Resumable':'1.0.0','Upload-Offset':String(offset),
      'Content-Type':'application/offset+octet-stream','x-signature':signed.uploadToken
     },file.slice(offset,end),offset);
     offset=Number(result.offset||end);completed=true;
    }catch(error){
     lastError=error;
     try{
      const head=await request('HEAD',uploadUrl,{'Tus-Resumable':'1.0.0','x-signature':signed.uploadToken},null);
      const resumed=Number(head.offset);
      if(Number.isFinite(resumed)&&resumed>=0)offset=resumed;
      if(offset>=end){completed=true;break;}
     }catch{}
     if(attempt<3)await new Promise(resolve=>setTimeout(resolve,800*Math.pow(2,attempt)));
    }
   }
   if(!completed)throw lastError||new Error('تعذر استكمال رفع الملف.');
   if(typeof onProgress==='function')onProgress(Math.min(100,Math.round(offset/file.size*100)));
  }
  return true;
 }
 async function uploadOptionalFile(file,onProgress){
  if(!file)return null;
  if(file.size>100*1024*1024)throw new Error('الحد الأقصى لحجم الملف 100MB.');
  const signResponse=await fetch('/api/admin/upload/sign',{
   method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},
   body:JSON.stringify({name:file.name,type:file.type||'',size:file.size})
  });
  const signed=await signResponse.json().catch(()=>({}));
  if(!signResponse.ok||!signed.ok||!signed.uploadUrl||!signed.url)throw new Error(signed.error||signed.detail||'تعذر تجهيز رابط رفع الملف.');
  if(file.size>6*1024*1024){await uploadResumable(file,signed,onProgress);return signed.url;}
  await new Promise((resolve,reject)=>{
   const xhr=new XMLHttpRequest();xhr.open('PUT',signed.uploadUrl);xhr.timeout=15*60*1000;
   xhr.upload.onprogress=event=>{if(event.lengthComputable&&typeof onProgress==='function')onProgress(Math.round(event.loaded/event.total*100));};
   xhr.onload=()=>{
    if(xhr.status<200||xhr.status>=300){
     let detail='';try{const parsed=JSON.parse(xhr.responseText||'{}');detail=parsed.message||parsed.error||parsed.statusCode||'';}catch{}
     reject(new Error(detail||('فشل حفظ الملف في التخزين ('+xhr.status+').')));return;
    }
    resolve();
   };
   xhr.onerror=()=>reject(new Error('تعذر الاتصال بتخزين Supabase. تحقق من الاتصال وإعدادات CORS.'));
   xhr.ontimeout=()=>reject(new Error('انتهت مهلة رفع الملف بعد 15 دقيقة. تحقق من الاتصال وحجم الملف ثم أعد المحاولة.'));
   xhr.onabort=()=>reject(new Error('تم إيقاف رفع الملف.'));
   const uploadBody=new FormData();uploadBody.append('cacheControl','3600');const uploadBlob=new Blob([file],{type:signed.contentType||file.type||'application/octet-stream'});uploadBody.append('',uploadBlob,file.name);
   xhr.send(uploadBody);
  });
  return signed.url;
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
   const sourceMode=String(data.source_mode||'upload');
   delete data.source_mode;
   const artworkFile=form.elements.namedItem('artwork_file')?.files?.[0]||null;
   delete data.audio_file;delete data.artwork_file;delete data.remove_media;delete data.remove_artwork;
   if(audioFile&&sourceMode==='upload'){setSaveLabel('Uploading media…');setStage('Uploading '+audioFile.name+' ('+(audioFile.size/1048576).toFixed(1)+' MB)… 0%');data.media_url=await uploadOptionalFile(audioFile,percent=>setStage('Uploading '+audioFile.name+'… '+percent+'%'));}
   if(artworkFile){setSaveLabel('Uploading cover…');setStage('Uploading cover artwork…');data.artwork_url=await uploadOptionalFile(artworkFile,percent=>setStage('Uploading cover artwork… '+percent+'%'));}
   if(form.elements.namedItem('remove_media')?.checked)data.media_url='';
   if(form.elements.namedItem('remove_artwork')?.checked)data.artwork_url='';
   if(sourceMode==='upload'){
    if(!data.media_url)throw new Error('اختر ملفًا للرفع أو استخدم رابط الملف الحالي.');
    data.external_url='';
   }else if(sourceMode==='platform'){
    if(!String(data.external_url||'').trim())throw new Error('أضف رابط Spotify أو Apple Music أولاً.');
    const platformUrl=new URL(data.external_url);if(platformUrl.protocol!=='https:')throw new Error('يجب أن يكون رابط المنصة HTTPS.');
    data.media_url='';
   }else if(sourceMode==='direct'){
    if(!String(data.media_url||'').trim())throw new Error('أضف رابط الملف المباشر أو رابط YouTube أولاً.');
    let parsed;try{parsed=new URL(data.media_url)}catch{throw new Error('رابط الملف غير صالح.');}
    if(parsed.protocol!=='https:')throw new Error('يجب أن يكون رابط الملف HTTPS.');
    data.external_url='';
   }else throw new Error('اختر طريقة إضافة صحيحة.');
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
   const platformLink=sourceMode==='platform'?String(data.external_url||'').trim():'';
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
   const payload={category,title:data.title,description:data.description,media_url:data.media_url,external_url:data.external_url,artwork_url:data.artwork_url,published:data.published,sort_order:data.sort_order};
   const result=await api('/api/admin/studio-library'+(id?'/'+encodeURIComponent(id):''),{method:id?'PUT':'POST',body:json(payload)});
   closeModal();toast('Library item saved');state.libraryCategory=category;history.replaceState({},'',location.pathname+'?category='+encodeURIComponent(category));await loadLibrary();
   return result;
  }catch(error){throw error}
  finally{
   if(form.isConnected){delete form.dataset.saving;if(saveButton){saveButton.disabled=false;saveButton.textContent='Save item';}}
  }
 }
 return {loadLibrary,renderLibrary,libraryForm,saveLibrary,previewLibraryItem};
};
})(window);
