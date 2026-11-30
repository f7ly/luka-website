/* LuKa Studio — Team: invite people and choose what each one can do. */
(function(root){
  root.LuKaStudioSections = root.LuKaStudioSections || Object.create(null);
  root.LuKaStudioSections.team = function(ctx){
    const {state,api,esc,date,statusBadge,heading,panelHead,num,kpi,table,empty,modal,field,selectField,json,closeModal,toast,t,$} = ctx;
    const isOwner=()=>(state.session?.role||'owner')==='owner';
    const ROLES=()=>[...(isOwner()?[['admin',t('Admin')]]:[]),['editor',t('Editor')],['analyst',t('Analyst')],['support',t('Support')]];
async function loadTeam(){
  if(!['owner','admin'].includes(state.session?.role))throw new Error(t('Only the owner or an admin can manage the team.'));
  const r=await api('/api/admin/team');state.members=r.members||[];
  const rows=state.members.map(x=>{const locked=!isOwner()&&(x.role==='admin'||Number(state.session?.member_id)===Number(x.id));return '<tr><td><span class="table-title">'+esc(x.full_name||x.email)+'</span><br><small class="muted" dir="ltr">'+esc(x.email)+'</small></td><td>'+statusBadge(x.role)+'</td><td>'+statusBadge(x.status)+'</td><td>'+date(x.last_seen_at)+'</td><td><div class="row-actions">'+(locked?'<span class="muted">'+esc(t('Owner only'))+'</span>':'<button class="btn small" data-action="edit-team" data-id="'+x.id+'">'+esc(t('Change access'))+'</button>'+(x.status==='suspended'||!isOwner()?'':'<button class="btn small danger" data-action="suspend-team" data-id="'+x.id+'">'+esc(t('Suspend'))+'</button>'))+'</div></td></tr>'});
  $('#page').innerHTML=heading(t('Team'),t('Invite people to help and give each one only the access they need. Every request is checked against their role.'),'<button class="btn primary" data-action="invite-team">'+esc(t('Invite someone'))+'</button>')+
  '<div class="grid kpis">'+kpi(t('Members'),num(state.members.length))+kpi(t('Active'),num(state.members.filter(x=>x.status==='active').length))+kpi(t('Invitation sent'),num(state.members.filter(x=>x.status==='invited').length))+kpi(t('Suspended'),num(state.members.filter(x=>x.status==='suspended').length))+'</div>'+
  (rows.length?table([t('Member'),t('Role'),t('Status'),t('Last active'),''],rows):empty(t('No team members yet'),t('Invite someone you trust.')))+
  '<section class="panel role-list">'+panelHead(t('What each role can do'))+
    [['Owner','Everything, including the team and maintenance mode.'],['Admin','Everything except changing other admins. Can turn maintenance on or off.'],['Editor','Catalog, release info, player library, files, website pages and campaigns. No messages.'],['Analyst','Can look at everything but cannot change anything.'],['Support','Messages only: reply and change ticket status.']].map(([r,d])=>'<div class="list-row"><div class="grow"><b>'+esc(t(r))+'</b><small>'+esc(t(d))+'</small></div></div>').join('')+
  '</section>';
}
function inviteTeamForm(){modal(t('Invite someone'),'<form id="teamInviteForm"><div class="form-grid">'+field(t('Name'),'full_name','')+field(t('Email'),'email','','email')+selectField(t('Role'),'role','editor',ROLES(),true)+'</div><div class="notice-banner">'+esc(t('They get an email with a link, choose a password, then sign in with their email.'))+'</div><div class="form-actions"><button type="button" class="btn" data-action="close-modal">'+esc(t('Cancel'))+'</button><button class="btn primary" type="submit">'+esc(t('Send invitation'))+'</button></div></form>')}
async function sendTeamInvite(e){const d=Object.fromEntries(new FormData(e.target));const r=await api('/api/admin/team/invite',{method:'POST',body:json(d)});closeModal();toast(t('Invitation sent to {email}',{email:r.email}));await loadTeam()}
function editTeamForm(member){modal(t('Change access'),'<form id="teamEditForm" data-id="'+member.id+'"><div class="field wide" style="margin-bottom:16px"><label>'+esc(t('Member'))+'</label><input value="'+esc((member.full_name?member.full_name+' · ':'')+member.email)+'" disabled></div><div class="form-grid">'+selectField(t('Role'),'role',member.role,ROLES())+selectField(t('Status'),'status',member.status,[['invited',t('Invitation sent')],['active',t('Active')],['suspended',t('Suspended')]])+'</div><p class="hint">'+esc(t('Changing the role or suspending signs them out right away.'))+'</p><div class="form-actions"><button type="button" class="btn" data-action="close-modal">'+esc(t('Cancel'))+'</button><button class="btn primary" type="submit">'+esc(t('Save'))+'</button></div></form>')}
async function saveTeamMember(e){const id=e.target.dataset.id,d=Object.fromEntries(new FormData(e.target));const member=state.members.find(x=>String(x.id)===String(id));d.full_name=member?.full_name||'';await api('/api/admin/team/'+id,{method:'PUT',body:json(d)});closeModal();toast(t('Access updated'));await loadTeam()}
    return {loadTeam,inviteTeamForm,sendTeamInvite,editTeamForm,saveTeamMember};
  };
})(window);
