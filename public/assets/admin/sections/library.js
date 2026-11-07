/* LuKa Studio — flexible audio & video library. */
(function(root){
'use strict';
root.LuKaStudioSections=root.LuKaStudioSections||Object.create(null);
root.LuKaStudioSections.library=function(ctx){
 const {state,$,api,json,esc,toast,heading,empty,statusBadge,field,textarea,selectField,table,modal,closeModal}=ctx;
 async function loadLibrary(){
  const category=new URLSearchParams(location.search).get('category')||'audio';
  state.libraryCategory=category;
  const r=await api('/api/admin/studio-library?category='+category);
  state.library=r.items||[];
  const tabs=['audio','video','frequency'].map(k=>'<button class="btn '+(k===category?'primary':'')+'" data-action="library-tab" data-category="'+k+'">'+k.toUpperCase()+'</button>').join(' ');
  const rows=state.library.map(x=>'<tr><td><span class="table-title">'+esc(x.title||'Untitled')+'</span></td><td>'+esc(x.category)+'</td><td>'+statusBadge(Number(x.published)?'published':'draft')+'</td><td><div class="row-actions"><button class="btn small" data-action="edit-library" data-id="'+x.id+'">Edit</button><button class="btn small danger" data-action="delete-library" data-id="'+x.id+'">Delete</button></div></td></tr>');
  $('#page').innerHTML=heading(category==='audio'?'Audio player':'Asset library',category==='audio'?'Add audio in the format you have. Artwork is optional; no title or URL is required.':'Organize audio, video and frequency assets. Files live in Supabase Storage.','<button class="btn primary" data-action="new-library">＋ Add library item</button>')+'<div class="toolbar">'+tabs+'</div>'+(rows.length?table(['TITLE','COLLECTION','STATUS','ACTIONS'],rows):empty('Library is empty','Add your first item whenever you are ready.'));
 }
 function libraryForm(x){
  const v=x||{};
  const audio=state.libraryCategory==='audio'||v.category==='audio'||state.libraryCategory==='frequency'||v.category==='frequency';
  const mediaInput=audio
   ? '<div class="field wide"><label> AUDIO FILE (ANY FORMAT)</label><input type="file" name="audio_file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.flac,.aiff,.aif,.alac,.wma,.amr,.3gp,.mka"><small class="hint">Choose any audio file your browser can play. Leave empty to keep the current file.</small></div>'
   : '<div class="field wide"><label>MEDIA FILE</label><input type="file" name="audio_file" accept="audio/*,video/*,image/*"><small class="hint">Optional. Leave empty to keep the current file.</small></div>';
  const artwork='<div class="field wide"><label>ARTWORK / COVER (OPTIONAL)</label><input type="file" name="artwork_file" accept="image/*"><small class="hint">Add a cover image from your device. No image URL needed.</small></div>';
  modal(v.id?'Edit library item':'New library item','<form id="libraryForm" data-id="'+esc(v.id||'')+'"><div class="form-grid">'+selectField('Collection','category',v.category||state.libraryCategory||'audio',[['audio','Audio'],['video','Video'],['frequency','Frequency']])+field('Title (optional)','title',v.title||'')+textarea('Description (optional)','description',v.description||'',true)+field('Media URL (optional)','media_url',v.media_url||'','url')+mediaInput+(audio?artwork:field('Artwork URL (optional)','artwork_url',v.artwork_url||'','url'))+field('Sort order','sort_order',v.sort_order??0,'number')+selectField('Visibility','published',String(v.published??1),[['0','Draft'],['1','Published']])+'</div><div class="form-actions"><button type="button" class="btn" data-action="close-modal">Cancel</button><button class="btn primary" type="submit">Save item</button></div></form>');
 }
 async function uploadOptionalFile(file){
  if(!file)return null;
  const upload=new FormData();upload.append('file',file);
  const response=await fetch('/api/admin/upload',{method:'POST',body:upload,credentials:'same-origin'});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||'File upload failed.');
  return result.url;
 }
 async function saveLibrary(e){
  e.preventDefault();
  const f=e.target?.closest?.('#libraryForm')||e.target;
  if(!f||f.id!=='libraryForm')throw new Error('Could not read the library form. Please reopen it and try again.');
  const id=f.dataset?.id||'';
  const d=Object.fromEntries(new FormData(f));
  delete d.audio_file;delete d.artwork_file;
  const audioFile=f.elements.namedItem('audio_file')?.files?.[0];
  const artworkFile=f.elements.namedItem('artwork_file')?.files?.[0];
  const uploadedMedia=await uploadOptionalFile(audioFile);
  const uploadedArtwork=await uploadOptionalFile(artworkFile);
  if(uploadedMedia)d.media_url=uploadedMedia;
  if(uploadedArtwork)d.artwork_url=uploadedArtwork;
  d.published=Number(d.published??1);
  d.sort_order=Number(d.sort_order||0);
  await api('/api/admin/studio-library'+(id?'/'+id:''),{method:id?'PUT':'POST',body:json(d)});
  closeModal();toast('Library item saved');await loadLibrary();
 }
 return {loadLibrary,libraryForm,saveLibrary};
};
})(window);
