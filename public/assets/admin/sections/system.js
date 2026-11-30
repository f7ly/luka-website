/* LuKa Studio — System health: database, storage, sign-in and Worker checks. */
(function(root){'use strict';root.LuKaStudioSections=root.LuKaStudioSections||Object.create(null);root.LuKaStudioSections.system=function(ctx){
const {state,$,api,esc,num,heading,panelHead,kpi,empty,statusBadge,table,t}=ctx;
async function loadSystem(){
  const [d,h]=await Promise.all([api('/api/admin/diagnostics'),api('/api/health')]);state.diagnostics=d;
  const rows=Object.keys(d.checks||{}).map(k=>'<tr><td dir="ltr" style="text-align:start">'+esc(k)+'</td><td>'+statusBadge(d.checks[k]?'ready':'error')+'</td><td>'+((d.counts&&d.counts[k]!==null&&d.counts[k]!==undefined)?num(d.counts[k]):'—')+'</td></tr>');
  const ok=v=>v?t('Working'):t('Needs attention');
  $('#page').innerHTML=heading(t('System health'),t('Checks the database, file storage and sign-in setup. Run it again after changing settings in Cloudflare or Supabase.'),'<button class="btn" data-action="refresh">'+esc(t('Run checks again'))+'</button>')+
    '<div class="grid kpis">'+kpi(t('Website server'),ok(h.ok),'Cloudflare')+kpi(t('Database'),ok(h.databaseReady),'Supabase')+kpi(t('File storage'),ok(h.storageReady),'Supabase Storage')+kpi(t('Sign-in setup'),ok(h.authConfigured),t('Password and session secret'))+'</div>'+
    '<section class="panel">'+panelHead(t('Database tables'),t('Each table is checked and counted'),statusBadge(d.ok?'ready':'error'))+(rows.length?table([t('Table'),t('Status'),t('Rows')],rows):empty(t('No results returned')))+'</section>'+
    '<section class="panel">'+panelHead(t('Technical details'),t('Share this if someone is helping you fix a problem'))+'<pre>'+esc(JSON.stringify({ok:h.ok,databaseReady:h.databaseReady,storageReady:h.storageReady,authConfigured:h.authConfigured,bindings:h.bindings||{}},null,2))+'</pre></section>';
}
return {loadSystem};};})(window);
