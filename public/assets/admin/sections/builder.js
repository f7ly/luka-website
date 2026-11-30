/* LuKa Studio — Homepage: maintenance mode, homepage texts and which sections show.
 * Artist card → "Artist profile". Social and streaming addresses → "Links". */
(function(root){'use strict';root.LuKaStudioSections=root.LuKaStudioSections||Object.create(null);root.LuKaStudioSections.builder=function(ctx){
const {state,$,$$,api,json,esc,toast,heading,panelHead,field,textarea,switchRow,t,canManageSite}=ctx;

const SECTIONS=[['music_enabled','Music','Latest release, player and catalog'],['youtube_enabled','YouTube','Your latest videos'],['spotify_enabled','Spotify button','In the “Stream on your platform” section'],['apple_music_enabled','Apple Music button','In the “Stream on your platform” section'],['support_enabled','Support form','Lets visitors open a ticket']];
// A section is shown unless it was explicitly switched off.
// The website's built-in wording, shown as placeholders so empty fields still make sense.
const DEFAULTS={hero_title_1:'LuKa',hero_title_2:'World.',hero_subtitle:'Artist',hero_btn:'Explore',hero_desc:'Let LuKa! take care of you',music_section_title:'Latest Release',music_title:'Experience the newest frequencies',music_desc:'Every track is a different place. Step inside the sound and discover the world of LuKa.',music_link_text:'Listen on streaming platforms ↗',visuals_title:'Not just what you hear.',youtube_title:'The channel',streaming_title:'Stream on your platform.',spotify_desc:'Stream all releases',apple_music_desc:'Latest releases & singles',support_title:'How can I help you?',support_desc:'Send your message and the support team will get back to you.',footer_text:'© 2026 LuKa All Rights Reserved.'};
const isOn=value=>!['false','0'].includes(String(value??''));

async function loadBuilder(){
  const r=await api('/api/admin/settings');state.settings=r.settings||{};const s=state.settings;
  const maintenance=String(s.maintenance_mode||'on')!=='off';
  const manage=canManageSite();
  const maintenanceCard='<div class="maintenance-card'+(maintenance?' is-on':'')+'"><div class="grow"><b>'+esc(maintenance?t('Maintenance is on'):t('The website is live'))+'</b><small>'+esc(maintenance?t('Visitors see the maintenance screen. You still see the full site while signed in as the owner.'):t('Everyone can see the full website.'))+'</small></div>'+
    (manage?(maintenance?'<button class="btn primary" data-action="maintenance-off">'+esc(t('Open the website'))+'</button>':'<button class="btn" data-action="maintenance-on">'+esc(t('Turn maintenance on'))+'</button>'):'<span class="muted">'+esc(t('Only the owner or an admin can change this.'))+'</span>')+'</div>';
  const withPlaceholder=(html,key)=>DEFAULTS[key]?html.replace(/(<(?:input|textarea) )/,'$1placeholder="'+esc(DEFAULTS[key])+'" '):html;
  const text=(label,key,area)=>withPlaceholder(area?textarea(t(label),key,s[key]||'',true):field(t(label),key,s[key]||''),key);
  const group=title=>'<h4 class="form-section-title">'+esc(t(title))+'</h4>';
  $('#page').innerHTML=heading(t('Homepage'),t('Change the words on your homepage and choose which sections appear. Preview before you save.'),'<button class="btn" data-action="preview-site">'+esc(t('Preview'))+'</button><button class="btn primary" type="submit" form="builderForm">'+esc(t('Save homepage'))+'</button>')+
    maintenanceCard+
    '<form id="builderForm"><div class="grid two" style="align-items:start"><section class="panel">'+panelHead(t('Homepage text'),t('Leave a field empty to keep the current wording on the site.'))+'<div class="form-grid">'+
      group('Top of the page')+text('Title, first line','hero_title_1')+text('Title, second line','hero_title_2')+text('Small line above the title','hero_subtitle')+text('Button text','hero_btn')+text('Introduction','hero_desc',true)+
      group('Music')+text('Section title','music_section_title')+text('Heading','music_title')+text('Description','music_desc',true)+text('Link text','music_link_text')+field(t('Link address'),'music_link_url',s.music_link_url||'','url',false,'https://')+
      group('Visuals')+text('Section title','visuals_title')+text('Description','visuals_desc',true)+
      group('YouTube')+text('Section title','youtube_title')+text('Description','youtube_desc',true)+
      group('Streaming')+text('Section title','streaming_title')+text('Description','streaming_desc',true)+text('Spotify button text','spotify_desc')+text('Apple Music button text','apple_music_desc')+
      group('Support')+text('Heading','support_title')+text('Description','support_desc',true)+
      group('Bottom of the page')+text('Footer text','footer_text',true)+
    '</div></section><section class="panel">'+panelHead(t('Sections on the homepage'),t('Switch a section off to hide it from visitors.'))+
      '<div id="sectionSwitches">'+SECTIONS.map(([key,title,desc])=>switchRow(key,t(title),t(desc),isOn(s[key]))).join('')+'</div>'+
    '</section></div><div class="form-actions"><button class="btn" type="button" data-action="preview-site">'+esc(t('Preview'))+'</button><button class="btn primary" type="submit">'+esc(t('Save homepage'))+'</button></div></form>';
  state.previewDraft=collect;
}
function collect(){
  const form=$('#builderForm');if(!form)return {};
  const values=Object.fromEntries(new FormData(form));
  SECTIONS.forEach(([key])=>{values[key]=form.elements[key]?.checked?'true':'false'});
  // Empty fields mean "keep the site's built-in wording", so they are not previewed.
  Object.keys(values).forEach(key=>{if(values[key]==='')delete values[key]});
  return values;
}
async function saveBuilder(e){
  const form=e.target;const values=Object.fromEntries(new FormData(form));
  SECTIONS.forEach(([key])=>{values[key]=form.elements[key]?.checked?'true':'false'});
  await api('/api/admin/settings',{method:'PUT',body:json(values)});
  toast(t('Homepage saved'));await loadBuilder();
}
return {loadBuilder,saveBuilder};};})(window);
