/* LuKa Studio — Messages: support tickets from the website and saved quick replies. */
(function(root){
  root.LuKaStudioSections = root.LuKaStudioSections || Object.create(null);
  root.LuKaStudioSections.inbox = function(ctx){
    const {state,$,$$,api,json,esc,num,dateTime,heading,panelHead,empty,statusBadge,toast,t,isWaiting,lastSender,refreshWaiting} = ctx;
    const canEditReplies=()=>['owner','admin','support'].includes(state.session?.role||'owner');
    function countReplies(ticket){try{const r=JSON.parse(ticket.user_replies||'[]');return Array.isArray(r)?r.length:0}catch{return 0}}
    function card(ticket){
      const id=String(ticket.id);
      const waiting=isWaiting(ticket);
      const preview=String(ticket.message||'').trim().slice(0,190);
      const replies=countReplies(ticket);
      const updated=ticket.updated_at||ticket.created_at;
      return '<article class="ticket-card'+(waiting?' is-waiting':'')+'">'+
        '<div class="ticket-card-main">'+
          '<div class="ticket-card-top"><span class="ticket-number">#'+esc(id)+'</span>'+statusBadge(waiting?'waiting':ticket.status)+'</div>'+
          '<h3>'+esc(ticket.name||t('Visitor'))+'</h3>'+
          '<p class="ticket-card-preview">'+esc(preview||t('No message text'))+'</p>'+
          '<div class="ticket-card-foot"><span>'+esc(t('{n} replies',{n:num(replies)}))+'</span><span>'+esc(t('Last activity'))+' '+esc(dateTime(updated))+'</span><span>'+esc(lastSender(ticket)==='admin'?t('Last reply: you'):t('Last reply: visitor'))+'</span></div>'+
        '</div>'+
        '<a class="btn small '+(waiting?'primary':'')+'" href="/ticket.html?id='+encodeURIComponent(id)+'&admin=1">'+esc(waiting?t('Reply'):t('Open'))+'</a>'+
      '</article>';
    }
    function filterInbox(){
      const target=$('#ticketCards');
      if(!target)return;
      const query=String($('#ticketSearch')?.value||'').trim().toLowerCase();
      const status=String($('#ticketStatusFilter')?.value||'all');
      const filtered=state.tickets.filter(tk=>{
        const haystack=[tk.id,tk.name,tk.message].join(' ').toLowerCase();
        const matches=status==='all'||(status==='waiting'?isWaiting(tk):tk.status===status);
        return (!query||haystack.includes(query))&&matches;
      }).sort((a,b)=>Number(isWaiting(b))-Number(isWaiting(a))||new Date(b.updated_at||b.created_at)-new Date(a.updated_at||a.created_at));
      target.innerHTML=filtered.length?filtered.map(card).join(''):'<div class="ticket-empty">'+esc(t('No messages match this view.'))+'</div>';
      const count=$('#ticketResultCount');if(count)count.textContent=t('{shown} of {total}',{shown:num(filtered.length),total:num(state.tickets.length)});
    }
    function quickReplyRow(item){return '<div class="quick-reply-item"><input name="qr_title" maxlength="60" placeholder="'+esc(t('Short name'))+'" value="'+esc(item?.title||'')+'"><textarea name="qr_text" rows="2" placeholder="'+esc(t('Reply text'))+'">'+esc(item?.text||'')+'</textarea><button type="button" class="btn small danger" data-remove-reply>'+esc(t('Remove'))+'</button></div>'}
    async function loadInbox(){
      const [r,q]=await Promise.all([api('/api/admin/tickets'),api('/api/admin/tickets/quick-replies').catch(()=>({quickReplies:[]}))]);
      state.tickets=Array.isArray(r.tickets)?r.tickets:[];
      const replies=Array.isArray(q.quickReplies)?q.quickReplies:[];
      const waiting=state.tickets.filter(isWaiting).length;
      const progress=state.tickets.filter(tk=>tk.status==='in_progress').length;
      const closed=state.tickets.filter(tk=>tk.status==='closed').length;
      $('#page').innerHTML=heading(t('Messages'),t('Support tickets sent from the website. Messages waiting for your reply are listed first.'))+
        '<div class="ticket-stats-grid">'+
          '<div class="ticket-stat ticket-stat-waiting"><span>'+esc(t('Waiting for reply'))+'</span><b>'+num(waiting)+'</b></div>'+
          '<div class="ticket-stat ticket-stat-progress"><span>'+esc(t('In progress'))+'</span><b>'+num(progress)+'</b></div>'+
          '<div class="ticket-stat"><span>'+esc(t('Closed'))+'</span><b>'+num(closed)+'</b></div>'+
          '<div class="ticket-stat"><span>'+esc(t('All messages'))+'</span><b>'+num(state.tickets.length)+'</b></div>'+
        '</div>'+
        '<section class="panel"><div class="ticket-inbox-toolbar">'+
          '<div class="ticket-search-wrap"><input id="ticketSearch" type="search" placeholder="'+esc(t('Search by number, name or message'))+'" autocomplete="off" aria-label="'+esc(t('Search messages'))+'"></div>'+
          '<select id="ticketStatusFilter" aria-label="'+esc(t('Filter messages'))+'"><option value="all">'+esc(t('All'))+'</option><option value="waiting">'+esc(t('Waiting for reply'))+'</option><option value="open">'+esc(t('Open'))+'</option><option value="in_progress">'+esc(t('In progress'))+'</option><option value="closed">'+esc(t('Closed'))+'</option></select>'+
        '</div><div class="ticket-list-heading"><b>'+esc(t('Conversations'))+'</b><span id="ticketResultCount"></span></div><div id="ticketCards" class="ticket-cards"></div>'+
        '<p class="hint">'+esc(t('Closed tickets are deleted automatically one day after they close.'))+'</p></section>'+
        '<section class="panel">'+panelHead(t('Quick replies'),t('Saved answers you can insert while replying to a ticket.'))+
          (canEditReplies()?'<form id="quickRepliesForm"><div id="quickReplyList">'+(replies.length?replies:[null]).map(quickReplyRow).join('')+'</div><div class="form-actions"><button type="button" class="btn" data-add-reply>'+esc(t('Add a reply'))+'</button><button class="btn primary" type="submit">'+esc(t('Save quick replies'))+'</button></div></form>'
          :(replies.length?replies.map(x=>'<div class="list-row"><div class="grow"><b>'+esc(x.title||'')+'</b><small>'+esc(x.text)+'</small></div></div>').join(''):empty(t('No quick replies yet'))))+
        '</section>';
      filterInbox();
      state.waiting=waiting;refreshWaiting();
      $('#quickRepliesForm')?.addEventListener('click',e=>{
        if(e.target.closest('[data-add-reply]')){$('#quickReplyList').insertAdjacentHTML('beforeend',quickReplyRow(null));$$('#quickReplyList input').pop()?.focus()}
        const remove=e.target.closest('[data-remove-reply]');if(remove)remove.closest('.quick-reply-item').remove();
      });
    }
    async function saveQuickReplies(e){
      const rows=$$('.quick-reply-item',e.target).map(row=>({title:row.querySelector('[name=qr_title]').value.trim(),text:row.querySelector('[name=qr_text]').value.trim()})).filter(x=>x.text);
      await api('/api/admin/tickets/quick-replies',{method:'PUT',body:json({quickReplies:rows})});
      toast(t('Quick replies saved'));
    }
    return {loadInbox,filterInbox,saveQuickReplies};
  };
})(window);
