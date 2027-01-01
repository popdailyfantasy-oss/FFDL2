(function(){
'use strict';
const counts={0:1,2:2,4:3,6:1,23:1,20:12,21:2},names={0:'QB',2:'RB',4:'WR',6:'TE',23:'FLEX',20:'Bench',21:'IR'},order=[0,2,4,6,23,20,21];
const usable=x=>!x.stale||['preserved','source_changed'].includes(x.reconciliation);
const eligible=(p,slot)=>slot===20||(slot===21&&p.irAllowed===true&&['O','OUT','IR','INJURY_RESERVE','INJURED_RESERVE','INJURY RESERVE','INJURED RESERVE'].includes(String(p.injury||'').trim().toUpperCase()))||(slot===0&&p.position==='QB')||(slot===2&&p.position==='RB')||(slot===4&&p.position==='WR')||(slot===6&&p.position==='TE')||(slot===23&&['RB','WR','TE'].includes(p.position));
function validate(players,slots,previous=[]){
 if(!Array.isArray(players)||!Array.isArray(slots)||players.length!==slots.length)return false;
 const map=new Map(players.map(p=>[p.id,p])),seen=new Set(),usage={};
 return slots.every(s=>{const p=map.get(s.id);if(!p||seen.has(s.id)||!Number.isInteger(s.slot)||!Object.hasOwn(counts,s.slot)||(!eligible(p,s.slot)&&!(s.slot===21&&previous.some(x=>x.id===s.id&&x.slot===21))))return false;seen.add(s.id);usage[s.slot]=(usage[s.slot]||0)+1;return usage[s.slot]<=counts[s.slot]});
}
function move(players,slots,id,to,swap=null){
 const a=slots.find(s=>s.id===id);if(!a)return null;
 const next=slots.map(s=>({...s}));next.find(s=>s.id===id).slot=to;
 if(swap!==null){if(swap===id||!slots.some(s=>s.id===swap&&s.slot===to))return null;next.find(s=>s.id===swap).slot=a.slot}
 return validate(players,next,slots)?next:null;
}
const signature=s=>JSON.stringify(s.slice().sort((a,b)=>a.id-b.id).map(x=>[x.id,x.slot]));
if(typeof module==='object'&&module.exports){module.exports={counts,eligible,validate,move,signature};return}
const $=id=>document.getElementById(id),node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=String(text);if(cls)n.className=cls;return n};
const option=(v,t)=>{const o=node('option',t);o.value=String(v);return o};
const money=x=>typeof x==='number'?'$'+x.toFixed(2):'—',pts=x=>typeof x==='number'?x.toFixed(2):'—';
let client,d=null,draft=[],busy=false,loading=false,queued=false,epoch=0,channel=null,connected=false,lastLoad=0,backoff=0,staleRemote=false,requested=null;
const q=new URLSearchParams(location.search).get('team');if(q&&/^([1-9]|1[0-2])$/.test(q))requested=Number(q);
const dirty=()=>!!d&&signature(draft)!==signature(d.slots);
const notify=(text,kind='')=>{$('feedback').textContent=text;$('feedback').className=kind};
function connection(){ $('connection').textContent=connected?'Realtime connected · fallback checks enabled':'Periodic refresh · check now with Refresh';}
function gate(msg){epoch++;d=null;draft=[];staleRemote=false;$('app').hidden=true;$('gate').hidden=false;$('gate-msg').textContent=msg;for(const id of ['starters','bench','ir','teams'])$(id).replaceChildren();if(channel&&client){client.removeChannel(channel);channel=null;connected=false}}
function setButtons(){
 const editable=d?.canEdit===true&&usable(d)&&!staleRemote&&!busy;
 $('save').disabled=!editable||!dirty()||!validate(d.players,draft,d.slots);
 $('reset').disabled=!d?.canEdit||busy||staleRemote;
 $('undo').disabled=!dirty()||busy;
 $('refresh').disabled=busy||loading;$('teams').disabled=busy||loading;
}
function playerRow(slot,p){
 const row=node('div',null,p?'player':'player empty');row.append(node('span',names[slot],'slot'));
 if(!p){row.append(node('span','Empty'));return row}
 const info=node('div');info.append(node('strong',p.name),node('small',p.position+' · '+money(p.salary)+' · '+p.years+' yr · '+(p.injury||'—')),node('small','ESPN '+names[p.officialSlot]+' · Pts '+pts(p.points)+' · Proj '+pts(p.projection)));if(slot===21&&!eligible(p,21))info.append(node('small','No longer IR eligible · move out'));row.append(info);
 if(d.canEdit&&usable(d)&&!staleRemote){
  const s=node('select');s.setAttribute('aria-label','Move '+p.name);s.append(option('', 'Move / swap…'));
  for(const to of order){if(to===slot||!eligible(p,to))continue;const dest=draft.filter(x=>x.slot===to);
   if(dest.length<counts[to]&&move(d.players,draft,p.id,to))s.append(option(to+':','Move to '+names[to]));
   for(const target of dest){const other=d.players.find(x=>x.id===target.id);if(other&&move(d.players,draft,p.id,to,target.id))s.append(option(to+':'+target.id,'Swap with '+other.name+' ('+names[to]+')'))}
  }
  s.disabled=busy||s.options.length===1;s.onchange=()=>{if(!s.value)return;const [to,swap]=s.value.split(':');const next=move(d.players,draft,p.id,Number(to),swap?Number(swap):null);if(next){draft=next;render()}else notify('That change would violate a lineup rule.','error')};row.append(s)
 }
 return row;
}
function render(){
 if(!d)return;
 $('team-title').textContent=d.teams.find(t=>t.id===d.team)?.name||'Franchise '+d.team;
 $('lineup-info').textContent='Week '+d.week+' · ESPN release #'+d.releaseId+' · '+(d.canEdit?'Your franchise':'Read-only opposing franchise');
 $('saved-label').textContent=staleRemote?'Another update is available':dirty()?'Unsaved changes':d.reconciliation==='preserved'?'Saved lineup reconciled':d.reconciliation==='source_changed'?'Roster changed · source lineup':d.stale?'Saved lineup needs reset':d.saved?'Saved rehearsal · revision '+d.revision:'ESPN snapshot · no rehearsal saved';
 connection();
 const ir=d.irOptimization;
 if($('ir-policy'))$('ir-policy').textContent=ir?'Automatic IR: highest eligible bench/IR salaries; starters never moved. '+(Number.isFinite(ir.irSalary)?'Eligible IR slot salary '+money(ir.irSalary)+'. ':'')+(Number.isFinite(ir.sheetRelief)?'Official sheet relief '+money(ir.sheetRelief)+'. ':'')+(ir.warning||'')+(ir.changes?.length?' · '+ir.changes.map(x=>x.name+' → '+names[x.to]).join(', '):''):'';
 $('warnings').hidden=!(d.stale||staleRemote||['preserved','source_changed'].includes(d.reconciliation));$('warnings').textContent=staleRemote?'A newer lineup or roster is available. Discard unsaved edits and refresh before continuing.':d.reconciliation==='preserved'?'Saved lineup retained after the latest source update. Continue editing.':d.reconciliation==='source_changed'?'Roster or positions changed; the latest ESPN slots are shown. Review them before saving.':d.stale?'Reconciliation unavailable; refresh after installing V18.1 or reset to ESPN.':'';
 const pmap=new Map(d.players.map(p=>[p.id,p]));
 for(const id of ['starters','bench','ir'])$(id).replaceChildren();
 for(const slot of order){const container=$(slot===20?'bench':slot===21?'ir':'starters'),ps=draft.filter(x=>x.slot===slot).map(x=>pmap.get(x.id)).filter(Boolean);
 for(const p of ps)container.append(playerRow(slot,p));for(let i=ps.length;i<counts[slot];i++)container.append(playerRow(slot,null))}
 $('starter-count').textContent=draft.filter(x=>![20,21].includes(x.slot)).length+' / 8';$('bench-count').textContent=draft.filter(x=>x.slot===20).length+' / 12';$('ir-count').textContent=draft.filter(x=>x.slot===21).length+' / 2';
 setButtons();
}
function isRate(e){return e?.status===429||['over_request_rate_limit','over_email_send_rate_limit','429'].includes(e?.code)||/rate limit|error 1015|too many requests/i.test(String(e?.message||''))}
function subscribe(){
 if(channel||!client?.channel)return;
 try{channel=client.channel('de-v176-rehearsal-signals').on('postgres_changes',{event:'*',schema:'public',table:'de_v176_lineup_signals'},event=>{
  if(!document.hidden&&d&&event.new?.franchise_id===d.team)load(false);
 }).subscribe(state=>{connected=state==='SUBSCRIBED';if(d)connection()})}catch{connected=false}
}
async function load(force=false){
 if(window.DEAuthGuard?.remaining()>0){if(d)notify(window.DEAuthGuard.message(),'error');else gate(window.DEAuthGuard.message());return}
 if(!client||Date.now()<backoff){if(force)notify('Temporary rate limit. Wait before retrying.','error');return}
 if(loading||busy){queued=true;return}
 if(!force&&Date.now()-lastLoad<1800){queued=true;setTimeout(()=>{if(queued&&!busy&&!loading){queued=false;load(false)}},1900);return}
 loading=true;lastLoad=Date.now();const tick=++epoch;if(d)setButtons();
 try{
  const {data:{session}={},error}=await client.auth.getSession();if(tick!==epoch)return;
  if(error||!session){if(isRate(error))throw error;gate('Please sign in to Dynasty Elite on this device.');return}
  const result=await client.rpc('de_v176_lineup',{p_team:requested});if(tick!==epoch)return;
  if(result.error){if(isRate(result.error))throw result.error;gate(result.error.code==='42501'?'Active league membership required.':'Lineup manager unavailable. Check V17.6 database installation.');return}
  const next=result.data;if(!next||!Array.isArray(next.players)||!Array.isArray(next.slots)||!Array.isArray(next.teams)){gate('Invalid lineup response. Refresh later.');return}
  if(d&&dirty()&&!force){
   if(next.revision!==d.revision||next.rosterToken!==d.rosterToken||next.week!==d.week){staleRemote=true;render()}return;
  }
  d=next;requested=d.team;draft=d.slots.map(s=>({...s}));staleRemote=false;
  $('teams').replaceChildren(...d.teams.map(t=>option(t.id,t.name+(t.id===d.ownTeam?' (My Team)':''))));$('teams').value=String(d.team);
  $('gate').hidden=true;$('app').hidden=false;render();subscribe();
 }catch(e){if(tick!==epoch)return;if(isRate(e)){backoff=Date.now()+120000;if(d)notify('Rate limited. Automatic requests paused for two minutes.','error');else gate('Rate limited. Wait at least two minutes before reopening.')}else if(d)notify('Could not refresh. Existing rehearsal retained on screen.','error');else gate('Connection unavailable. Try again later.')}
 finally{loading=false;if(d)setButtons();if(queued&&!busy){queued=false;setTimeout(()=>load(false),1900)}}
}
async function save(action){
 if(!d?.canEdit||busy||staleRemote||Date.now()<backoff||action==='save'&&(!usable(d)||!dirty()||!validate(d.players,draft,d.slots)))return;
 if(!window.confirm(action==='reset'?'Reset the saved rehearsal to the latest ESPN snapshot? This does not change ESPN.':'Save this rehearsal lineup? IR slots will automatically optimize. Official ESPN scoring and roster will not change.'))return;
 busy=true;const tick=++epoch;render();
 try{
  const result=await client.rpc('de_v176_save_lineup',{p_team:d.team,p_week:d.week,p_revision:d.revision,p_token:d.rosterToken,p_slots:action==='save'?draft:null,p_action:action});
  if(tick!==epoch)return;
  if(result.error){if(isRate(result.error)){backoff=Date.now()+120000;notify('Rate limited. Wait before retrying.','error')}else if(result.error.code==='42501'){gate('Your edit access is no longer active.')}else{notify(result.error.message||'Save rejected. Refresh before retrying.','error');staleRemote=/refresh|stale|changed/i.test(result.error.message||'');}return}
  d=result.data;draft=d.slots.map(s=>({...s}));staleRemote=false;notify('Saved to Dynasty Elite immediately. ESPN was not changed.'+(d.automaticMoves?.length?' Automatic IR: '+d.automaticMoves.map(x=>x.name+' → '+names[x.to]).join(', '):''),'good');
 }catch{if(tick===epoch){staleRemote=true;notify('Save could not be confirmed. Refresh before retrying.','error')}}
 finally{busy=false;if(d)render();if(queued){queued=false;setTimeout(()=>load(false),1900)}}
}
$('save').onclick=()=>save('save');$('reset').onclick=()=>save('reset');$('undo').onclick=()=>{if(d){draft=d.slots.map(s=>({...s}));render();if(staleRemote)load(true)}};
$('refresh').onclick=()=>{if(!dirty()||confirm('Discard unsaved edits and refresh?'))load(true)};
$('teams').onchange=()=>{const next=Number($('teams').value);if(dirty()&&!confirm('Discard unsaved edits and switch teams?')){$('teams').value=String(d.team);return}requested=next;load(true)};
$('logout').onclick=async()=>{if(dirty()&&!confirm('Discard unsaved edits and sign out?'))return;gate('Signing out…');try{const r=await client.auth.signOut({scope:'local'});gate(r.error?'Sign-out could not be confirmed. Retry signing out before leaving this device.':'Signed out.')}catch{gate('Sign-out could not be confirmed. Retry signing out before leaving this device.')}};
function theme(v){document.documentElement.dataset.theme=v;$('theme').textContent=v==='light'?'Dark mode':'Light mode';try{localStorage.setItem('de176-theme',v)}catch{}}
try{theme(localStorage.getItem('de176-theme')||'dark')}catch{theme('dark')}$('theme').onclick=()=>theme(document.documentElement.dataset.theme==='light'?'dark':'light');
try{
 const c=window.DYNASTY_AUTH_CONFIG,u=new URL(c.url);
 if(location.protocol!=='https:'||u.protocol!=='https:'||!/^[a-z0-9-]+\.supabase\.co$/.test(u.hostname)||u.pathname!=='/'||u.search||u.hash||u.port||u.username||u.password||!/^sb_publishable_[A-Za-z0-9_-]{12,}$/.test(c.publishableKey))throw Error();
 client=window.DESession.create(u.origin,c.publishableKey,{});
 client.auth.onAuthStateChange(event=>setTimeout(()=>{if(event==='SIGNED_OUT')gate('Signed out.');else if(event==='TOKEN_REFRESHED'&&!document.hidden&&d)load(false)},0));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&d&&Date.now()-lastLoad>30000)load(false)});
 setInterval(()=>{if(!document.hidden&&d)load(false)},60000);load(true);
}catch{gate('Connection not configured. Verify existing auth-pilot/config.js.')}
})();
