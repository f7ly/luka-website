/* LuKa Studio — Catalog: the releases and visuals shown on the website.
 * Credits, codes and lyrics live in "Release info"; files live in "Files". */
(function(root){'use strict';root.LuKaStudioSections=root.LuKaStudioSections||Object.create(null);root.LuKaStudioSections.catalog=function(ctx){
const {state,$,api,json,esc,num,date,toast,heading,empty,statusBadge,field,textarea,selectField,fileField,table,modal,closeModal,t,uploadFile}=ctx;

async function loadCatalog(){
  const r=await api('/api/admin/content');state.content=r.content||[];
  const rows=state.content.map(x=>'<tr data-search="'+esc((x.title+' '+(x.description||'')).toLowerCase())+'"><td><div class="catalog-title">'+(x.artwork_url?'<img src="'+esc(x.artwork_url)+'" alt="" class="art-thumb">':'<div class="art-thumb">L</div>')+'<div class="grow"><span class="table-title">'+esc(x.title)+'</span><small>'+esc(x.description||'')+'</small></div></div></td><td>'+esc(x.kind==='visual'?t('Visual'):t('Release'))+'</td><td>'+statusBadge(Number(x.published)?'published':'draft')+'</td><td>'+date(x.created_at)+'</td><td><div class="row-actions"><button class="btn small" data-action="edit-content" data-id="'+x.id+'">'+esc(t('Edit'))+'</button>'+(x.kind==='release'?'<button class="btn small" data-action="release-details" data-id="'+x.id+'">'+esc(t('Release info'))+'</button>':'')+'<button class="btn small danger" data-action="delete-content" data-id="'+x.id+'">'+esc(t('Delete'))+'</button></div></td></tr>');
  $('#page').innerHTML=heading(t('Catalog'),t('Releases and visuals shown on your website. Drafts stay hidden until you publish them.'),'<button class="btn primary" data-action="new-content">'+esc(t('Add to catalog'))+'</button>')+
    '<div class="toolbar"><span class="muted">'+esc(t('{n} items',{n:num(state.content.length)}))+'</span><input class="control" id="catalogSearch" type="search" placeholder="'+esc(t('Search the catalog'))+'"></div>'+
    '<div id="catalogTable">'+(rows.length?table([t('Title'),t('Type'),t('Status'),t('Added'),''],rows):empty(t('The catalog is empty'),t('Add your first release or visual.')))+'</div>';
}
function contentForm(item){
  const x=item||{};
  modal(x.id?t('Edit catalog item'):t('Add to catalog'),'<form id="contentForm" data-id="'+esc(x.id||'')+'"><div class="form-grid">'+
    selectField(t('Type'),'kind',x.kind||'release',[['release',t('Release')],['visual',t('Visual')]])+
    field(t('Title'),'title',x.title||'')+
    textarea(t('Description'),'description',x.description||'',true)+
    fileField(t('Artwork'),'artwork_file','image/*',x.artwork_url?t('Leave empty to keep the current artwork.'):'')+
    fileField(t('Audio file (optional)'),'audio_file','audio/*',x.file_url?t('Leave empty to keep the current file.'):t('Plays on the website. You can also paste a link below.'))+
    field(t('Artwork link'),'artwork_url',x.artwork_url||'','url',false,'https://',t('Used when no artwork file is chosen.'))+
    field(t('Audio link'),'file_url',x.file_url||'','url',false,'https://')+
    field(t('Listen link (Spotify, Apple Music…)'),'external_url',x.external_url||'','url',true,'https://')+
    field(t('Order'),'sort_order',x.sort_order||0,'number',false,'',t('Lower numbers appear first.'))+
    selectField(t('Visibility'),'published',String(x.published??0),[['0',t('Draft — hidden from the website')],['1',t('Published — shown on the website')]])+
    '</div><p class="library-upload-status" data-status role="status"></p><div class="form-actions"><button type="button" class="btn" data-action="close-modal">'+esc(t('Cancel'))+'</button><button class="btn primary" type="submit">'+esc(t('Save'))+'</button></div></form>');
}
async function saveContent(e){
  const f=e.target,id=f.dataset.id,status=f.querySelector('[data-status]');
  const fd=new FormData(f),art=fd.get('artwork_file'),audio=fd.get('audio_file');
  fd.delete('artwork_file');fd.delete('audio_file');
  const d=Object.fromEntries(fd);
  if(art instanceof File&&art.size){status.textContent=t('Uploading artwork…');d.artwork_url=(await uploadFile(art,p=>status.textContent=t('Uploading artwork… {p}%',{p:Math.round(p*100)}))).url}
  if(audio instanceof File&&audio.size){status.textContent=t('Uploading audio…');d.file_url=(await uploadFile(audio,p=>status.textContent=t('Uploading audio… {p}%',{p:Math.round(p*100)}))).url}
  d.published=Number(d.published);d.sort_order=Number(d.sort_order||0);
  await api('/api/admin/content'+(id?'/'+id:''),{method:id?'PUT':'POST',body:json(d)});
  closeModal();toast(d.published?t('Saved and published'):t('Saved as draft'));await loadCatalog();
}
return {loadCatalog,contentForm,saveContent};};})(window);
