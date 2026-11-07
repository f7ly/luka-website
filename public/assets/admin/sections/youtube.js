(function(root){
  root.LuKaStudioSections = root.LuKaStudioSections || Object.create(null);
  root.LuKaStudioSections.youtube = function(ctx){
    const {state,api,heading,statusBadge,field,selectField,textarea,esc,num,toast,json,$} = ctx;
async function loadYoutube(){
  const [s,settings]=await Promise.all([api('/api/admin/youtube/status'),api('/api/admin/settings')]);state.youtube=s;state.settings=settings.settings||{};
  $('#page').innerHTML=heading('Video distribution','Connect your YouTube channel, prepare upload metadata and publish videos through the official YouTube Data API.')+
  '<section class="panel"><div class="panel-head"><div><small>GOOGLE OAUTH / YOUTUBE DATA API</small><h3>Channel connection</h3></div>'+statusBadge(s.connected?'connected':'not connected')+'</div><div class="list-row"><div class="grow"><b>'+(s.channelTitle?esc(s.channelTitle):'No channel connected')+'</b><small>'+(s.channelId?esc(s.channelId):'Connect a Google account with access to your artist channel.')+'</small></div>'+(s.connected?'<button class="btn danger" data-action="youtube-disconnect">Disconnect</button>':'<button class="btn primary" data-action="youtube-connect">Connect YouTube ↗</button>')+'</div><div class="notice-banner">Requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Worker Secrets. Uploads use the official YouTube OAuth API.</div><a class="btn" href="https://studio.youtube.com/" target="_blank" rel="noopener">Open YouTube Studio ↗</a></section>'+
  (s.connected?'<section class="panel"><div class="panel-head"><div><small>UPLOAD / RESUMABLE VIDEO DELIVERY</small><h3>Publish a video</h3></div><span class="badge live">CHANNEL CONNECTED</span></div><form id="ytUploadForm"><div class="form-grid">'+field('Video title','title','','text',false,'Required title')+selectField('Privacy','privacyStatus','private',[['private','Private'],['unlisted','Unlisted'],['public','Public']])+textarea('Description','description','',true)+field('Tags (comma separated)','tags','')+field('YouTube category ID','categoryId','10','number')+field('Schedule publish time','publishAt','','datetime-local')+'<div class="field wide"><label>VIDEO FILE</label><input type="file" name="video" accept="video/*" required><span class="hint">Resumable upload in 8 MB chunks. Schedule requires Private visibility.</span></div><div class="field wide"><label><input type="checkbox" name="madeForKids" value="true" style="width:auto;min-height:auto"> Made for kids</label></div></div><div class="progress"><i id="ytProgress"></i></div><p id="ytUploadStatus" class="muted"></p><div class="form-actions"><button class="btn primary" type="submit">Upload to YouTube ↗</button></div></form></section>':'');
}
async function uploadYoutubeVideo(e){
  e.preventDefault();const form=e.currentTarget,file=form.elements.video.files[0];if(!file)throw new Error('Choose a video file first.');
  if(file.size<1)throw new Error('The selected video file is empty.');
  const title=String(form.elements.title.value||'').trim();if(!title)throw new Error('Video title is required.');
  const scheduled=String(form.elements.publishAt.value||'');const privacy=scheduled?'private':form.elements.privacyStatus.value;
  const metadata={title,description:form.elements.description.value,tags:String(form.elements.tags.value||'').split(',').map(x=>x.trim()).filter(Boolean).slice(0,30),categoryId:String(form.elements.categoryId.value||'10'),privacyStatus:privacy,madeForKids:form.elements.madeForKids.checked};
  if(scheduled){const dateValue=new Date(scheduled);if(Number.isNaN(dateValue.getTime())||dateValue.getTime()<=Date.now())throw new Error('Scheduled publish time must be in the future.');metadata.publishAt=dateValue.toISOString()}
  const status=$('#ytUploadStatus'),progress=$('#ytProgress'),button=$('button[type=submit]',form);button.disabled=true;status.textContent='Preparing secure YouTube upload…';progress.style.width='0%';
  try{
    const session=await api('/api/admin/youtube/upload-session',{method:'POST',body:json({size:file.size,mimeType:file.type||'video/mp4',metadata})});
    const chunkSize=8*1024*1024;let start=0,completed=null;
    while(start<file.size){
      const end=Math.min(start+chunkSize,file.size)-1,chunk=file.slice(start,end+1);
      status.textContent='Uploading '+num(start)+' / '+num(file.size)+' bytes…';
      const result=await new Promise((resolve,reject)=>{
        const xhr=new XMLHttpRequest();xhr.open('PUT',session.uploadUrl,true);xhr.timeout=180000;
        xhr.setRequestHeader('Authorization','Bearer '+session.accessToken);
        xhr.setRequestHeader('Content-Type',file.type||'video/mp4');
        xhr.setRequestHeader('Content-Range','bytes '+start+'-'+end+'/'+file.size);
        xhr.upload.onprogress=event=>{if(event.lengthComputable)progress.style.width=Math.round((start+event.loaded)/file.size*100)+'%'};
        xhr.onload=()=>{if(xhr.status===308){resolve({complete:false});return}if(xhr.status===200||xhr.status===201){let data={};try{data=JSON.parse(xhr.responseText||'{}')}catch{}resolve({complete:true,data});return}reject(new Error('YouTube upload failed ('+xhr.status+'): '+String(xhr.responseText||'').slice(0,240)))};
        xhr.onerror=()=>reject(new Error('Network error during YouTube upload.'));
        xhr.ontimeout=()=>reject(new Error('YouTube upload timed out. Retry the upload.'));
        xhr.send(chunk);
      });
      start=end+1;
      if(result.complete){completed=result.data;break}
    }
    if(!completed)throw new Error('YouTube did not confirm the final video upload.');
    const videoUrl=completed.id?'https://www.youtube.com/watch?v='+completed.id:'';
    status.textContent='Upload complete'+(completed.id?' · '+completed.id:'');
    progress.style.width='100%';toast('Video uploaded to YouTube');
    if(videoUrl)status.innerHTML='Upload complete · <a href="'+esc(videoUrl)+'" target="_blank" rel="noopener">Open video ↗</a>';
    form.reset();
  }catch(err){status.textContent=err.message;throw err}
  finally{button.disabled=false}
}
async function connectYoutube(){const r=await api('/api/admin/youtube/connect');if(!r.url)throw new Error('YouTube authorization URL missing');location.href=r.url}
async function disconnectYoutube(){await api('/api/admin/youtube/disconnect',{method:'POST'});toast('YouTube disconnected');await loadYoutube()}
    return {loadYoutube,uploadYoutubeVideo,connectYoutube,disconnectYoutube};
  };
})(window);
