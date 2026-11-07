/* LuKa Studio — searchable, paginated Supabase media vault. */
(function(root){
'use strict';root.LuKaStudioSections=root.LuKaStudioSections||Object.create(null);
root.LuKaStudioSections.media=function(ctx){
 const {state,$,api,esc,num,date,toast,heading,empty,table}=ctx;
 let query='';
 const size=value=>{const n=Number(value)||0;if(n<1024)return n+' B';if(n<1048576)return(n/1024).toFixed(1)+' KB';if(n<1073741824)return(n/1048576).toFixed(1)+' MB';return(n/1073741824).toFixed(2)+' GB';};
 function render(){
  const objects=(state.media||[]).filter(x=>[x.name,x.key,x.contentType].join(' ').toLowerCase().includes(query.toLowerCase()));
  const rows=objects.map(x=>{
   const type=String(x.contentType||'').split('/')[0]||'file';
   const ext=String(x.name||x.key||'').split('.').pop().toLowerCase();
   const audioFile=type==='audio'||['mp3','mp2','m4a','m4b','m4p','m4r','aac','wav','wave','ogg','oga','opus','flac','aiff','aif','alac','wma','amr','3gp','mka','caf','au','mid','midi','ape','mpc','wv','dsf','dff','tta','tak','ra','ram','ac3','eac3','dts','voc','snd','spx'].includes(ext);
   const preview=audioFile?'<audio controls preload="none" src="'+esc('/media/'+x.key)+'"></audio>':'<a href="'+esc('/media/'+x.key)+'" target="_blank" rel="noopener">Open ↗</a>';
   return '<tr><td><span class="table-title">'+esc(x.name||x.key)+'</span><small class="muted">'+esc(x.key)+'</small></td><td>'+esc(x.contentType||'—')+'</td><td>'+size(x.size)+'</td><td>'+date(x.uploaded)+'</td><td>'+preview+'</td><td><div class="row-actions"><button class="btn small" data-action="copy-media" data-key="'+esc(x.key)+'">Copy URL</button><button class="btn small danger" data-action="delete-media" data-key="'+esc(x.key)+'">Delete</button></div></td></tr>';
  });
  const more=state.mediaCursor?'<div class="media-load-more"><button class="btn" data-action="media-load-more">Load more files</button><small class="muted">Showing '+state.media.length+' files</small></div>':'<div class="media-load-more"><small class="muted">Showing '+state.media.length+' files · All loaded</small></div>';
  const list='<section class="panel media-vault-list"><div class="panel-head"><div><small>UPLOADED OBJECTS</small><h3>Stored files</h3></div><span class="badge">'+state.media.length+' loaded</span></div><div class="media-search"><input id="mediaSearch" type="search" placeholder="Search file name, type or storage path…" value="'+esc(query)+'"></div>'+(rows.length?table(['FILE / STORAGE PATH','TYPE','SIZE','UPLOADED','PREVIEW','ACTIONS'],rows):empty('No matching files','Try another search or upload a new file.'))+more+'</section>';
  const upload='<section class="panel"><div class="panel-head"><div><small>SUPABASE STORAGE / LUKA-MEDIA</small><h3>Upload new asset</h3></div><span class="badge live">STORAGE ACTIVE</span></div><form id="mediaUpload" class="file-drop"><p>Choose an image, audio or video file · 100 MB maximum</p><input type="file" name="file" accept="audio/*,.mp3,.mp2,.m4a,.m4b,.m4p,.m4r,.aac,.wav,.wave,.ogg,.oga,.opus,.flac,.aiff,.aif,.alac,.wma,.amr,.3gp,.mka,.caf,.au,.mid,.midi,.ape,.mpc,.wv,.dsf,.dff,.tta,.tak,.ra,.ram,.ac3,.eac3,.dts,.voc,.snd,.spx,image/*,video/*" required><div class="progress"><i id="uploadProgress"></i></div><button class="btn primary" type="submit">Upload to vault</button><p id="uploadStatus" class="muted" role="status" aria-live="polite"></p></form></section>';
  $('#page').innerHTML=heading('Media vault','Browse, preview, search and manage every asset stored in LuKa Supabase Storage.','<button class="btn" data-action="refresh">↻ Refresh</button>')+upload+list;
  $('#mediaSearch')?.addEventListener('input',e=>{query=e.target.value;const pos=e.target.selectionStart;render();const input=$('#mediaSearch');input?.focus();input?.setSelectionRange(pos,pos);});
 }
 async function loadMedia({append=false}={}){
  if(!append){state.media=[];state.mediaCursor=null;}
  const cursor=append&&state.mediaCursor?'&cursor='+encodeURIComponent(state.mediaCursor):'';
  const r=await api('/api/admin/media'+(cursor?'?'+cursor.slice(1):''));
  state.media=append?[...(state.media||[]),...(r.objects||[])]:r.objects||[];
  state.mediaCursor=r.cursor||null;render();
 }
 async function loadMore(){if(state.mediaCursor)await loadMedia({append:true});}
 async function uploadMedia(e){
  e.preventDefault();const form=e.currentTarget,file=form.elements.file.files[0];if(!file)return;
  const status=$('#uploadStatus'),progress=$('#uploadProgress'),button=form.querySelector('button[type=submit]');if(button){button.disabled=true;button.textContent='Uploading…';}
  status.textContent='Uploading '+file.name+' · '+size(file.size);progress.style.width='0%';
  try{
   const data=new FormData();data.append('file',file,file.name);
   const result=await new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open('POST','/api/admin/upload');xhr.withCredentials=true;xhr.timeout=300000;xhr.upload.onprogress=ev=>{if(ev.lengthComputable)progress.style.width=Math.round(ev.loaded/ev.total*100)+'%'};xhr.onload=()=>{let d={};try{d=JSON.parse(xhr.responseText)}catch{}if(xhr.status>=200&&xhr.status<300&&d.url)resolve(d);else reject(new Error(d.error||d.detail||'Upload failed ('+xhr.status+')'))};xhr.onerror=()=>reject(new Error('Network error during upload'));xhr.ontimeout=()=>reject(new Error('Upload timed out'));xhr.send(data)});
   status.textContent='Uploaded successfully: '+result.name;form.reset();progress.style.width='100%';toast('File uploaded to Supabase Storage');await loadMedia();
  }catch(error){status.textContent=error.message;throw error;}
  finally{if(button){button.disabled=false;button.textContent='Upload to vault';}}
 }
 return {loadMedia,loadMore,uploadMedia};
};
})(window);
