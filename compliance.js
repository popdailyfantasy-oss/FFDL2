(function(root){
'use strict';
const $=id=>document.getElementById(id),node=(tag,t,cls)=>{const n=document.createElement(tag);if(t!=null)n.textContent=String(t);if(cls)n.className=cls;return n};
const date=x=>x?new Date(x).toLocaleString('en-US',{timeZone:'America/New_York'})+' ET':'—';
const labels={cap:'Salary cap',roster:'Roster size',ir:'IR eligibility'};
const fresh=(enabled,state,time,sync)=>enabled&&state==='ready'&&['published','unchanged'].includes(sync)&&Number.isFinite(Date.parse(time))&&Date.now()-Date.parse(time)<45*60000;
const admin=new URLSearchParams(location.search).get('view')==='commissioner';
let client,d=null,identity=null,busy=false,epoch=0;
const status=(s,cls='')=>{$('status').textContent=s;$('status').className=cls};
function gate(s){epoch++;d=null;identity=null;busy=false;$('owner-view').hidden=true;$('admin-view').hidden=true;for(const id of ['owner-checks','active','alerts','metrics','teams','cases','penalties'])$(id).replaceChildren();for(const id of ['preferences','admin-link','inbox-link','commissioner-back'])$(id).hidden=true;$('login').hidden=false;$('refresh').disabled=false;status(s,'error')}
function metric(title,value,detail){let e=node('div',null,'metric');e.append(node('small',title),node('strong',value),node('small',detail));return e}
function table(head,rows){let wrap=node('div',null,'scroll'),t=node('table'),h=node('thead'),br=node('tr'),body=node('tbody');for(const x of head)br.append(node('th',x));h.append(br);for(const row of rows){let tr=node('tr');for(const x of row)tr.append(node('td',x));body.append(tr)}t.append(h,body);wrap.append(t);return wrap}
function health(enabled,state,checked,sync){return !enabled?'Monitoring paused. Existing cases retained.':fresh(enabled,state,checked,sync)?'Last verified check: '+date(checked):'Fresh compliance data unavailable ('+(state||'waiting')+'). Last verified check: '+date(checked)+'. Do not treat older results as current.'}
function renderOwner(){
 $('owner-view').hidden=false;$('heading').textContent='My notifications · '+(identity.franchise_name||'My franchise');
 const ok=fresh(d.enabled,d.state,d.checkedAt,d.syncResult);
 $('owner-health').textContent=health(d.enabled,d.state,d.checkedAt,d.syncResult);
 $('owner-checks').replaceChildren(...Object.keys(labels).map(k=>{const c=d.checks?.[k];return metric(labels[k],!ok?'Last known':c?.state==='violation'?'Violation':c?.state==='clear'?'Within limits':'Unverified',c?.detail||'Waiting for data')}));
 $('active').replaceChildren(...(d.active.length?d.active.map(c=>{const e=node('article',null,'case');e.append(node('strong',(ok&&d.checks?.[c.kind]?.state==='violation'?'NON-COMPLIANT: ':'Last known issue: ')+labels[c.kind],'error'),node('p',c.detail),node('small','First detected '+date(c.opened_at)+' · Case #'+c.case_id));return e}):[node('p',ok?'No open violations.':'No recorded open cases; current compliance not verified.','muted')]));
 $('mark-read').disabled=busy||!d.unread||!d.through;$('mark-read').textContent=d.unread?'Mark all as read ('+d.unread+')':'All read';
 $('alerts').replaceChildren(...(d.alerts.length?d.alerts.map(a=>{const e=node('article',null,'case'+(a.unread?' unread':''));e.append(node('strong',a.title),node('p',a.detail),node('small',date(a.created_at)+(a.unread?' · Unread':'')+' · '+a.category));return e}):[node('p','No notifications yet.','muted')]));
}
function renderAdmin(){
 $('admin-view').hidden=false;$('heading').textContent='League compliance';const m=d.monitor,ok=fresh(m.enabled,m.state,m.checked_at,d.syncResult);
 $('monitor-health').textContent=health(m.enabled,m.state,m.checked_at,d.syncResult);
 const active=d.cases.filter(c=>!c.resolved_at),names=new Map(d.teams.map(t=>[t.id,t.name])),team=id=>names.get(id)||'Team '+id;
 $('metrics').replaceChildren(metric('Franchises with open cases',new Set(active.map(c=>c.franchise_id)).size,ok?'Latest checked release':'Last recorded'),metric('Open violations',active.length,'Cap · roster · IR'),metric('Resolved cases',d.cases.length-active.length,'Latest 500 cases'),metric('Release',m.release_id??'—','No live write'));
 $('monitor-toggle').textContent=m.enabled?'Pause monitoring':'Resume monitoring';$('monitor-toggle').disabled=busy;
 $('teams').replaceChildren(table(['Franchise','Salary cap','Roster size','IR eligibility','Status'],d.teams.map(t=>{const c=m.details?.[String(t.id)],a=active.filter(x=>x.franchise_id===t.id);return [t.name,...Object.keys(labels).map(k=>c?.[k]?.detail||'Unverified'),!ok?'Last known':a.some(x=>c?.[x.kind]?.state==='violation')?'NON-COMPLIANT':!c||Object.values(c).some(v=>v.state==='unknown')?'Unverified':'Within limits']})));
 const filter=$('filter').value||'open',rows=d.cases.filter(c=>filter==='all'||(filter==='open'?!c.resolved_at:!!c.resolved_at));
 $('cases').replaceChildren(...(rows.length?rows.map(c=>{const e=node('article',null,'case');e.append(node('strong',team(c.franchise_id)+' · '+labels[c.kind]+' · '+(c.resolved_at?'Resolved':'Open #'+c.case_id)),node('p',c.detail),node('small','Detected '+date(c.opened_at)+' · '+(c.resolved_at?'Resolved '+date(c.resolved_at):'Last seen '+date(c.last_seen_at))));
  if(ok&&m.details?.[String(c.franchise_id)]?.[c.kind]?.state!=='unknown'){const l=node('label','Manual penalty decision (optional)'),input=node('textarea');input.maxLength=500;input.placeholder='Record an approved penalty or commissioner decision';l.append(input);const b=node('button','Record decision');b.type='button';b.disabled=busy;b.onclick=()=>{const note=input.value.trim();if(note.length<3){status('Enter a decision at least 3 characters long.','error');return;}void mutate('de_v183_record_penalty',{p_case:c.case_id,p_note:note},'Record this decision and notify the franchise? No actual penalty will be applied automatically.')};e.append(l,b)}return e;
 }):[node('p','No matching recorded cases.','muted')]));
 $('penalties').replaceChildren(table(['Case','Time','Decision'],d.penalties.map(x=>['#'+x.case_id,date(x.recorded_at),x.note])));
}
function render(){if(admin)renderAdmin();else renderOwner()}
async function load(){
 if(busy)return;if(root.DEAuthGuard?.remaining()>0){status(root.DEAuthGuard.message(),'error');return}
 busy=true;const tick=++epoch;$('refresh').disabled=true;status('Checking account and compliance…');
 try{const {data:{session}={},error}=await client.auth.getSession();if(tick!==epoch)return;if(error||!session){gate('Sign in to view compliance and notifications.');return}
 const id=await client.rpc('de_v171_identity');if(tick!==epoch)return;if(id.error||id.data?.authorized!==true||!(admin?id.data.role==='commissioner':['owner','commissioner'].includes(id.data.role)&&id.data.franchise_id!=null)){gate(admin?'Commissioner access required.':'Franchise account required.');return}
 const r=await client.rpc(admin?'de_v183_compliance_center':'de_v183_inbox');if(tick!==epoch)return;if(r.error){gate(r.error.message||'Compliance service unavailable.');return}
 if(admin?(!r.data?.monitor||!Array.isArray(r.data.cases)||!Array.isArray(r.data.teams)):(!Array.isArray(r.data?.alerts)||!Array.isArray(r.data.active)||r.data.team!==id.data.franchise_id)){gate('Unexpected compliance response.');return}
 d=r.data;identity=id.data;$('login').hidden=true;$('preferences').hidden=admin;$('admin-link').hidden=admin||identity.role!=='commissioner';$('inbox-link').hidden=!admin||identity.franchise_id==null;$('commissioner-back').hidden=!admin;status('Account verified.','good');render();
 }catch(e){if(tick===epoch)gate(e.message||'Connection unavailable.')}
 finally{if(tick===epoch){busy=false;$('refresh').disabled=false;if(d)render()}}
}
async function mutate(rpc,args,confirmation){
 if(!d||busy||root.DEAuthGuard?.remaining()>0||(confirmation&&!root.confirm(confirmation)))return;
 busy=true;const tick=epoch;render();$('refresh').disabled=true;
 try{const r=await client.rpc(rpc,args);if(tick!==epoch)return;if(r.error)throw r.error;d=r.data;status(rpc==='de_v183_record_penalty'?'Decision recorded. No automatic penalty executed.':'Saved.','good')}
 catch(e){if(tick===epoch)status(e.message||'Could not confirm the update. Refresh before retrying.','error')}
 finally{if(tick===epoch){busy=false;$('refresh').disabled=false;render()}}
}
$('refresh').onclick=()=>void load();$('mark-read').onclick=()=>void mutate('de_v183_read_alerts',{p_through:d.through});
$('monitor-toggle').onclick=()=>void mutate('de_v183_monitor',{p_enabled:!d.monitor.enabled,p_revision:d.monitor.revision},d.monitor.enabled?'Pause in-season monitoring? Existing cases will remain recorded.':'Resume monitoring using the next fresh validated sync?');
$('filter').onchange=()=>{if(d&&admin)render()};
function theme(t){document.documentElement.dataset.theme=t;$('theme').textContent=t==='light'?'Dark mode':'Light mode';try{localStorage.setItem('de183-theme',t)}catch{}}
try{theme(localStorage.getItem('de183-theme')||'dark')}catch{theme('dark')}$('theme').onclick=()=>theme(document.documentElement.dataset.theme==='light'?'dark':'light');
try{const c=root.DYNASTY_AUTH_CONFIG,u=new URL(c.url);if(location.protocol!=='https:'||u.protocol!=='https:'||!/^[a-z0-9-]+\.supabase\.co$/.test(u.hostname)||u.pathname!=='/'||u.search||u.hash||u.port||u.username||u.password||!/^sb_publishable_[A-Za-z0-9_-]{12,}$/.test(c.publishableKey))throw Error();
 client=root.supabase.createClient(u.origin,c.publishableKey,{auth:{storage:root.sessionStorage,storageKey:'dynasty-elite-v171-auth',persistSession:true,autoRefreshToken:false,detectSessionInUrl:false,flowType:'implicit'},global:{...(root.DEAuthGuard?{fetch:root.DEAuthGuard.fetch}:{})}});
 client.auth.onAuthStateChange(e=>{if(e==='SIGNED_OUT')setTimeout(()=>gate('Signed out.'),0)});void load();
 setInterval(()=>{if(!document.hidden&&d&&!admin)void load()},120000);
}catch{gate('Connection not configured. Verify existing auth-pilot/config.js.')}
})(window);
