/* LuKa Studio — YouTube: connect the channel and upload videos straight to it. */
(function(root){
  root.LuKaStudioSections = root.LuKaStudioSections || Object.create(null);
  root.LuKaStudioSections.youtube = function(ctx){
    const {state,api,heading,panelHead,statusBadge,field,selectField,textarea,esc,num,bytes,toast,json,$,t} = ctx;
async function loadYoutube(){
  const [s,settings]=await Promise.all([api('/api/admin/youtube/status'),api('/api/admin/settings')]);state.youtube=s;state.settings=settings.settings||{};
  $('#page').innerHTML=heading(t('YouTube'),t('Connect your channel once, then upload videos from here. The website shows your latest videos automatically.'),'<a class="btn" href="https://studio.youtube.com/" target="_blank" rel="noopener">'+esc(t('Open YouTube Studio'))+'</a>')+
  '<section class="panel">'+panelHead(t('Channel'),'',statusBadge(s.connected?'connected':'not connected'))+'<div class="list-row"><div class="grow"><b>'+esc(s.channelTitle||t('No channel connected'))+'</b><small>'+esc(s.channelId||t('Sign in with the Google account that owns your channel.'))+'</small></div>'+(s.connected?'<button class="btn danger" data-action="youtube-disconnect">'+esc(t('Disconnect'))+'</button>':'<button class="btn primary" data-action="youtube-connect">'+esc(t('Connect YouTube'))+'</button>')+'</div>'+(s.configured?'':'<div class="notice-banner">'+esc(t('Connecting needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the Cloudflare Worker settings.'))+'</div>')+'</section>'+
  (s.connected?'<section class="panel">'+panelHead(t('Upload a video'),t('Large files upload in 8 MB pieces, so a dropped connection does not lose everything.'))+'<form id="ytUploadForm"><div class="form-grid">'+field(t('Title'),'title','','text',false,'')+selectField(t('Who can see it'),'privacyStatus','private',[['private',t('Private')],['unlisted',t('Unlisted')],['public',t('Public')]])+textarea(t('Description'),'description','',true)+field(t('Tags (separate with commas)'),'tags','')+field(t('Category number'),'categoryId','10','number',false,'',t('10 is Music.'))+field(t('Publish at (optional)'),'publishAt','','datetime-local',false,'',t('Scheduled videos stay private until then.'))+'<div class="field wide"><label>'+esc(t('Video file'))+'</label><input type="file" name="video" accept="video/*" required></div>'+'<label class="switch-row field wide"><span class="grow"><b>'+esc(t('Made for kids'))+'</b></span><span class="switch"><input type="checkbox" name="madeForKids" value="true"><span></span></span></label></div><div class="progress"><i id="ytProgress"></i></div><p id="ytUploadStatus" class="muted" role="status"></p><div class="form-actions"><button class="btn primary" type="submit">'+esc(t('Upload to YouTube'))+'</button></div></form></section>':'');
}
async function uploadYoutubeVideo(e){
  const form=e.target,file=form.elements.video.files[0];if(!file)throw new Error(t('Choose a video file first.'));
  if(file.size<1)throw new Error(t('The video file is empty.'));
  const title=String(form.elements.title.value||'').trim();if(!title)throw new Error(t('Add a title for the video.'));
  const scheduled=String(form.elements.publishAt.value||'');const privacy=scheduled?'private':form.elements.privacyStatus.value;
  const metadata={title,description:form.elements.description.value,tags:String(form.elements.tags.value||'').split(',').map(x=>x.trim()).filter(Boolean).slice(0,30),categoryId:String(form.elements.categoryId.value||'10'),privacyStatus:privacy,madeForKids:form.elements.madeForKids.checked};
  if(scheduled){const dateValue=new Date(scheduled);if(Number.isNaN(dateValue.getTime())||dateValue.getTime()<=Date.now())throw new Error(t('The publish time must be in the future.'));metadata.publishAt=dateValue.toISOString()}
  const status=$('#ytUploadStatus'),progress=$('#ytProgress');status.textContent=t('Preparing the upload…');progress.style.width='0%';
  try{
    const session=await api('/api/admin/youtube/upload-session',{method:'POST',body:json({size:file.size,mimeType:file.type||'video/mp4',metadata})});
    const chunkSize=8*1024*1024;let start=0,completed=null;
    while(start<file.size){
      const end=Math.min(start+chunkSize,file.size)-1,chunk=file.slice(start,end+1);
      status.textContent=t('Uploading {done} of {total}…',{done:bytes(start),total:bytes(file.size)});
      const result=await new Promise((resolve,reject)=>{
        const xhr=new XMLHttpRequest();xhr.open('PUT',session.uploadUrl,true);xhr.timeout=180000;
        xhr.setRequestHeader('Authorization','Bearer '+session.accessToken);
        xhr.setRequestHeader('Content-Type',file.type||'video/mp4');
        xhr.setRequestHeader('Content-Range','bytes '+start+'-'+end+'/'+file.size);
        xhr.upload.onprogress=event=>{if(event.lengthComputable)progress.style.width=Math.round((start+event.loaded)/file.size*100)+'%'};
        xhr.onload=()=>{if(xhr.status===308){resolve({complete:false});return}if(xhr.status===200||xhr.status===201){let data={};try{data=JSON.parse(xhr.responseText||'{}')}catch{}resolve({complete:true,data});return}reject(new Error(t('YouTube rejected the upload ({status}).',{status:xhr.status})+' '+String(xhr.responseText||'').slice(0,240)))};
        xhr.onerror=()=>reject(new Error(t('The connection dropped during the upload.')));
        xhr.ontimeout=()=>reject(new Error(t('The upload took too long. Try again.')));
        xhr.send(chunk);
      });
      start=end+1;
      if(result.complete){completed=result.data;break}
    }
    if(!completed)throw new Error(t('YouTube did not confirm the upload.'));
    progress.style.width='100%';toast(t('Video uploaded to YouTube'));
    status.innerHTML=esc(t('Upload complete'))+(completed.id?' · <a href="'+esc('https://www.youtube.com/watch?v='+completed.id)+'" target="_blank" rel="noopener">'+esc(t('Open the video'))+'</a>':'');
    form.reset();
  }catch(err){status.textContent=err.message;throw err}
}
async function connectYoutube(){const r=await api('/api/admin/youtube/connect');if(!r.url)throw new Error(t('Google did not return a sign-in address.'));location.href=r.url}
async function disconnectYoutube(){if(!window.confirm(t('Disconnect the YouTube channel?')))return;await api('/api/admin/youtube/disconnect',{method:'POST'});toast(t('YouTube disconnected'));await loadYoutube()}
    return {loadYoutube,uploadYoutubeVideo,connectYoutube,disconnectYoutube};
  };
})(window);
