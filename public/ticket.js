(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const ticketView = $('#ticketView');
  const errorView = $('#errorView');
  const savedTicketsView = $('#savedTicketsView');
  const statusLabels = {open:'مفتوحة',in_progress:'قيد المعالجة',closed:'مغلقة'};
  const STORAGE_KEY = 'luka_my_tickets';

  const request = async (url, opts = {}) => {
    const headers = {...(opts.body instanceof FormData ? {} : {'content-type':'application/json'}),...(opts.headers||{})};
    const res = await fetch(url,{credentials:'same-origin',cache:'no-store',...opts,headers});
    const data = await res.json().catch(()=>({}));
    if(!res.ok)throw new Error(data.error||data.detail||'تعذر إكمال الطلب');
    return data;
  };
  const escapeHtml = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const formatTime = value => {
    if(!value)return '—';
    const d=new Date(value);
    if(Number.isNaN(d.getTime()))return '—';
    return d.toLocaleString('ar-u-nu-latn',{timeZone:'Asia/Riyadh',day:'numeric',month:'short',hour:'numeric',minute:'2-digit',hour12:true});
  };
  const statusName = value => statusLabels[value]||'غير معروف';
  // Only images uploaded to this site are shown as attachments.
  const safeImage = value => /^\/media\/(?:tickets|uploads)\/[A-Za-z0-9-]+\.[a-z0-9]{1,8}(?:\?k=[\w.-]+)?$/.test(String(value||''))?String(value):'';
  const safeVideo = value => /^\/media\/tickets\/[A-Za-z0-9-]+\.(mp4|mov)(?:\?k=[\w.-]+)?$/.test(String(value||''))?String(value):'';
  const validKey = value => /^[A-Za-z0-9_-]{32}$/.test(String(value||''));
  // Saved tickets are {id, key} pairs; older entries without a key can no longer be opened.
  function readSaved(){
    try{const raw=JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]');return Array.isArray(raw)?raw.filter(t=>t&&/^\d+$/.test(String(t.id))&&validKey(t.key)).slice(0,10):[];}catch{return [];}
  }
  function writeSaved(list){try{localStorage.setItem(STORAGE_KEY,JSON.stringify(list.slice(0,10)));}catch{}}
  function rememberTicket(id,key){
    if(!validKey(key))return;
    writeSaved([{id:String(id),key:String(key)},...readSaved().filter(t=>String(t.id)!==String(id))]);
  }
  const ticketUrl = (id,key) => '/api/public/tickets/'+encodeURIComponent(id)+(key?'?key='+encodeURIComponent(key):'');

  function showError(title,message){
    ticketView?.classList.add('hidden');
    savedTicketsView?.classList.add('hidden');
    errorView?.classList.remove('hidden');
    $('#errorTitle').textContent=title;
    $('#errorMessage').textContent=message;
  }
  function setStatusDot(status){
    const dot=$('#ticketStatusDot');
    if(!dot)return;
    dot.className='status-dot status-dot-'+(status||'unknown');
    dot.setAttribute('aria-label','حالة التذكرة: '+(statusName(status)));
    dot.title=statusName(status);
    const label=$('#ticketStatusText');
    if(label)label.textContent=statusName(status);
  }
  async function loadTicket(id,isAdmin=false,key=''){
    if(!/^\d+$/.test(String(id))||Number(id)<1){showError('رقم التذكرة غير صحيح','تأكد من رابط التذكرة وحاول مرة أخرى.');return;}
    try{
      const data=await request(ticketUrl(id,key));
      if(!data.ticket)throw new Error('التذكرة غير موجودة');
      if(!isAdmin)rememberTicket(id,key);
      renderTicket(data.ticket,isAdmin);
      watchTicket(id,key);
    }catch(err){showError('تعذر فتح التذكرة',err.message||'تأكد من رابط التذكرة.');}
  }
  // A listener writing from the app: their round picture, name and blue badge beside the message.
  const BADGE=(tone)=>tone==='official'?'<img class="ticket-badge" src="/assets/brand/official-dark.svg" alt="موثّق">':tone==='music'?'<svg class="ticket-badge" viewBox="0 0 24 24"><g fill="#fff"><rect x="3" y="3" width="18" height="18" rx="2.6"/><rect x="3" y="3" width="18" height="18" rx="2.6" transform="rotate(30 12 12)"/><rect x="3" y="3" width="18" height="18" rx="2.6" transform="rotate(60 12 12)"/></g><path fill="#000" d="M12.4 6.4v6.35a2.45 2.45 0 1 0 1.35 2.2V9.1h2.35V6.4z"/></svg>':'<svg class="ticket-badge" viewBox="0 0 24 24" aria-label="موثّق"><circle cx="12" cy="12" r="11" fill="'+(tone==='pink'?'#ff5fa8':'#4cb3ff')+'"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function who(person,name){
    if(!person)return '<span class="ticket-person">'+(name==='LuKa Studio'||name==='رد تلقائي'?'<img class="ticket-avatar" src="/assets/IMG_4322.png" alt="">':'')+'<b>'+escapeHtml(name)+'</b>'+(name==='رد تلقائي'?'<small class="ai-tag">تلقائي</small>':'')+'</span>';
    const pic=/^\/media\//.test(person.avatar||'')?'<img class="ticket-avatar" src="'+escapeHtml(person.avatar)+'" alt="" loading="lazy">':'<span class="ticket-avatar ticket-avatar-letter">'+escapeHtml((person.name||'?').slice(0,1).toUpperCase())+'</span>';
    return '<span class="ticket-person">'+pic+'<b>'+escapeHtml(person.name||name)+'</b>'+(person.verified?BADGE(person.verified):'')+'<small>من التطبيق</small></span>';
  }
  function buildMessage({name,time,message,image_url,video_url,type,person}){
    image_url=safeImage(image_url);video_url=safeVideo(video_url);
    return '<article class="message '+type+'"><div class="message-head">'+who(person,name)+'<time class="message-time">'+formatTime(time)+'</time></div><div class="bubble">'+(message?'<div class="message-body">'+escapeHtml(message)+'</div>':'')+
      (video_url?'<video class="ticket-video" src="'+escapeHtml(video_url)+'" controls playsinline preload="metadata"></video>':'')+
      (image_url?'<a class="ticket-attachment" href="'+escapeHtml(image_url)+'" target="_blank" rel="noopener" aria-label="فتح الصورة بالحجم الكامل"><img src="'+escapeHtml(image_url)+'" alt="صورة مرسلة في المحادثة" class="ticket-image" loading="lazy"></a>':'')+'</div></article>';
  }
  // The whole conversation as HTML (also used to see whether anything new arrived).
  let lastConversation='';
  function conversationHtml(ticket){
    let replies=[];
    try{replies=JSON.parse(ticket.user_replies||'[]');if(!Array.isArray(replies))replies=[];}catch{}
    const messages=[{name:ticket.name||'زائر',time:ticket.created_at,message:ticket.message,image_url:ticket.image_url,type:'user',person:ticket.listener}];
    const hasLegacyAdmin=!!ticket.admin_reply&&!replies.some(r=>r.sender==='admin'&&String(r.message||'')===String(ticket.admin_reply||''));
    if(hasLegacyAdmin)messages.push({name:'LuKa Studio',time:ticket.admin_reply_at||ticket.updated_at,message:ticket.admin_reply,image_url:ticket.admin_image_url,type:'admin'});
    replies.forEach(reply=>{
      const isAi=reply.sender==='ai';
      const isAdminReply=isAi||reply.sender==='admin'||reply.type==='admin';
      messages.push({name:isAi?(isAdmin?'رد تلقائي':'LuKa Studio'):isAdminReply?'LuKa Studio':(ticket.name||'زائر'),time:reply.at,message:reply.message,image_url:reply.image_url,video_url:reply.video_url,type:isAdminReply?'admin':'user',person:isAdminReply?null:ticket.listener});
    });
    messages.sort((a,b)=>new Date(a.time||0)-new Date(b.time||0));
    return messages.map(buildMessage).join('');
  }
  // Live: the conversation is read again every half second while the page is open, and only the
  // messages are redrawn when something changed (what you are typing is never touched).
  let watching=null,busyWatch=false;
  // "<name> is typing…" under the conversation, while the listener writes in the app.
  function showTyping(on,ticket){
    let el=$('#typingNow');
    if(!on){if(el)el.remove();return;}
    if(el)return;
    el=document.createElement('div');el.id='typingNow';el.className='message user typing-now';
    const name=ticket.listener?.name||ticket.name||'الزائر';
    el.innerHTML='<div class="bubble"><span class="typing-dots"><i></i><i></i><i></i></span></div><div class="typing-label">'+escapeHtml(name)+' يكتب…</div>';
    $('#conversation').after(el);
  }
  function watchTicket(id,key){
    if(watching)return;
    watching=setInterval(async()=>{
      if(document.hidden||busyWatch)return;
      busyWatch=true;
      try{
        const data=await request(ticketUrl(id,key));
        const ticket=data.ticket;if(!ticket)return;
        const html=conversationHtml(ticket);
        if(html!==lastConversation){
          const box=$('#conversation');
          const nearBottom=window.innerHeight+window.scrollY>=document.body.scrollHeight-260;
          lastConversation=html;box.innerHTML=html;
          box.querySelectorAll('.message').forEach(m=>m.style.animation='none');
          if(nearBottom)box.lastElementChild?.scrollIntoView({block:'nearest'});
        }
        showTyping(Boolean(ticket.user_typing),ticket);
        const badge=$('#ticketStatus');
        if(badge&&!badge.classList.contains(ticket.status)){badge.textContent=statusName(ticket.status);badge.className='status-badge '+ticket.status;setStatusDot(ticket.status);}
      }catch{}finally{busyWatch=false;}
    },500);
  }
  function renderTicket(ticket,isAdmin){
    errorView?.classList.add('hidden');
    savedTicketsView?.classList.add('hidden');
    ticketView?.classList.remove('hidden');
    $('#ticketTitle').textContent='تذكرة رقم '+ticket.id;
    $('#ticketMeta').textContent=formatTime(ticket.created_at);
    const status=$('#ticketStatus');
    status.textContent=statusName(ticket.status);
    status.className='status-badge '+ticket.status;
    setStatusDot(ticket.status);

    const html=conversationHtml(ticket);lastConversation=html;$('#conversation').innerHTML=html;
    const replyBox=$('#replyBox'),adminControls=$('#adminControls'),closedNote=$('#closedNote');
    closedNote.classList.toggle('hidden',isAdmin||ticket.status!=='closed');
    if(isAdmin){replyBox.classList.add('hidden');adminControls.classList.remove('hidden');renderAdminControls(ticket,adminControls);}
    else{
      adminControls.classList.add('hidden');
      if(ticket.status==='closed')replyBox.classList.add('hidden');
      else{replyBox.classList.remove('hidden');$('#replyMessage').value='';$('#replyMessage').style.height='';$('#replyStatus').textContent='';$('#replyImage').value='';$('#imagePreviewName').textContent='';}
    }
    window.scrollTo({top:0,behavior:'smooth'});
  }

  function renderAdminControls(ticket,container){
    const statusOptions=Object.entries(statusLabels).map(([value,label])=>'<option value="'+value+'" '+(ticket.status===value?'selected':'')+'>'+label+'</option>').join('');
    const segments=Object.entries(statusLabels).map(([value,label])=>'<button type="button" data-status="'+value+'" aria-pressed="'+(ticket.status===value)+'">'+label+'</button>').join('');
    container.innerHTML='<div class="ticket-admin-heading"><div><h3>إدارة المحادثة</h3><p class="text-muted">اختر الحالة وتنحفظ لحالها، أو أرسل ردًا للزائر.</p></div><span id="adminTicketStatusBadge" class="status-badge '+escapeHtml(ticket.status)+'">'+statusName(ticket.status)+'</span></div>'+
      (ticket.listener_id?'<div class="ticket-ai-control"><div><b>الرد التلقائي</b><p class="text-muted" id="aiState">'+(ticket.ai_mode?'الرد التلقائي شغال على هالتذكرة. أول ما ترد أنت يوقف.':ticket.ai_handoff?'الرد التلقائي حوّل التذكرة لك.':'موقف على هالتذكرة.')+'</p></div><button type="button" class="btn small" id="aiToggle">'+(ticket.ai_mode?'إيقاف':'تشغيل')+'</button></div>':'')+
      '<div class="ticket-status-control"><span class="ticket-field-label" id="adminStatusLabel">حالة التذكرة</span><div class="segments" role="group" aria-labelledby="adminStatusLabel">'+segments+'</div><select id="adminTicketStatus" name="status" tabindex="-1" aria-hidden="true">'+statusOptions+'</select><p id="adminStatusSaveState" role="status" aria-live="polite"></p></div>'+
      '<form id="adminTicketReplyForm"><div class="ticket-quick-replies" id="quickReplyWrap" hidden><label class="ticket-field-label" for="quickReplySelect">ردود جاهزة</label><select id="quickReplySelect"><option value="">اختر ردًا جاهزًا لإدراجه…</option></select></div><label class="ticket-field-label" for="adminReplyMessage">الرد</label><textarea id="adminReplyMessage" placeholder="اكتب ردك هنا…" rows="5"></textarea>'+
      '<div class="ticket-admin-attachment"><label for="adminReplyImage" class="btn">إرفاق صورة (اختياري)</label><input type="file" id="adminReplyImage" accept="image/*"><span id="adminImagePreviewName" class="text-muted"></span></div>'+
      '<div class="admin-actions"><button id="adminSaveTicket" class="btn btn-main btn-text" type="submit">إرسال الرد</button><a class="btn" href="/admin.html">العودة إلى لوحة التحكم</a></div><p id="adminActionStatus" role="status"></p></form>';
    loadQuickReplies();
    const aiToggle=$('#aiToggle');
    if(aiToggle)aiToggle.addEventListener('click',async()=>{
      const on=!ticket.ai_mode;aiToggle.disabled=true;
      try{await request('/api/admin/tickets/'+encodeURIComponent(ticket.id),{method:'PUT',body:JSON.stringify({ai_mode:on})});ticket.ai_mode=on;ticket.ai_handoff=false;aiToggle.textContent=on?'إيقاف':'تشغيل';$('#aiState').textContent=on?'الرد التلقائي شغال على هالتذكرة. أول ما ترد أنت يوقف.':'موقف على هالتذكرة.';}
      catch(err){$('#aiState').textContent=err.message||'تعذر الحفظ';}
      finally{aiToggle.disabled=false;}
    });
    // While you type a reply, the listener sees "LuKa Studio is typing…" in the app.
    let lastPing=0;
    $('#adminReplyMessage').addEventListener('input',()=>{
      if(Date.now()-lastPing<2000||!$('#adminReplyMessage').value.trim())return;
      lastPing=Date.now();
      request('/api/admin/tickets/'+encodeURIComponent(ticket.id)+'/typing',{method:'PUT',body:'{}'}).catch(()=>{});
    });
    const statusSelect=$('#adminTicketStatus');
    const syncSegments=()=>container.querySelectorAll('.segments button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.status===statusSelect.value)));
    container.querySelectorAll('.segments button').forEach(b=>b.addEventListener('click',()=>{if(statusSelect.disabled||statusSelect.value===b.dataset.status)return;statusSelect.value=b.dataset.status;syncSegments();statusSelect.dispatchEvent(new Event('change'));}));
    statusSelect.addEventListener('change',async()=>{
      const statusMessage=$('#adminStatusSaveState');
      const selectedStatus=statusSelect.value;
      if(!Object.prototype.hasOwnProperty.call(statusLabels,selectedStatus))return;
      const previousStatus=ticket.status;
      statusSelect.disabled=true;
      statusMessage.textContent='جارٍ حفظ الحالة…';
      try{
        const result=await request('/api/admin/tickets/'+encodeURIComponent(ticket.id),{method:'PUT',body:JSON.stringify({status:selectedStatus})});
        if(!result.ok||result.status!==selectedStatus)throw new Error('لم يتم تأكيد حفظ الحالة.');
        ticket.status=selectedStatus;
        const badge=$('#adminTicketStatusBadge');
        if(badge){badge.className='status-badge '+selectedStatus;badge.textContent=statusName(selectedStatus);}
        const publicBadge=$('#ticketStatus');
        if(publicBadge){publicBadge.className='status-badge '+selectedStatus;publicBadge.textContent=statusName(selectedStatus);}
        setStatusDot(selectedStatus);
        statusMessage.textContent='تم حفظ الحالة تلقائيًا.';
      }catch(err){
        statusSelect.value=previousStatus;
        syncSegments();
        statusMessage.textContent=err.message||'تعذر حفظ الحالة؛ أعد المحاولة.';
      }finally{
        statusSelect.disabled=false;
      }
    });
    $('#adminReplyImage').addEventListener('change',e=>{$('#adminImagePreviewName').textContent=e.target.files?.[0]?.name||'';});
    $('#adminTicketReplyForm').addEventListener('submit',async e=>{
      e.preventDefault();
      const button=$('#adminSaveTicket'),status=$('#adminActionStatus');
      const message=$('#adminReplyMessage').value.trim();
      const file=$('#adminReplyImage').files?.[0];
      if(!message&&!file){status.textContent='اكتب ردًا أو أرفق صورة.';return;}
      if(file&&file.size>5*1024*1024){status.textContent='حجم الصورة يجب ألا يتجاوز 5MB.';return;}
      button.disabled=true;button.textContent='جارٍ الإرسال…';status.textContent='';
      try{
        let imageUrl='';
        if(file){const fd=new FormData();fd.append('file',file);const upload=await request('/api/public/upload',{method:'POST',body:fd});imageUrl=upload.url||'';if(!imageUrl)throw new Error('تعذر رفع الصورة.');}
        const result=await request('/api/admin/tickets/'+encodeURIComponent(ticket.id),{method:'PUT',body:JSON.stringify({admin_reply:message,admin_image_url:imageUrl})});
        if(!result.ok)throw new Error('تعذر حفظ الرد.');
        await loadTicket(ticket.id,true);
      }catch(err){status.textContent=err.message||'تعذر إرسال الرد.';}
      finally{button.disabled=false;button.textContent='إرسال الرد';}
    });
  }

  // Saved answers managed from LuKa Studio → Messages.
  async function loadQuickReplies(){
    const wrap=$('#quickReplyWrap'),select=$('#quickReplySelect');
    if(!wrap||!select)return;
    try{
      const data=await request('/api/admin/tickets/quick-replies');
      const list=Array.isArray(data.quickReplies)?data.quickReplies:[];
      if(!list.length)return;
      list.forEach((item,index)=>{const option=document.createElement('option');option.value=String(index);option.textContent=item.title||String(item.text).slice(0,60);select.appendChild(option);});
      wrap.hidden=false;
      select.addEventListener('change',()=>{
        const item=list[Number(select.value)];
        if(!item)return;
        const box=$('#adminReplyMessage');
        box.value=box.value.trim()?box.value.trimEnd()+'\n\n'+item.text:item.text;
        box.focus();
        select.value='';
      });
    }catch{}
  }

  async function uploadImage(file){
    if(!file)return '';
    if(!file.type.startsWith('image/'))throw new Error('اختر ملف صورة صالحًا.');
    if(file.size>5*1024*1024)throw new Error('حجم الصورة يجب ألا يتجاوز 5MB.');
    const fd=new FormData();fd.append('file',file);
    const uploaded=await request('/api/public/upload',{method:'POST',body:fd});
    return uploaded.url||'';
  }
  const replyField=$('#replyMessage');
  replyField.addEventListener('input',()=>{replyField.style.height='auto';replyField.style.height=Math.min(replyField.scrollHeight,160)+'px';});
  replyField.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('#sendReply').click();}});
  document.addEventListener('pointermove',e=>{const b=e.target.closest&&e.target.closest('.btn');if(!b)return;const r=b.getBoundingClientRect();b.style.setProperty('--mx',e.clientX-r.left+'px');b.style.setProperty('--my',e.clientY-r.top+'px');});
  $('#replyImage').addEventListener('change',e=>{$('#imagePreviewName').textContent=e.target.files?.[0]?.name||'';});
  $('#sendReply').addEventListener('click',async()=>{
    const id=new URLSearchParams(location.search).get('id');
    const message=$('#replyMessage').value.trim(),file=$('#replyImage').files?.[0],status=$('#replyStatus'),button=$('#sendReply');
    if(!message){status.textContent='اكتب ردك أولاً';return;}
    if(file&&file.size>5*1024*1024){status.textContent='حجم الصورة يجب ألا يتجاوز 5MB.';return;}
    button.disabled=true;status.textContent='جارٍ إرسال الرد…';
    try{
      const imageUrl=await uploadImage(file);
      await request('/api/public/tickets/'+encodeURIComponent(id)+'/reply',{method:'POST',body:JSON.stringify({message,image_url:imageUrl,key:urlKey})});
      await loadTicket(id,false,urlKey);
      $('#replyStatus').textContent='تم إرسال ردك بنجاح.';
      $('#replyStatus').style.color='#7bd99a';
    }catch(err){status.textContent=err.message||'حدث خطأ.';status.style.color='#ff8585';}
    finally{button.disabled=false;}
  });

  async function loadSavedTickets(){
    ticketView?.classList.add('hidden');errorView?.classList.add('hidden');
    savedTicketsView?.classList.remove('hidden');
    const saved=readSaved();
    if(!saved.length){savedTicketsView.innerHTML='<div class="saved-ticket-heading"><h2>تذاكري</h2><p>ما عندك تذاكر محفوظة على هذا الجهاز. إذا أنشأت تذكرة من الموقع، بتظهر هنا تلقائيًا.</p><a class="btn btn-main btn-text" href="/#support">إنشاء تذكرة جديدة</a></div>';return;}
    savedTicketsView.innerHTML='<div class="saved-ticket-heading"><h2>تذاكري</h2><p>اختر التذكرة لعرض المحادثة ومتابعة الردود.</p></div><div class="saved-ticket-cards"><div class="ticket-list-loading">جارٍ تحميل تذاكرك…</div></div>';
    const results=await Promise.all(saved.map(async entry=>{try{const r=await request(ticketUrl(entry.id,entry.key));return r.ticket?{ticket:r.ticket,key:entry.key}:null}catch{return null}}));
    const found=results.filter(Boolean);
    if(!found.length){savedTicketsView.querySelector('.saved-ticket-cards').innerHTML='<div class="ticket-list-empty">ما لقينا تذاكر محفوظة صالحة. تقدر ترجع للموقع وتنشئ تذكرة جديدة.</div>';return;}
    writeSaved(found.map(f=>({id:String(f.ticket.id),key:f.key})));
    savedTicketsView.querySelector('.saved-ticket-cards').innerHTML=found.map(({ticket,key})=>'<a class="saved-ticket-card" href="/ticket.html?id='+encodeURIComponent(ticket.id)+'&key='+encodeURIComponent(key)+'"><div><span class="ticket-number">تذكرة رقم '+escapeHtml(ticket.id)+'</span><h3>'+'تذكرة دعم'+'</h3><p>'+escapeHtml(String(ticket.message||'').slice(0,130))+'</p><small>'+formatTime(ticket.updated_at||ticket.created_at)+'</small></div><span class="status-badge '+escapeHtml(ticket.status)+'">'+statusName(ticket.status)+'</span></a>').join('');
  }

  const params=new URLSearchParams(location.search);
  const urlId=params.get('id');
  $('#replyBox')?.addEventListener('submit',e=>e.preventDefault());
  const isAdmin=params.get('admin')==='1';
  // Fall back to the key saved on this device when the link has none.
  const urlKey=params.get('key')||readSaved().find(t=>String(t.id)===String(urlId))?.key||'';
  if(urlId)loadTicket(urlId,isAdmin,urlKey);else loadSavedTickets();
})();
