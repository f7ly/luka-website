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
  const accept=audio?'audio/*': 'audio/*,video/*,image/*';
  const coverField='<div class="field wide"><label>ARTWORK / COVER (OPTIONAL)</label><input type="file" name="artwork_file" accept="image/*"><small class="hint">Choose a cover image from your device. No image URL is needed.</small>'+existingCover+(v.artwork_url?'<label class="library-check"><input type="checkbox" name="remove_artwork" value="1"> Remove current cover</label>':'')+'</div>';
  const mediaField='<div class="field wide"><label>'+fileLabel.toUpperCase()+' (OPTIONAL)</label><input type="file" name="audio_file" accept="'+accept+'"><small class="hint">'+(audio?'Choose an audio file. The browser will play formats supported by the device, such as MP3, M4A, AAC, WAV, OGG and FLAC where supported.':'Choose a media file supported by the browser.')+' Leave empty to keep the current file.</small>'+existingMedia+(v.media_url?'<label class="library-check"><input type="checkbox" name="remove_media" value="1"> Remove current file</label>':'')+'</div>';
  const body='<form id="libraryForm" data-id="'+esc(v.id||'')+'" novalidate><div class="form-grid">'+selectField('Collection','category',category,[['audio','Audio'],['video','Video'],['frequency','Frequency']])+field('Title (optional)','title',v.title||'')+textarea('Description (optional)','description',v.description||'',true)+field('Media URL (optional)','media_url',v.media_url||'','url')+mediaField+coverField+field('Sort order','sort_order',v.sort_order??0,'number')+selectField('Visibility','published',String(v.published??1),[['1','Published'],['0','Draft']])+'</div><p class="library-form-note">All fields are optional. Add a file, paste a media URL, or save the item as a draft and finish it later.</p><div class="form-actions"><button type="button" class="btn" data-action="close-modal">Cancel</button><button class="btn primary" type="submit" data-library-save>Save item</button></div></form>';
  modal(v.id?'Edit library item':'New library item',body);
 }
 async function uploadOptionalFile(file){
  if(!file)return null;
  const upload=new FormData();upload.append('file',file,file.name);
  const response=await fetch('/api/admin/upload',{method:'POST',body:upload,credentials:'same-origin',cache:'no-store'});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||result.detail||('Upload failed ('+response.status+').'));
  if(!result.url)throw new Error('Upload completed but the server did not return a file URL.');
  return result.url;
 }
 async function saveLibrary(e){
  e.preventDefault();
  const form=e?.currentTarget?.id==='libraryForm'?e.currentTarget:(e?.target?.id==='libraryForm'?e.target:e?.target?.closest?.('form#libraryForm'));
  if(!form||form.id!=='libraryForm'||!form.elements)throw new Error('Could not find the library form. Close it and open it again.');
  if(form.dataset.saving==='1')return;
  form.dataset.saving='1';
  const saveButton=form.querySelector('[data-library-save]');
  if(saveButton){saveButton.disabled=true;saveButton.textContent='Saving…';}
  try{
   const data=Object.fromEntries(new FormData(form));
   const id=String(form.dataset?.id||'').trim();
   const audioFile=form.elements.namedItem('audio_file')?.files?.[0]||null;
   const artworkFile=form.elements.namedItem('artwork_file')?.files?.[0]||null;
   delete data.audio_file;delete data.artwork_file;delete data.remove_media;delete data.remove_artwork;
   if(audioFile)data.media_url=await uploadOptionalFile(audioFile);
   if(artworkFile)data.artwork_url=await uploadOptionalFile(artworkFile);
   if(form.elements.namedItem('remove_media')?.checked)data.media_url='';
   if(form.elements.namedItem('remove_artwork')?.checked)data.artwork_url='';
   if(!String(data.title||'').trim())data.title=audioFile?audioFile.name.replace(/\.[^.]+$/,''):(id?(state.library.find(item=>String(item.id)===id)?.title||'Untitled'):'Untitled');
   data.published=Number(data.published??1)?1:0;
   data.sort_order=Number.isFinite(Number(data.sort_order))?Number(data.sort_order):0;
   const category=String(data.category||state.libraryCategory||'audio');
   if(!['audio','video','frequency'].includes(category))throw new Error('Choose a valid collection.');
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
