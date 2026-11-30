/* LuKa Studio — Links: every social and streaming address in one place.
 * Used by the streaming buttons, the YouTube section and the profile card. */
(function(root){'use strict';root.LuKaStudioSections=root.LuKaStudioSections||Object.create(null);root.LuKaStudioSections.links=function(ctx){
const {state,$,api,json,esc,toast,heading,panelHead,textarea,t}=ctx;
const PLATFORMS=[['instagram','Instagram','IG'],['x','X','X'],['youtube','YouTube','YT'],['spotify','Spotify','SP'],['apple_music','Apple Music','AM']];
const readConfig=()=>{try{const c=JSON.parse(state.settings.profile_config||'{}');return c&&typeof c==='object'?c:{}}catch{return {}}};

async function loadLinks(){
  const r=await api('/api/admin/settings');state.settings=r.settings||{};const s=state.settings;
  const cfg=readConfig();const buttons=(Array.isArray(cfg.links)?cfg.links:[]).map(x=>(x.label||'Link')+' | '+(x.url||'')).join('\n');
  $('#page').innerHTML=heading(t('Links'),t('Your official social and streaming addresses. The website uses them for its buttons, the YouTube section and the profile card.'),'<button class="btn" data-action="preview-site">'+esc(t('Preview'))+'</button>')+
    '<form id="linksForm"><section class="panel">'+panelHead(t('Official accounts'),t('Paste the full address of each profile'))+'<div class="form-grid">'+
      PLATFORMS.map(([key,label,short])=>'<div class="field"><label for="f_'+key+'">'+esc(label)+'</label><div class="link-field"><span class="link-icon" aria-hidden="true">'+short+'</span><input id="f_'+key+'" name="'+key+'" type="url" dir="ltr" value="'+esc(s[key]||'')+'" placeholder="https://"></div></div>').join('')+
    '</div></section><section class="panel">'+panelHead(t('Buttons on the profile card'),t('Optional. When empty, the card shows the official accounts above.'))+
      '<div class="form-grid">'+textarea(t('One button per line: Name | address'),'profile_links',buttons,true,'Instagram | https://instagram.com/…')+'</div>'+
    '</section><div class="form-actions"><button class="btn primary" type="submit">'+esc(t('Save links'))+'</button></div></form>';
  state.previewDraft=()=>collect($('#linksForm'));
}
function parseButtons(text){return String(text||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{const p=line.split('|');return {label:(p.shift()||'Link').trim().slice(0,40),url:p.join('|').trim()}}).filter(x=>{try{return new URL(x.url).protocol==='https:'}catch{return false}}).slice(0,12)}
function collect(form){
  const d=Object.fromEntries(new FormData(form));const values={};
  PLATFORMS.forEach(([key])=>{values[key]=String(d[key]||'').trim()});
  values.profile_config=JSON.stringify({...readConfig(),links:parseButtons(d.profile_links)});
  return values;
}
async function saveLinks(e){
  const form=e.target;const values=collect(form);
  for(const [key,label] of PLATFORMS){const v=values[key];if(v){try{if(new URL(v).protocol!=='https:')throw 0}catch{throw new Error(t('{name}: use an address that starts with https://',{name:label}))}}}
  await api('/api/admin/settings',{method:'PUT',body:json(values)});toast(t('Links saved'));await loadLinks();
}
return {loadLinks,saveLinks};};})(window);
