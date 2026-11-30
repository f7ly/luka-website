/* LuKa Studio — Files: everything uploaded to storage. Upload, copy a link, delete. */
(function(root){'use strict';root.LuKaStudioSections=root.LuKaStudioSections||Object.create(null);root.LuKaStudioSections.media=function(ctx){
const {state,$,api,esc,num,date,bytes,toast,heading,panelHead,empty,table,t}=ctx;
const kind=type=>String(type||'').split('/')[0];

async function loadMedia(){
  const r=await api('/api/admin/media');state.media=r.objects||[];
  const rows=state.media.map(x=>'<tr><td><div class="file-name">'+(kind(x.contentType)==='image'?'<img src="/media/'+esc(x.key)+'" alt="" loading="lazy">':'<span class="file-kind">'+esc((x.name.split('.').pop()||'').toUpperCase().slice(0,4))+'</span>')+'<span class="table-title">'+esc(x.name)+'</span></div></td><td>'+esc(kind(x.contentType)==='image'?t('Image'):kind(x.contentType)==='audio'?t('Audio'):kind(x.contentType)==='video'?t('Video'):t('Other'))+'</td><td>'+esc(bytes(x.size))+'</td><td>'+date(x.uploaded)+'</td><td><div class="row-actions"><button class="btn small" data-action="copy-media" data-key="'+esc(x.key)+'">'+esc(t('Copy link'))+'</button><button class="btn small danger" data-action="delete-media" data-key="'+esc(x.key)+'">'+esc(t('Delete'))+'</button></div></td></tr>');
  $('#page').innerHTML=heading(t('Files'),t('Every image, song and video you have uploaded. Copy a file’s link to use it anywhere in the studio.'),'<button class="btn" data-action="refresh">'+esc(t('Refresh'))+'</button>')+
    '<section class="panel">'+panelHead(t('Upload a file'),t('Up to 100 MB'))+'<form id="mediaUpload" class="file-drop"><input type="file" name="file" accept="audio/*,image/*,video/*" required><div class="progress"><i id="uploadProgress"></i></div><p id="uploadStatus" class="muted" role="status"></p><div class="form-actions" style="margin-top:0"><button class="btn primary" type="submit">'+esc(t('Upload'))+'</button></div></form></section>'+
    (rows.length?table([t('File'),t('Type'),t('Size'),t('Uploaded'),''],rows):empty(t('No files yet'),t('Uploaded files appear here.')));
}
async function uploadMedia(e){
  const file=e.target.elements.file.files[0];if(!file)throw new Error(t('Choose a file first.'));
  const status=$('#uploadStatus'),progress=$('#uploadProgress');
  status.textContent=t('Uploading {name}…',{name:file.name});
  const data=new FormData();data.append('file',file);
  const result=await new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open('POST','/api/admin/upload');xhr.withCredentials=true;xhr.timeout=300000;xhr.upload.onprogress=ev=>{if(ev.lengthComputable)progress.style.width=Math.round(ev.loaded/ev.total*100)+'%'};xhr.onload=()=>{let d={};try{d=JSON.parse(xhr.responseText)}catch{}if(xhr.status>=200&&xhr.status<300)resolve(d);else reject(new Error(d.error||t('Upload failed ({status}).',{status:xhr.status})))};xhr.onerror=()=>reject(new Error(t('The connection dropped during the upload.')));xhr.ontimeout=()=>reject(new Error(t('The upload took too long.')));xhr.send(data)});
  status.textContent=t('Uploaded: {url}',{url:result.url});toast(t('File uploaded'));await loadMedia();
}
return {loadMedia,uploadMedia};};})(window);
