/* LuKa Studio — Media vault. Handles paginated listing, uploads and object actions. */
(function(root){
'use strict';
root.LuKaStudioSections=root.LuKaStudioSections||Object.create(null);
root.LuKaStudioSections.media=function(ctx){
 const {state,$,api,esc,num,date,toast,heading,empty,table}=ctx;
 state.media=Array.isArray(state.media)?state.media:[];
 state.mediaCursor=null;state.mediaHasMore=false;
 let loading=false;
 function renderMedia(){
  const query=String($('#mediaSearch')?.value||'').trim().toLowerCase();
  const items=state.media.filter(item=>!query||[item.name,item.contentType,item.key].some(value=>String(value||'').toLowerCase().includes(query)));
  const rows=items.map(item=>{const key=String(item.key||'');return '<tr><td><span class="table-title">'+esc(item.name||key.split('/').pop()||'Unnamed file')+'</span><small class="muted">'+esc(key)+'</small></td><td>'+esc(item.contentType||'—')+'</td><td>'+num(item.size)+' bytes</td><td>'+date(item.uploaded)+'</td><td><div class="row-actions"><button class="btn small" data-action="copy-media" data-key="'+esc(key)+'">Copy URL</button><button class="btn small danger" data-action="delete-media" data-key="'+esc(key)+'">Delete</button></div></td></tr>';});
  const count=state.media.length,countNode=$('#mediaCount');if(countNode)countNode.textContent=count+' objects';
  const loadMore=state.mediaHasMore?'<div class="media-pagination"><span class="muted">Showing '+count+' files</span><button class="btn" data-action="load-more-media" '+(loading?'disabled':'')+'>Load more</button></div>':'<div class="media-pagination"><span class="muted">'+count+' files loaded</span></div>';
  const target=$('#mediaResults');if(target)target.innerHTML=(rows.length?table(['FILE','TYPE','SIZE','UPLOADED','ACTIONS'],rows):empty(query?'No matching files':'No uploads found',query?'Try another filename or file type.':'Uploaded files will appear here.'))+loadMore;
 }
 function renderShell(){
  $('#page').innerHTML=heading('Media vault','Upload and manage artwork, audio and video files stored in the LuKa media vault.','<button class="btn" data-action="refresh">↻ Refresh</button>')+
   '<section class="panel"><div class="panel-head"><div><small>MEDIA VAULT / LUKA-MEDIA</small><h3>Upload new asset</h3></div><span class="badge live">STORAGE ACTIVE</span></div>'+
   '<form id="mediaUpload" class="file-drop"><p>Choose an image, audio or video file (maximum 100 MB)</p><input type="file" name="file" accept="audio/*,image/*,video/*" required><div class="media-file-meta muted" id="mediaFileMeta">No file selected</div><div class="progress" role="progressbar" aria-label="Upload progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="uploadProgress"></i></div><button class="btn primary" type="submit" data-media-upload>Upload to vault</button><p id="uploadStatus" class="muted" role="status" aria-live="polite"></p></form></section>'+
   '<section class="panel"><div class="panel-head"><div><small>UPLOADED OBJECTS</small><h3>Stored files</h3></div><span class="badge" id="mediaCount">'+state.media.length+' objects</span></div><div class="toolbar"><input id="mediaSearch" type="search" placeholder="Search files by name or type" autocomplete="off"></div><div id="mediaResults">'+empty('Loading files','Reading the media vault…')+'</div></section>';
  const input=$('#mediaUpload')?.elements?.file;
  input?.addEventListener('change',()=>{const file=input.files?.[0],meta=$('#mediaFileMeta');if(meta)meta.textContent=file?file.name+' · '+(file.size/1048576).toFixed(1)+' MB':'No file selected';});
 }
 async function loadMedia(options){
  const append=!!options?.append;if(loading)return;
  if(!$('#mediaResults'))renderShell();
  loading=true;
  try{
   const cursor=append?state.mediaCursor:null,query=cursor===null?'':'?cursor='+encodeURIComponent(cursor);
   const result=await api('/api/admin/media'+query),objects=Array.isArray(result.objects)?result.objects:[];
   if(append)state.media=state.media.concat(objects);else state.media=objects;
   state.mediaCursor=result.cursor??null;state.mediaHasMore=!!result.truncated&&state.mediaCursor!==null;
   renderMedia();
  }finally{loading=false;const button=$('[data-action="load-more-media"]');if(button)button.disabled=false;}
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
 async function uploadMedia(e){
  e.preventDefault();const form=e.currentTarget;if(form.dataset.uploading==='1')return;
  const file=form.elements.file.files?.[0];if(!file){toast('Choose a file first.',true);return;}
  if(file.size>100*1024*1024){toast('الحد الأقصى لحجم الملف 100MB.',true);return;}
  const button=form.querySelector('[data-media-upload]'),status=$('#uploadStatus'),progress=$('#uploadProgress'),bar=progress?.parentElement;
  form.dataset.uploading='1';if(button){button.disabled=true;button.textContent='Preparing upload…';}
  if(status)status.textContent='Requesting a secure upload link for '+file.name+'…';if(progress)progress.style.width='0%';
  try{
   const signResponse=await fetch('/api/admin/upload/sign',{
    method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},
    body:JSON.stringify({name:file.name,type:file.type||'',size:file.size})
   });
   const signed=await signResponse.json().catch(()=>({}));
   if(!signResponse.ok||!signed.ok||!signed.uploadUrl)throw new Error(signed.error||signed.detail||'تعذر تجهيز رابط رفع الملف.');
   if(button)button.textContent='Uploading…';
   if(file.size>6*1024*1024){
    await uploadResumable(file,signed,percent=>{if(progress)progress.style.width=percent+'%';if(bar)bar.setAttribute('aria-valuenow',String(percent));if(status)status.textContent='Uploading '+file.name+'… '+percent+'%';});
   }else await new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();xhr.open('PUT',signed.uploadUrl);xhr.timeout=15*60*1000;
     xhr.upload.onprogress=event=>{if(event.lengthComputable){const percent=Math.round(event.loaded/event.total*100);if(progress)progress.style.width=percent+'%';if(bar)bar.setAttribute('aria-valuenow',String(percent));if(status)status.textContent='Uploading '+file.name+'… '+percent+'%';}};
    xhr.onload=()=>{if(xhr.status<200||xhr.status>=300){let detail='';try{const parsed=JSON.parse(xhr.responseText||'{}');detail=parsed.message||parsed.error||parsed.statusCode||'';}catch{}reject(new Error(detail||('فشل حفظ الملف في التخزين ('+xhr.status+').')));return;}resolve();};
    xhr.onerror=()=>reject(new Error('تعذر الاتصال بتخزين Supabase. تحقق من الاتصال وإعدادات CORS.'));
    xhr.ontimeout=()=>reject(new Error('Upload timed out. Check your connection and file size.'));
    xhr.onabort=()=>reject(new Error('Upload was cancelled.'));
    const uploadBody=new FormData();uploadBody.append('cacheControl','3600');const uploadBlob=new Blob([file],{type:signed.contentType||file.type||'application/octet-stream'});uploadBody.append('',uploadBlob,file.name);
   xhr.send(uploadBody);
   });
   if(status)status.textContent='Uploaded successfully: '+(signed.name||file.name);toast('File uploaded successfully');
   form.reset();const meta=$('#mediaFileMeta');if(meta)meta.textContent='No file selected';if(progress)progress.style.width='100%';if(bar)bar.setAttribute('aria-valuenow','100');
   await loadMedia();
  }catch(error){if(status)status.textContent=error.message;toast(error.message,true);}
  finally{delete form.dataset.uploading;if(button){button.disabled=false;button.textContent='Upload to vault';}}
 }
 async function loadMoreMedia(){if(state.mediaHasMore)await loadMedia({append:true});}
 return {loadMedia,uploadMedia,loadMoreMedia,renderMedia};
};
})(window);
