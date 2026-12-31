(function(){
'use strict';
const $=id=>document.getElementById(id);
const phases={in_season:'In-season',season_review:'Season-end review',rookie_draft:'Rookie draft',rfa:'RFA',ufa:'UFA',preseason:'Preseason compliance'};
const money=x=>x==null?'—':'$'+Number(x).toFixed(2),when=x=>x?new Date(x).toLocaleString():'—';
const same=(a,b)=>!!a&&!!b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);
function compliance(t){
 const players=t.players||[],s=t.cap||{},counts=[2,3,4].map(y=>players.filter(p=>p.years===y).length);
 const issues=[];if(s.available==null)issues.push('Cap unavailable');else if(Number(s.available)<0)issues.push('Over cap');
 if(players.length<18)issues.push('Below 18');if(players.length>22)issues.push('Above 22');
 const next=[];if(counts[0]>5||counts[1]>3||counts[2]>2)next.push('MYC count exceeds entry limit');
 return {count:players.length,counts,issues,next};
}
if(typeof module!=='undefined'){module.exports={same,compliance};return}
const node=(tag,str,cls)=>{const n=document.createElement(tag);if(str!==undefined)n.textContent=String(str);if(cls)n.className=cls;return n};
const set=(el,...kids)=>el.replaceChildren(...kids);
function table(headers,rows){const wrap=node('div',undefined,'scroll'),t=node('table'),thead=node('thead'),tr=node('tr');headers.forEach(x=>tr.append(node('th',x)));thead.append(tr);t.append(thead);const body=node('tbody');rows.forEach(r=>{const tr=node('tr');r.forEach(x=>tr.append(node('td',x??'—')));body.append(tr)});t.append(body);wrap.append(t);return wrap}
function panel(title,...children){const p=node('div',undefined,'panel');p.append(node('h3',title),...children);return p}
function button(label,fn,disabled=false){const b=node('button',label);b.type='button';b.disabled=disabled;b.onclick=fn;return b}
const tile=(title,value,detail)=>{const n=node('div',undefined,'tile');n.append(node('span',title,'muted'),node('strong',value),node('small',detail,'muted'));return n};
let client=null,d=null,busy=false,epoch=0,active='overview';
const name=id=>d?.dashboard?.roster?.teams?.find(x=>x.id===id)?.name||d?.members?.franchises?.find(x=>x.id===id)?.name||'Team '+id;
const teams=()=>d?.dashboard?.roster?.teams||[];
const status=(msg,error=false)=>{$('message').textContent=msg;$('message').className=error?'error':'good'};
function gate(msg){epoch++;d=null;$('center').hidden=true;$('gate').hidden=false;$('gate-msg').textContent=msg;for(const id of ['overview','owners','audit','queue-list','franchise','target','owner','rule-list'])$(id).replaceChildren();$('correction-form').reset();$('controls-form').reset();$('current').textContent='';$('signed-in').textContent='';$('message').textContent=''}
function opts(el,items,prefer){set(el,...items.map(([id,label])=>{const o=node('option',label);o.value=String(id);return o}));if(items.some(x=>String(x[0])===String(prefer)))el.value=String(prefer)}
function view(v){active=v;for(const s of document.querySelectorAll('.view'))s.hidden=s.id!==v;for(const b of document.querySelectorAll('[data-view]'))b.setAttribute('aria-current',b.dataset.view===v?'page':'false')}
for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>view(b.dataset.view);
function targetList(){
 const t=teams().find(x=>String(x.id)===$('franchise').value),kind=$('kind').value;
 const items=kind==='contract'?(t?.players||[]).slice().sort((a,b)=>a.name.localeCompare(b.name)).map(p=>[p.id,p.name+' · '+p.position]):(t?.picks||[]).map(p=>[[p.year,p.round,p.originalId].join(':'),p.year+' Round '+p.round+' · '+name(p.originalId)]);
 opts($('target'),items,$('target').value);targetSelected();
}
function targetSelected(){
 const t=teams().find(x=>String(x.id)===$('franchise').value),kind=$('kind').value,key=$('target').value;
 const selected=kind==='contract'?t?.players.find(x=>String(x.id)===key):t?.picks.find(x=>[x.year,x.round,x.originalId].join(':')===key);
 $('contract-fields').hidden=kind!=='contract';$('pick-fields').hidden=kind!=='pick';$('salary').required=kind==='contract';$('years').required=kind==='contract';
 $('salary').disabled=kind!=='contract';$('years').disabled=kind!=='contract';$('owner').disabled=kind!=='pick';$('queue').disabled=!selected||busy;
 $('current').textContent=selected?(kind==='contract'?'Current: '+money(selected.salary)+' / '+selected.years+' years · '+(selected.tag||'—'):'Current owner: '+name(selected.ownerId)):'No published target available.';
 if(kind==='contract'){$('salary').value=selected?.salary??'';$('years').value=selected?.years??''}else opts($('owner'),teams().map(t=>[t.id,t.name]),selected?.ownerId);
}
for(const id of ['kind','franchise'])$(id).onchange=targetList;$('target').onchange=targetSelected;
const summarize=(kind,v)=>!v?'No current source record':kind==='contract'?name(v.franchiseId)+' · '+money(v.salary)+' / '+v.years+' years · '+(v.tag||'—'):v.year+' R'+v.round+' · '+name(v.originalId)+' → '+name(v.ownerId);
function render(){
 const r=d.dashboard.roster,s=d.dashboard.sync||{},c=d.controls,ts=Date.parse(s.lastSuccessAt||''),stale=!Number.isFinite(ts)||Date.now()-ts>45*60000;
 const tiles=node('div',undefined,'tiles');
 tiles.append(tile('Last sync',s.lastResult||'not run',when(s.lastSuccessAt)+(stale?' · Stale / unavailable':'')),tile('Roster release',r.available?'#'+r.releaseId:'Not published',r.available?'Week '+r.week+' · '+teams().length+' teams':'Waiting for validation'),tile('Pending shown',(d.corrections||[]).filter(x=>x.status==='pending').length,'Source reconciliation queue'),tile('Future transaction hold',c.transaction_hold?'Requested':'Not requested',phases[c.planned_phase]+' · planning only'));
 const rows=teams().map(t=>{const cc=compliance(t);return [t.name,cc.count,money(t.cap?.obligations),money(t.cap?.relief),money(t.cap?.available),cc.counts.join(' / '),cc.issues.join('; ')||'Within limits',cc.next.join('; ')||'Within MYC limits']});
 set($('overview'),tiles,panel('In-season compliance',node('p','Reported cap includes official IR relief. MYC counts are shown as a season-entry advisory; no offseason compliance is inferred.','muted'),table(['Franchise','Roster','Salary','IR relief','Cap space','2 / 3 / 4 yr','In-season','Season-entry MYC'],rows)),panel('Synchronization',node('p','Last attempt: '+when(s.lastAttemptAt)+' · Sheet source: '+(s.lastSourceUpdated||'—')),node('p','Scoring period: '+(d.dashboard.scoreboard?.period??'—')+' · Matchups: '+(d.dashboard.scoreboard?.games?.length??'—')),node('p','The sync schedule remains controlled by GitHub Actions. Manual verify/publish and scheduling instructions from V17.4 still apply.','muted')));
 $('phase').value=c.planned_phase;$('hold').value=String(c.transaction_hold);$('note').value=c.planning_note;
 set($('rule-list'),table(['Rule','Current league policy'],[['Salary cap','$350'],['Roster','18 minimum in-season (includes IR); 22 maximum; offseason minimum due at end of UFA'],['Starting lineup','1 QB · 2 RB · 3 WR · 1 TE · 1 FLEX'],['Bench / IR','12 bench + 2 IR in-season; 14 bench / no IR relief offseason'],['IR cap relief','Two highest qualifying contracts, regardless of ESPN lineup position'],['Multi-year contracts','5 × 2-year, 3 × 3-year, 2 × 4-year at season entry; in-season trade exceptions'],['Draft','4 rounds × 12; 2027 and 2028 picks only'],['Franchise tag','1 per team per offseason, one year, cannot drop'],['Valuations','Await final Week 18 scoring; no 2027 figures published here']]));
 const targets=teams().map(t=>[t.id,t.name]);opts($('franchise'),targets,$('franchise').value||1);targetList();
 const queue=(d.corrections||[]).slice().sort((a,b)=>Number(b.status==='pending')-Number(a.status==='pending')||b.correction_id-a.correction_id);
 set($('queue-list'),...(queue.length?queue.map(q=>{
 const n=node('article',undefined,'request'),matches=same(q.current_value,q.proposed_value)&&r.releaseId>q.base_release_id;
 n.append(node('h4','#'+q.correction_id+' · '+(q.kind==='contract'?'Contract / player '+q.target_key:'Draft pick '+q.target_key)+' · '+q.status),node('p','Before: '+summarize(q.kind,q.base_value)),node('p','Requested: '+summarize(q.kind,q.proposed_value)),node('p','Current: '+summarize(q.kind,q.current_value)),node('p',q.reason),node('small','Queued '+when(q.created_at)+' · release #'+q.base_release_id,'muted'));
 if(q.status==='pending'){const a=node('div',undefined,'actions');a.append(button('Mark reconciled',()=>resolve(q,'reconciled'),!matches),button('Cancel request',()=>resolve(q,'cancelled')));n.append(node('p',matches?'Latest release matches request.':'Waiting for matching official source.','muted'),a)}return n
 }):[node('p','No correction requests yet.','muted')]));
 const members=d.members.members||[];
 set($('owners'),panel('Franchise assignments',table(['Franchise','Owner email','Role','Status'],(d.members.franchises||[]).flatMap(t=>{const mm=members.filter(x=>x.franchise_id===t.id);return mm.length?mm.map(m=>[t.name,m.email,m.role,m.active?(m.email_confirmed&&!m.banned?'Active':'Check Auth account'):'Inactive']):[[t.name,'Unassigned','—','No owner assigned']]})),node('p','Owner account creation and assignment remain in the existing authenticated account manager.','muted')));
 const audit=(d.audit||[]).map(a=>[when(a.occurred_at),a.action,a.correction_id?'#'+a.correction_id:'Planning controls',members.find(m=>m.user_id===a.actor)?.email||a.actor,JSON.stringify(a.before_value),JSON.stringify(a.after_value)]);
 set($('audit'),panel('Commissioner activity · latest 100',table(['Time','Action','Record','Actor','Before','After'],audit.length?audit:[['—','No activity yet','—','—','—','—']])),panel('Membership activity · latest 100',table(['Time','Action','Franchise','Actor','Target'],(d.membershipAudit||[]).map(a=>[when(a.occurred_at),a.action,name(a.franchise_id),members.find(m=>m.user_id===a.actor_user_id)?.email||a.actor_user_id,members.find(m=>m.user_id===a.target_user_id)?.email||a.target_user_id]))));
 view(active);
}
async function refresh(){
 if(window.DEAuthGuard?.remaining()>0){gate(window.DEAuthGuard.message());return}
 const tick=++epoch;
 try{
  const {data:{session}={},error}=await client.auth.getSession();if(tick!==epoch)return;
  if(error||!session){gate('Sign in with your commissioner account in this tab.');return}
  const {data:{user}={},error:ue}=await client.auth.getUser();if(tick!==epoch)return;if(ue||!user){gate('Account could not be verified.');return}
  const id=await client.rpc('de_v171_identity');if(tick!==epoch)return;
  if(id.error||id.data?.authorized!==true||id.data?.role!=='commissioner'||id.data?.league_id!==1){gate('Commissioner access required.');return}
  const result=await client.rpc('de_v175_center');if(tick!==epoch)return;
  if(result.error||!result.data?.controls||!result.data?.dashboard?.roster||!result.data?.members){gate('Commissioner data unavailable. Check V17.5 migration and account access.');return}
  d=result.data;$('signed-in').textContent=(id.data.franchise_name||'Commissioner')+' · Verified commissioner';render();$('gate').hidden=true;$('center').hidden=false;
 }catch{if(tick===epoch)gate('Connection unavailable. Reopen the page or sign in again.')}
}
async function mutate(rpc,args,confirmText){
 if(!d||busy||!window.confirm(confirmText))return;
 busy=true;const tick=epoch;const controls=Array.from(document.querySelectorAll('form button, #refresh, #queue-list button'));controls.forEach(b=>b.disabled=true);
 try{const result=await client.rpc(rpc,args);if(tick!==epoch)return;
 if(result.error){status('Unable to save: '+(result.error.code==='23505'?'A pending correction already exists for this target.':result.error.message||'Request rejected.'),true)}
 else{status('Saved. Official roster and contract records were not changed.');if(rpc==='de_v175_queue')$('reason').value=''}
 await refresh();
 }catch{if(tick===epoch)status('Request could not be confirmed. Refresh before trying again.',true)}
 finally{busy=false;controls.forEach(b=>b.disabled=false);if(d)targetSelected()}
}
$('correction-form').onsubmit=e=>{e.preventDefault();if(!d)return;const kind=$('kind').value;
 mutate('de_v175_queue',{p_release:d.dashboard.roster.releaseId,p_kind:kind,p_key:$('target').value,p_salary:kind==='contract'?Number($('salary').value):null,p_years:kind==='contract'?Number($('years').value):null,p_owner:kind==='pick'?Number($('owner').value):null,p_reason:$('reason').value},'Queue this correction without changing official league data?')};
$('controls-form').onsubmit=e=>{e.preventDefault();if(d)mutate('de_v175_controls',{p_revision:d.controls.revision,p_phase:$('phase').value,p_hold:$('hold').value==='true',p_note:$('note').value},'Save planning controls only? This does not change the official league phase or ESPN transaction access.')};
function resolve(q,action){mutate('de_v175_resolve',{p_id:q.correction_id,p_action:action},action==='cancelled'?'Cancel this correction request? No official data will change.':'Confirm the matching change is now present in the latest synced source?')}
$('refresh').onclick=()=>{if(!busy){status('');refresh()}};
$('logout').onclick=async()=>{gate('Signing out…');try{const r=await client.auth.signOut({scope:'local'});gate(r.error?'Sign-out not confirmed. Close this tab or retry from account settings.':'Signed out.')}catch{gate('Sign-out not confirmed. Close this tab.')}};
function theme(value){document.documentElement.dataset.theme=value;$('theme').textContent=value==='light'?'Dark mode':'Light mode';try{localStorage.setItem('de175-theme',value)}catch{}}
try{theme(localStorage.getItem('de175-theme')||'dark')}catch{theme('dark')}$('theme').onclick=()=>theme(document.documentElement.dataset.theme==='light'?'dark':'light');
try{
 const c=window.DYNASTY_AUTH_CONFIG,u=new URL(c.url);
 if(location.protocol!=='https:'||u.protocol!=='https:'||!/^[a-z0-9-]+\.supabase\.co$/.test(u.hostname)||u.pathname!=='/'||u.search||u.hash||u.port||u.username||u.password||!/^sb_publishable_[A-Za-z0-9_-]{12,}$/.test(c.publishableKey))throw Error();
 client=window.supabase.createClient(u.origin,c.publishableKey,{auth:{storage:window.sessionStorage,storageKey:'dynasty-elite-v171-auth',persistSession:true,autoRefreshToken:false,detectSessionInUrl:false,flowType:'implicit'},global:{...(window.DEAuthGuard?{fetch:window.DEAuthGuard.fetch}:{})}});
 client.auth.onAuthStateChange(event=>setTimeout(()=>{if(event==='SIGNED_OUT')gate('Signed out.');else if(event==='TOKEN_REFRESHED'||event==='USER_UPDATED'){if(!busy)refresh()}},0));
 window.addEventListener('pageshow',e=>{if(e.persisted&&!busy)refresh()});
 refresh();
}catch{gate('Supabase connection not configured. Verify your existing auth-pilot/config.js.')}
})();
