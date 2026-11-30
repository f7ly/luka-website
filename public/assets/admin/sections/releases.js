/* LuKa Studio — Release info: credits, codes, platform links and lyrics per release.
 * Private paperwork only; what shows on the website is edited in "Catalog". */
(function(root){'use strict';root.LuKaStudioSections=root.LuKaStudioSections||Object.create(null);root.LuKaStudioSections.releases=function(ctx){
const {state,$,$$,api,json,esc,toast,heading,panelHead,empty,statusBadge,field,textarea,selectField,t}=ctx;

async function loadReleases(){
  const r=await api('/api/admin/content');state.content=(r.content||[]).filter(x=>x.kind==='release');
  const chips=state.content.map(x=>'<button class="release-chip" data-action="pick-release" data-id="'+x.id+'">'+(x.artwork_url?'<img src="'+esc(x.artwork_url)+'" alt="">':'<span class="chip-art">L</span>')+esc(x.title)+'</button>').join('');
  $('#page').innerHTML=heading(t('Release info'),t('Credits, codes, platform links and lyrics for each release. This stays private — it is not shown on the website.'))+
    (state.content.length?'<div class="release-picker">'+chips+'</div><div id="releaseEditor">'+empty(t('Choose a release'),t('Pick a release above to edit its information.'))+'</div>':empty(t('No releases yet'),t('Add a release in the Catalog first.')));
  const wanted=state.selectedRelease||(state.content[0]&&state.content[0].id);state.selectedRelease=null;
  if(wanted&&state.content.some(x=>String(x.id)===String(wanted)))await showRelease(String(wanted));
}
async function showRelease(id){
  const item=state.content.find(x=>String(x.id)===String(id));if(!item)return;
  $$('.release-chip').forEach(b=>b.classList.toggle('active',b.dataset.id===String(id)));
  const [r,l]=await Promise.all([api('/api/admin/releases/'+id+'/metadata'),api('/api/admin/releases/'+id+'/lyrics')]);const m=r.metadata||{};
  const ready=[['isrc',t('ISRC')],['upc',t('UPC')],['release_date',t('Release date')],['songwriter',t('Songwriter')],['spotify_url','Spotify'],['apple_music_url','Apple Music']].map(([k,label])=>'<span class="badge '+(m[k]?'good':'')+'">'+esc(label)+'</span>').join('');
  $('#releaseEditor').innerHTML='<section class="panel">'+panelHead(item.title,t('Filled-in fields are marked green'),statusBadge(Number(item.published)?'published':'draft'))+'<div class="checklist">'+ready+'</div>'+
    '<form id="releaseForm" data-id="'+id+'"><div class="form-grid">'+
    selectField(t('Release type'),'release_type',m.release_type||'single',[['single',t('Single')],['ep','EP'],['album',t('Album')],['compilation',t('Compilation')]])+
    field(t('Release date'),'release_date',m.release_date||'','date')+
    field(t('Label'),'label_name',m.label_name||'')+field(t('Genre'),'genre',m.genre||'')+
    field('UPC / EAN','upc',m.upc||'')+field('ISRC','isrc',m.isrc||'')+
    field(t('Language'),'language',m.language||'')+
    selectField(t('Explicit content'),'explicit',m.explicit||'no',[['no',t('No')],['yes',t('Yes')]])+
    field(t('Producer'),'producer',m.producer||'')+field(t('Songwriter'),'songwriter',m.songwriter||'')+
    field(t('Length'),'duration',m.duration||'','text',false,'3:24')+field(t('Copyright line'),'copyright_line',m.copyright_line||'','text',false,'℗ 2026 LuKa')+
    field('Spotify','spotify_url',m.spotify_url||'','url',false,'https://')+field('Apple Music','apple_music_url',m.apple_music_url||'','url',false,'https://')+
    field('YouTube Music','youtube_music_url',m.youtube_music_url||'','url',false,'https://')+field('SoundCloud','soundcloud_url',m.soundcloud_url||'','url',false,'https://')+
    field('Tidal','tidal_url',m.tidal_url||'','url',false,'https://')+
    textarea(t('Private notes'),'notes',m.notes||'',true)+
    '</div><div class="form-actions"><button class="btn primary" type="submit">'+esc(t('Save release info'))+'</button></div></form></section>'+
    '<section class="panel">'+panelHead(t('Lyrics'),t('Saved privately with this release'))+'<form id="lyricsForm" data-id="'+id+'"><div class="field"><label for="lyricsText" class="sr-only">'+esc(t('Lyrics'))+'</label><textarea id="lyricsText" name="lyrics" style="min-height:280px">'+esc(l.lyrics||'')+'</textarea></div><div class="form-actions"><button class="btn primary" type="submit">'+esc(t('Save lyrics'))+'</button></div></form></section>';
}
async function saveRelease(e){const f=e.target,id=f.dataset.id;await api('/api/admin/releases/'+id+'/metadata',{method:'PUT',body:json(Object.fromEntries(new FormData(f)))});toast(t('Release info saved'));await showRelease(id)}
async function saveLyrics(e){const f=e.target,id=f.dataset.id;await api('/api/admin/releases/'+id+'/lyrics',{method:'PUT',body:json(Object.fromEntries(new FormData(f)))});toast(t('Lyrics saved'))}
return {loadReleases,showRelease,saveRelease,saveLyrics};};})(window);
