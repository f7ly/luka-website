/* LuKa Studio — Activity log: every change made in the studio, newest first. */
(function(root){'use strict';root.LuKaStudioSections=root.LuKaStudioSections||Object.create(null);root.LuKaStudioSections.activity=function(ctx){
const {state,$,api,esc,dateTime,heading,empty,statusBadge,table,t}=ctx;
async function loadActivity(){
  const r=await api('/api/admin/activity?limit=100');state.activity=r.activity||[];
  const rows=state.activity.map(x=>'<tr><td>'+esc(dateTime(x.created_at))+'</td><td>'+statusBadge(x.action==='invited'?'invited_action':x.action)+'</td><td>'+esc(x.detail)+'</td></tr>');
  $('#page').innerHTML=heading(t('Activity log'),t('Every change made in the studio, newest first. The last 100 changes are shown.'))+
    (rows.length?table([t('When'),t('Action'),t('What changed')],rows):empty(t('Nothing recorded yet'),t('Changes you make appear here.')));
}
return {loadActivity};};})(window);
