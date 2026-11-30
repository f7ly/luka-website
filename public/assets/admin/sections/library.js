/* LuKa Studio — Player library: the songs and videos that play on the website
 * (audio, video and the "frequency" collection in the homepage player). */
(function(root){
'use strict';
root.LuKaStudioSections=root.LuKaStudioSections||Object.create(null);
root.LuKaStudioSections.library=function(ctx){
 const {state,$,api,json,esc,num,toast,heading,empty,statusBadge,field,textarea,selectField,table,modal,closeModal,t}=ctx;
 const fileName=value=>String(value||'').split('/').pop().split('?')[0]||'';
 const COLLECTIONS={audio:['Songs','Songs in the homepage player.'],video:['Videos','Videos shown in the video library.'],frequency:['Frequencies','Ambient tracks in the homepage player.']};
 const YT=['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be'];
 async function loadLibrary(){
  const requested=new URLSearchParams(location.search).get('category')||state.libraryCategory||'audio';
  const category=['audio','video','frequency'].includes(requested)?requested:'audio';
  state.libraryCategory=category;
  const r=await api('/api/admin/studio-library?category='+encodeURIComponent(category));
  state.library=Array.isArray(r.items)?r.items:[];
  const tabs=Object.keys(COLLECTIONS).map(k=>'<button class="btn tab'+(k===category?' active':'')+'" data-action="library-tab" data-category="'+k+'" aria-pressed="'+(k===category)+'">'+esc(t(COLLECTIONS[k][0]))+'</button>').join('');
  const rows=state.library.map(x=>'<tr><td><div class="catalog-title" style="display:flex;align-items:center;gap:12px">'+(x.artwork_url?'<img src="'+esc(x.artwork_url)+'" alt="" class="art-thumb">':'<div class="art-thumb">♫</div>')+'<div><span class="table-title">'+esc(x.title||t('Untitled'))+'</span><br><small class="muted">'+esc(fileName(x.media_url)||(x.external_url?t('Streaming link'):t('No file')))+'</small></div></div></td><td>'+statusBadge(Number(x.published)?'published':'draft')+'</td><td>'+esc(String(x.sort_order??0))+'</td><td><div class="row-actions"><button class="btn small" data-action="edit-library" data-id="'+esc(x.id)+'">'+esc(t('Edit'))+'</button><button class="btn small danger" data-action="delete-library" data-id="'+esc(x.id)+'">'+esc(t('Delete'))+'</button></div></td></tr>');
  $('#page').innerHTML=heading(t('Player library'),t('Songs and videos that play on your website. Add them by uploading a file or pasting a Spotify, Apple Music or YouTube link.'),'<button class="btn primary" data-action="new-library">'+esc(t('Add to player'))+'</button>')+
   '<div class="toolbar library-toolbar">'+tabs+'<span class="muted" style="margin-inline-start:auto">'+esc(t(COLLECTIONS[category][1]))+' '+esc(t('{n} items',{n:num(state.library.length)}))+'</span></div>'+
   (rows.length?table([t('Title'),t('Status'),t('Order'),''],rows):empty(t('Nothing here yet'),t('Add the first item to this collection.')));
 }
 function libraryForm(x){
  const v=x||{},category=v.category||state.libraryCategory||'audio',audio=category==='audio'||category==='frequency';
  const existingMedia=v.media_url?'<div class="library-current"><span>'+esc(t('Current file:'))+'</span><a href="'+esc(v.media_url)+'" target="_blank" rel="noopener" dir="ltr">'+esc(fileName(v.media_url))+'</a></div>':'';
  const existingCover=v.artwork_url?'<div class="library-cover-preview"><img src="'+esc(v.artwork_url)+'" alt=""><span>'+esc(t('Current cover'))+'</span></div>':'';
  const accept=audio?'audio/*,.mp3,.m4a,.m4b,.m4p,.aac,.wav,.wave,.ogg,.oga,.opus,.flac,.aiff,.aif,.alac,.wma,.amr,.3gp,.mka,.caf,.au,.mid,.midi,.ape,.mpc,.wv,.dsf,.dff':'audio/*,video/*,image/*';
  const coverField='<div class="field wide"><label>'+esc(t('Cover image (optional)'))+'</label><input type="file" name="artwork_file" accept="image/*">'+existingCover+(v.artwork_url?'<label class="library-check"><input type="checkbox" name="remove_artwork" value="1"> '+esc(t('Remove the current cover'))+'</label>':'')+'</div>';
  const mediaField='<div class="field wide"><label>'+esc(audio?t('Audio file'):t('Media file'))+'</label><input type="file" name="audio_file" accept="'+accept+'"><span class="hint">'+esc(audio?t('MP3, M4A, AAC, WAV, OGG or FLAC work in every browser.'):t('Choose a video or image.'))+(v.media_url?' '+esc(t('Leave empty to keep the current file.')):'')+'</span>'+existingMedia+(v.media_url?'<label class="library-check"><input type="checkbox" name="remove_media" value="1"> '+esc(t('Remove the current file'))+'</label>':'')+'</div>';
  const body='<form id="libraryForm" data-id="'+esc(v.id||'')+'" novalidate><div class="form-grid">'+
   selectField(t('Collection'),'category',category,Object.keys(COLLECTIONS).map(k=>[k,t(COLLECTIONS[k][0])]))+
   selectField(t('How do you want to add it?'),'source_mode',v.external_url?'platform':(v.media_url&&!/^\/media\//.test(v.media_url)?'direct':'upload'),[['upload',t('Upload a file')],['platform',t('Spotify or Apple Music link')],['direct',t('YouTube link or direct audio link')]])+
   field(t('Title (optional)'),'title',v.title||'','text',false,'',t('Filled in automatically from links and file names.'))+
   field(t('Order'),'sort_order',v.sort_order??0,'number',false,'',t('Lower numbers play first.'))+
   textarea(t('Description (optional)'),'description',v.description||'',true)+
   '<div class="field wide"><label for="libraryPlatformUrl">'+esc(t('Spotify or Apple Music link'))+'</label><input type="url" name="external_url" id="libraryPlatformUrl" dir="ltr" value="'+esc(v.external_url||'')+'" placeholder="https://open.spotify.com/track/…"><div class="library-preview-actions"><button type="button" class="btn small" id="libraryPreviewLink">'+esc(t('Get title and cover'))+'</button><span id="libraryPreviewStatus" class="muted" aria-live="polite"></span></div><div id="libraryLinkPreview" class="library-link-preview" hidden></div></div>'+
   '<input type="hidden" name="artwork_url" value="'+esc(v.artwork_url||'')+'">'+
   '<div class="field wide" id="libraryDirectUrlField"><label for="libraryDirectUrl">'+esc(t('YouTube link or direct audio link'))+'</label><input type="url" name="media_url" id="libraryDirectUrl" dir="ltr" value="'+esc(v.media_url||'')+'" placeholder="https://youtu.be/…"><div class="library-preview-actions"><button type="button" class="btn small" id="libraryPreviewDirect">'+esc(t('Get title and cover'))+'</button><span id="libraryDirectPreviewStatus" class="muted" aria-live="polite"></span></div><div id="libraryDirectPreview" class="library-link-preview" hidden></div></div>'+
   mediaField+coverField+
   selectField(t('Visibility'),'published',String(v.published??1),[['1',t('Published')],['0',t('Draft')]])+
   '</div><p class="library-upload-status" data-library-status role="status" aria-live="polite"></p><div class="form-actions"><button type="button" class="btn" data-action="close-modal">'+esc(t('Cancel'))+'</button><button class="btn primary" type="submit" data-library-save>'+esc(t('Save'))+'</button></div></form>';
  modal(v.id?t('Edit item'):t('Add to player'),body);
  const form=document.getElementById('libraryForm');
  const lookup=async(link,{button,status,box,placeholder,label})=>{
   if(button){button.disabled=true;button.textContent=t('Looking up…');}
   if(status)status.textContent='';
   try{
    const response=await fetch('/api/media/preview?url='+encodeURIComponent(link),{credentials:'same-origin',cache:'no-store'});
    const data=await response.json();
    if(!response.ok||!data.ok)throw new Error(data.error||t('This link could not be read.'));
    const titleInput=form.querySelector('[name="title"]'),coverInput=form.querySelector('[name="artwork_url"]');
    if(titleInput&&data.title)titleInput.value=data.title;
    if(coverInput&&data.thumbnail)coverInput.value=data.thumbnail;
    if(box){box.innerHTML=(data.thumbnail?'<img src="'+esc(data.thumbnail)+'" alt="">':'<span class="library-preview-placeholder">'+placeholder+'</span>')+'<div><strong>'+esc(data.title||label)+'</strong><small>'+esc(data.provider||'')+'</small></div>';box.hidden=false;}
    if(status)status.textContent=data.thumbnail?t('Found the title and cover.'):t('Found it, but this platform has no cover.');
    return data;
   }catch(error){if(status)status.textContent=error.message;return null;}
   finally{if(button){button.disabled=false;button.textContent=t('Get title and cover');}}
  };
  const urlInput=form.querySelector('#libraryPlatformUrl');
  const platformUi={button:form.querySelector('#libraryPreviewLink'),status:form.querySelector('#libraryPreviewStatus'),box:form.querySelector('#libraryLinkPreview'),placeholder:'♫',label:t('Track found')};
  const preview=()=>{const link=String(urlInput.value||'').trim();if(!link){platformUi.status.textContent=t('Paste a Spotify or Apple Music link first.');return null}return lookup(link,platformUi)};
  platformUi.button.addEventListener('click',preview);urlInput.addEventListener('change',preview);
  if(v.external_url&&v.artwork_url&&v.title){platformUi.box.innerHTML='<img src="'+esc(v.artwork_url)+'" alt=""><div><strong>'+esc(v.title)+'</strong></div>';platformUi.box.hidden=false;}
  const directInput=form.querySelector('#libraryDirectUrl');
  const directUi={button:form.querySelector('#libraryPreviewDirect'),status:form.querySelector('#libraryDirectPreviewStatus'),box:form.querySelector('#libraryDirectPreview'),placeholder:'▶',label:t('Video found')};
  const previewDirect=()=>{
   const link=String(directInput.value||'').trim();
   if(!link){directUi.status.textContent=t('Paste a link first.');return null}
   let parsed;try{parsed=new URL(link)}catch{directUi.status.textContent=t('Enter a full link starting with https://');return null}
   if(!YT.includes(parsed.hostname)){directUi.status.textContent=t('Direct audio link — it will play as it is.');return null}
   return lookup(link,directUi);
  };
  directUi.button.addEventListener('click',previewDirect);directInput.addEventListener('change',previewDirect);
  const sourceSelect=form.querySelector('[name="source_mode"]');
  const sourceFields={platform:urlInput.closest('.field'),direct:directInput.closest('.field'),upload:form.querySelector('[name="audio_file"]').closest('.field')};
  const sync=()=>{const mode=sourceSelect.value||'upload';Object.entries(sourceFields).forEach(([key,node])=>{node.hidden=mode!==key})};
  sourceSelect.addEventListener('change',sync);sync();
 }
 async function uploadOptionalFile(file,onProgress){
  if(!file)return null;
  return new Promise((resolve,reject)=>{const data=new FormData();data.append('file',file,file.name);const xhr=new XMLHttpRequest();xhr.open('POST','/api/admin/upload');xhr.withCredentials=true;xhr.timeout=15*60*1000;xhr.upload.onprogress=ev=>{if(ev.lengthComputable&&onProgress)onProgress(Math.round(ev.loaded/ev.total*100))};xhr.onload=()=>{let d={};try{d=JSON.parse(xhr.responseText)}catch{}if(xhr.status>=200&&xhr.status<300&&d.url)resolve(d.url);else reject(new Error(d.error||t('Upload failed ({status}).',{status:xhr.status})))};xhr.onerror=()=>reject(new Error(t('The connection dropped during the upload.')));xhr.ontimeout=()=>reject(new Error(t('The upload took longer than 15 minutes.')));xhr.send(data)});
 }
 async function saveLibrary(e){
  const form=e.target;
  if(!form||form.id!=='libraryForm')throw new Error(t('Close the form and open it again.'));
  if(form.dataset.saving==='1')return;
  form.dataset.saving='1';
  const saveButton=form.querySelector('[data-library-save]');
  const statusNode=form.querySelector('[data-library-status]');
  const setStage=message=>{if(statusNode)statusNode.textContent=message||''};
  if(saveButton)saveButton.disabled=true;
  try{
   const mode=form.elements.source_mode.value;
   const data=Object.fromEntries(new FormData(form));
   const id=String(form.dataset.id||'').trim();
   const audioFile=mode==='upload'?form.elements.namedItem('audio_file')?.files?.[0]||null:null;
   const artworkFile=form.elements.namedItem('artwork_file')?.files?.[0]||null;
   delete data.audio_file;delete data.artwork_file;delete data.remove_media;delete data.remove_artwork;delete data.source_mode;
   // Only the chosen source is kept, so an item never has two conflicting sources.
   if(mode==='upload'){data.external_url='';if(!audioFile&&!/^\/media\//.test(data.media_url||''))data.media_url=''}
   if(mode==='platform')data.media_url='';
   if(mode==='direct')data.external_url='';
   if(audioFile){setStage(t('Uploading audio ({size} MB)… keep this window open.',{size:(audioFile.size/1048576).toFixed(1)}));data.media_url=await uploadOptionalFile(audioFile,p=>setStage(t('Uploading audio… {p}%',{p})));}
   if(artworkFile){setStage(t('Uploading cover…'));data.artwork_url=await uploadOptionalFile(artworkFile);}
   if(form.elements.namedItem('remove_media')?.checked)data.media_url='';
   if(form.elements.namedItem('remove_artwork')?.checked)data.artwork_url='';
   const directLink=String(data.media_url||'').trim();
   let directIsYouTube=false;
   if(directLink){try{directIsYouTube=YT.includes(new URL(directLink).hostname)}catch{}}
   if(directIsYouTube){
    setStage(t('Getting the video details…'));
    const response=await fetch('/api/media/preview?url='+encodeURIComponent(directLink),{credentials:'same-origin',cache:'no-store'});
    const meta=await response.json().catch(()=>({}));
    if(!response.ok||!meta.ok)throw new Error(meta.error||t('The YouTube details could not be read.'));
    data.external_url=meta.canonical_url||directLink;data.media_url='';
    if(!String(data.title||'').trim()&&meta.title)data.title=meta.title;
    if(!data.artwork_url&&meta.thumbnail)data.artwork_url=meta.thumbnail;
   }
   const platformLink=String(data.external_url||'').trim();
   if(platformLink&&!directIsYouTube){
    try{const response=await fetch('/api/media/preview?url='+encodeURIComponent(platformLink),{credentials:'same-origin',cache:'no-store'});const meta=await response.json();if(response.ok&&meta.ok){data.external_url=meta.canonical_url||platformLink;if(!String(data.title||'').trim()&&meta.title)data.title=meta.title;if(!data.artwork_url&&meta.thumbnail)data.artwork_url=meta.thumbnail;}}catch(error){console.warn('Platform lookup skipped:',error)}
   }
   if(!String(data.title||'').trim())data.title=audioFile?audioFile.name.replace(/\.[^.]+$/,''):(id?(state.library.find(item=>String(item.id)===id)?.title||t('Untitled')):t('Untitled'));
   data.published=Number(data.published??1)?1:0;
   data.sort_order=Number.isFinite(Number(data.sort_order))?Number(data.sort_order):0;
   const category=String(data.category||state.libraryCategory||'audio');
   if(!['audio','video','frequency'].includes(category))throw new Error(t('Choose a collection.'));
   setStage(t('Saving…'));
   const result=await api('/api/admin/studio-library'+(id?'/'+encodeURIComponent(id):''),{method:id?'PUT':'POST',body:json(data)});
   closeModal();toast(t('Saved to the player'));state.libraryCategory=category;history.replaceState({},'',location.pathname+'?category='+encodeURIComponent(category));await loadLibrary();
   return result;
  }finally{
   if(form.isConnected){delete form.dataset.saving;if(saveButton)saveButton.disabled=false;}
  }
 }
 return {loadLibrary,libraryForm,saveLibrary};
};
})(window);
