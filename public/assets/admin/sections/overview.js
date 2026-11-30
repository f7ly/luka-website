/* LuKa Studio, Overview: what needs attention today, then the big picture. */
(function(root){'use strict';root.LuKaStudioSections=root.LuKaStudioSections||Object.create(null);root.LuKaStudioSections.overview=function(ctx){
const {state,$,api,esc,num,date,heading,panelHead,kpi,empty,statusBadge,t,isWaiting}=ctx;

async function loadOverview(){
  const results=await Promise.allSettled([api('/api/admin/content'),api('/api/admin/analytics?range=30'),api('/api/admin/metrics?range=30&metric=plays'),api('/api/admin/tickets'),api('/api/admin/diagnostics'),api('/api/admin/campaigns'),api('/api/admin/settings')]);
  const get=i=>results[i].status==='fulfilled'?results[i].value:{};
  const c=get(0),a=get(1),m=get(2),tk=get(3),d=get(4),cp=get(5),st=get(6);
  state.content=c.content||[];state.analytics=a;state.metrics=m.metrics||[];state.tickets=tk.tickets||[];state.diagnostics=d;state.campaigns=cp.campaigns||[];
  const plays=state.metrics.reduce((n,x)=>n+Number(x.value||0),0);
  const published=state.content.filter(x=>Number(x.published)===1).length;
  const drafts=state.content.length-published;
  const waiting=state.tickets.filter(isWaiting).length;
  const maintenance=String(st.settings?.maintenance_mode||'on')!=='off';
  const failed=results.filter(x=>x.status==='rejected').length;

  const today='<div class="today-strip">'+
    '<button class="today-item'+(waiting?' is-alert':'')+'" data-go="inbox"><strong>'+num(waiting)+'</strong><span><b>'+esc(t('Messages waiting'))+'</b><small>'+esc(waiting?t('Visitors are waiting for your reply'):t('Every message has a reply'))+'</small></span></button>'+
    '<button class="today-item'+(drafts?' is-warn':'')+'" data-go="catalog"><strong>'+num(drafts)+'</strong><span><b>'+esc(t('Drafts'))+'</b><small>'+esc(drafts?t('Saved but not on the website yet'):t('Everything in the catalog is published'))+'</small></span></button>'+
    '<button class="today-item'+(maintenance?' is-warn':'')+'" data-go="builder"><strong>'+(maintenance?'●':'✓')+'</strong><span><b>'+esc(maintenance?t('Maintenance on'):t('Website is live'))+'</b><small>'+esc(maintenance?t('Visitors see the maintenance screen'):t('Visitors see the full website'))+'</small></span></button>'+
  '</div>';

  const hour=Number(new Date().toLocaleString('en-US',{timeZone:'Asia/Riyadh',hour:'numeric',hour12:false}));
  const greeting=t(hour>=4&&hour<12?'Good morning, {name}':'Good evening, {name}',{name:st.settings?.artist_name||'LuKa'});
  $('#page').innerHTML=heading(greeting,t('What needs your attention, and how the website is doing.'),'<button class="btn" data-action="refresh">'+esc(t('Refresh'))+'</button><button class="btn primary" data-action="new-release">'+esc(t('Add release'))+'</button>')+
    (failed?'<div class="notice-banner">'+esc(t('{n} sources could not load. The rest of the page is up to date.',{n:failed}))+'</div>':'')+
    today+
    '<div class="grid kpis">'+kpi(t('Visits in the last 30 days'),num(a.periodVisits),t('{n} the 30 days before',{n:num(a.previousPeriodVisits)}))+kpi(t('All-time visits'),num(a.totalVisits),t('Counted without storing who visited'))+kpi(t('On the website'),num(published),t('{n} items in the catalog',{n:num(state.content.length)}))+kpi(t('Imported plays'),num(plays),t('From the reports you imported'))+'</div>'+
    '<div class="grid two"><section class="panel">'+panelHead(t('Website visits'),t('Last 30 days'))+bars(a.daily||[])+'</section>'+
    '<section class="panel">'+panelHead(t('System health'),t('Database, storage and sign-in'),'<button class="btn small" data-go="system">'+esc(t('Details'))+'</button>')+healthSummary(d)+'</section>'+
    '<section class="panel">'+panelHead(t('Latest in the catalog'),'','<button class="btn small" data-go="catalog">'+esc(t('Open catalog'))+'</button>')+
      (state.content.slice(0,5).map(x=>'<div class="list-row">'+(x.artwork_url?'<img src="'+esc(x.artwork_url)+'" alt="" class="art-thumb">':'<div class="art-thumb">L</div>')+'<div class="grow"><b>'+esc(x.title)+'</b><small>'+esc(x.kind==='visual'?t('Visual'):t('Release'))+' · '+date(x.created_at)+'</small></div>'+statusBadge(Number(x.published)?'published':'draft')+'</div>').join('')||empty(t('The catalog is empty'),t('Add your first release or visual.')))+'</section>'+
    '<section class="panel">'+panelHead(t('Campaigns'),'','<button class="btn small" data-go="campaigns">'+esc(t('Open campaigns'))+'</button>')+
      (state.campaigns.slice(0,5).map(x=>'<div class="list-row"><div class="grow"><b>'+esc(x.title)+'</b><small>'+(x.start_date?date(x.start_date):esc(t('No start date')))+'</small></div>'+statusBadge(x.status)+'</div>').join('')||empty(t('No campaigns yet'),t('Plan one around your next release.')))+'</section></div>';
}
function bars(rows){if(!rows.length)return empty(t('No visits yet'),t('The chart fills in as people visit the website.'));const max=Math.max(1,...rows.map(x=>Number(x.visits||0)));return '<div class="chart-bars" role="img" aria-label="'+esc(t('Daily visits chart'))+'">'+rows.slice(-30).map(x=>'<div class="chart-bar" style="height:'+Math.max(3,Number(x.visits||0)/max*100)+'%"><span>'+esc(String(x.visit_date||'').slice(5))+' · '+num(x.visits)+'</span></div>').join('')+'</div><div class="chart-legend"><span><i></i>'+esc(t('Visits per day'))+'</span><span>'+esc(t('Hover a bar for the exact number'))+'</span></div>'}
function healthSummary(d){if(!d||!d.checks)return empty(t('Health check unavailable'),t('Open System health to run it again.'));const keys=Object.keys(d.checks);const broken=keys.filter(k=>!d.checks[k]);if(!broken.length)return '<div class="list-row"><div class="grow"><b>'+esc(t('Everything is working'))+'</b><small>'+esc(t('{n} checks passed',{n:keys.length}))+'</small></div>'+statusBadge('ready')+'</div>';return broken.slice(0,6).map(k=>'<div class="list-row"><div class="grow"><b>'+esc(k.replaceAll('_',' '))+'</b><small>'+esc(t('This check failed'))+'</small></div>'+statusBadge('error')+'</div>').join('')}
return {loadOverview};};})(window);
