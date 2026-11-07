(function(root){
  root.LuKaStudioSections = root.LuKaStudioSections || Object.create(null);
  root.LuKaStudioSections.inbox = function(ctx){
    const {state,$,api,esc,num,heading,empty,statusBadge} = ctx;
    const labels={open:'Open',in_progress:'In progress',closed:'Closed'};
    function time(value){
      if(!value)return '—';
      const d=new Date(value);
      if(Number.isNaN(d.getTime()))return '—';
      return d.toLocaleTimeString('en-US',{timeZone:'Asia/Riyadh',hour:'numeric',minute:'2-digit',hour12:true})+' · GMT+3';
    }
    function countReplies(ticket){
      try{const r=JSON.parse(ticket.user_replies||'[]');return Array.isArray(r)?r.length:0}catch{return 0}
    }
    function card(ticket){
      const id=String(ticket.id);
      const status=labels[ticket.status]||'Unknown';
      const preview=String(ticket.message||'').trim().slice(0,190);
      const replies=countReplies(ticket);
      const updated=ticket.updated_at||ticket.created_at;
      return '<article class="ticket-card ticket-card-'+esc(ticket.status)+'">'+
        '<div class="ticket-card-main">'+
          '<div class="ticket-card-top"><span class="ticket-number">TICKET #'+esc(id)+'</span>'+statusBadge(ticket.status)+'</div>'+
          '<h3>'+esc(ticket.subject||'General inquiry')+'</h3>'+
          '<div class="ticket-card-sender">'+esc(ticket.name||'Visitor')+' <span>·</span> '+time(updated)+'</div>'+
          '<p class="ticket-card-preview">'+esc(preview||'No message content')+'</p>'+
          '<div class="ticket-card-foot"><span>'+replies+' '+(replies===1?'reply':'replies')+'</span><span>Last activity '+time(updated)+'</span></div>'+
        '</div>'+
        '<a class="btn small primary ticket-open-link" href="/ticket.html?id='+encodeURIComponent(id)+'&admin=1">Open ticket <span aria-hidden="true">↗</span></a>'+
      '</article>';
    }
    function filterInbox(){
      const target=$('#ticketCards');
      if(!target)return;
      const query=String($('#ticketSearch')?.value||'').trim().toLowerCase();
      const status=String($('#ticketStatusFilter')?.value||'all');
      const filtered=state.tickets.filter(t=>{
        const haystack=[t.id,t.name,t.subject,t.message].join(' ').toLowerCase();
        return (!query||haystack.includes(query))&&(status==='all'||t.status===status);
      });
      target.innerHTML=filtered.length?filtered.map(card).join(''):'<div class="ticket-empty">No tickets match this view.</div>';
      const count=$('#ticketResultCount');if(count)count.textContent=filtered.length+' of '+state.tickets.length+' tickets';
    }
    async function loadInbox(){
      const r=await api('/api/admin/tickets');
      state.tickets=Array.isArray(r.tickets)?r.tickets:[];
      const open=state.tickets.filter(t=>t.status==='open').length;
      const progress=state.tickets.filter(t=>t.status==='in_progress').length;
      const closed=state.tickets.filter(t=>t.status==='closed').length;
      $('#page').innerHTML=heading('Support inbox','Every request opens in its full conversation page. Review, reply and update its status from one place.')+
        '<div class="ticket-stats-grid">'+
          '<div class="ticket-stat"><span>All tickets</span><b>'+num(state.tickets.length)+'</b></div>'+
          '<div class="ticket-stat ticket-stat-open"><span>Open</span><b>'+num(open)+'</b></div>'+
          '<div class="ticket-stat ticket-stat-progress"><span>In progress</span><b>'+num(progress)+'</b></div>'+
          '<div class="ticket-stat ticket-stat-closed"><span>Closed</span><b>'+num(closed)+'</b></div>'+
        '</div>'+
        '<section class="panel ticket-inbox-panel"><div class="ticket-inbox-toolbar">'+
          '<div class="ticket-search-wrap"><input id="ticketSearch" type="search" placeholder="Search by ticket number, visitor or message" autocomplete="off"></div>'+
          '<select id="ticketStatusFilter" aria-label="Filter tickets"><option value="all">All statuses</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="closed">Closed</option></select>'+
        '</div><div class="ticket-list-heading"><b>Conversations</b><span id="ticketResultCount"></span></div><div id="ticketCards" class="ticket-cards"></div></section>';
      filterInbox();
    }
    return {loadInbox,filterInbox};
  };
})(window);
