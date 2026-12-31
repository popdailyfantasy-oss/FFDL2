(function(root){
'use strict';
const $=id=>document.getElementById(id),node=(tag,t,cls)=>{let n=document.createElement(tag);if(t!=null)n.textContent=String(t);if(cls)n.className=cls;return n};
const money=x=>typeof x==='number'&&Number.isFinite(x)?'$'+x.toFixed(2):'—',date=x=>x?new Date(x).toLocaleString('en-US',{timeZone:'America/New_York'})+' ET':'—';
let client,q=null,order=[],busy=false,epoch=0;
const status=(text,cls='')=>{$('status').textContent=text;$('status').className=cls};
const btn=(text,fn,disabled=false)=>{const b=node('button',text);b.type='button';b.onclick=fn;b.disabled=disabled;return b};
const name=r=>r.kind==='waiver'?r.target_name+' · '+money(r.bid):'Standalone drop';
const desc=r=>'Team '+r.franchise_id+' · #'+r.request_id+(r.kind==='waiver'?' · Priority '+r.claim_priority+' · '+date(r.waiver_window_at):'');
const drops=r=>r.preview?.dropNames?.join(', ')||r.preview?.dropName||'None';
function gate(text){epoch++;q=null;order=[];busy=false;$('workspace').hidden=true;$('result-panel').hidden=true;$('queue').replaceChildren();$('order').replaceChildren();$('results').replaceChildren();$('teams').replaceChildren();$('history').replaceChildren();$('reviews').replaceChildren();$('login-link').hidden=false;$('refresh').hidden=false;status(text,'error')}
function table(headers,rows){const wrap=node('div',null,'scroll'),t=node('table'),head=node('thead'),hr=node('tr');for(const x of headers)hr.append(node('th',x));head.append(hr);t.append(head);const body=node('tbody');for(const row of rows){let tr=node('tr');for(const x of row)tr.append(node('td',x));body.append(tr)}t.append(body);wrap.append(t);return wrap}
function render(){
 if(!q)return;
 $('release').textContent='Release #'+q.releaseId+' · Week '+q.week+' · '+q.requests.length+' pending';
 const by=new Map(q.requests.map(r=>[r.request_id,r]));
 $('queue').replaceChildren(...(q.requests.length?q.requests.map(r=>{
  const row=node('div',null,'row'),d=node('div',null,'details');d.append(node('strong',name(r)),node('small',desc(r)),node('small','Conditional drops: '+drops(r)));row.append(d,btn(order.includes(r.request_id)?'Selected':'Select',()=>{order.push(r.request_id);render()},busy||order.includes(r.request_id)||order.length>=120));return row;
 }):[node('p','No pending requests for the current scoring period. Submit test claims first.','muted')]));
 $('order').replaceChildren(...(order.length?order.map((id,i)=>{
  const row=node('div',null,'row'),d=node('div',null,'details'),a=node('div',null,'actions'),r=by.get(id);d.append(node('strong',(i+1)+'. '+name(r)),node('small',desc(r)));
  const mv=delta=>{const j=i+delta;[order[i],order[j]]=[order[j],order[i]];render()};a.append(btn('↑',()=>mv(-1),busy||i===0),btn('↓',()=>mv(1),busy||i===order.length-1),btn('Remove',()=>{order.splice(i,1);render()},busy));row.append(d,a);return row;
 }):[node('p','Select requests to build a test order.','muted')]));
 $('run').disabled=busy||!order.length;$('stage').disabled=busy||!order.length;$('refresh').disabled=busy;
 $('history').replaceChildren(...(q.history?.length?q.history.map(r=>{const row=node('div',null,'row'),d=node('div',null,'details');d.append(node('strong','Run #'+r.run_id+' · Release #'+r.release_id),node('small',date(r.created_at)+' · '+r.request_ids.length+' requests'),node('small',r.results.filter(x=>x.status==='simulated_success').length+' simulated successes'));row.append(d);return row}):[node('p','No runs yet.','muted')]));
}
function showReviews(rs){$('reviews').replaceChildren(...(rs?.length?rs.map(r=>{let a=node('div',null,'row'),v=node('div',null,'details');v.append(node('strong','Review #'+r.review_id+' · '+(r.is_current?'Current input':'Stale input')),node('small','Run #'+r.run_id+' · Release #'+r.release_id+' · '+r.request_ids.length+' claims'),node('small',r.blockers.join(' · ')));a.append(v);return a}):[node('p','No launch reviews saved.','muted')]))}
async function loadReviews(tick){const r=await client.rpc('de_v184_review_status');if(tick!==epoch)return;if(r.error){$('reviews').replaceChildren(node('p','Review status unavailable.','error'));return}showReviews(r.data.reviews)}
function showResult(d){
 $('run-label').textContent='Run #'+d.runId+(d.reviewId?' · Launch review #'+d.reviewId:'')+' · No official changes';
 $('results').replaceChildren(...d.results.map(r=>{const n=node('div',null,'row'),a=node('div',null,'details');a.append(node('strong','#'+r.requestId+' · Team '+r.team+' · '+(r.target||'Drop')),node('small',r.reason||'Simulated success'),node('small','Cap: '+money(r.capBefore)+' → '+money(r.attemptedCap)+' · Roster after attempt: '+(r.rosterAfterAttempt??'—')));n.append(a,node('strong',r.status==='simulated_success'?'Simulated success':'Not applied',r.status==='simulated_success'?'good':'error'));return n}));
 $('teams').replaceChildren(table(['Franchise','Players','Available cap','IR relief'],Object.entries(d.finalTeams).map(([id,t])=>[t.name||'Team '+id,t.players.length,t.verified?money(t.available):'Unreconciled',money(t.relief)])));
 $('result-panel').hidden=false;
}
async function load(){
 if(!client||busy)return;if(root.DEAuthGuard?.remaining()>0){status(root.DEAuthGuard.message(),'error');return}
 busy=true;const tick=++epoch;status('Checking pending requests…');$('refresh').disabled=true;
 try{
  const {data:{session}={},error}=await client.auth.getSession();if(tick!==epoch)return;if(error||!session){gate('Sign in with the commissioner account.');return}
  const r=await client.rpc('de_v182_settlement_queue');if(tick!==epoch)return;
  if(r.error){gate(r.error.code==='42501'?'Commissioner access required.':r.error.message||'Settlement unavailable. Install V18.2.');return}
  if(!Array.isArray(r.data?.requests)||!Number.isInteger(r.data?.releaseId)||typeof r.data?.token!=='string')throw Error('Unexpected queue response');
  q=r.data;order=[];$('login-link').hidden=true;$('refresh').hidden=false;$('workspace').hidden=false;status('Rehearsal queue ready.','good');await loadReviews(tick);
 }catch(e){if(tick===epoch)gate(e.message||'Connection unavailable.')}
 finally{if(tick===epoch){busy=false;render()}}
}
$('refresh').onclick=()=>{$('result-panel').hidden=true;void load()};
async function execute(stage){
 if(!q||busy||!order.length||!root.confirm(stage?'Save a frozen transaction launch review? No official transactions will occur.':'Run this isolated simulation? No official transactions will occur.'))return;
 if(root.DEAuthGuard?.remaining()>0){status(root.DEAuthGuard.message(),'error');return}
 busy=true;const tick=epoch;render();status('Running settlement rehearsal…');$('result-panel').hidden=true;
 try{const r=await client.rpc(stage?'de_v184_stage_review':'de_v182_run_settlement',{p_release:q.releaseId,p_token:q.token,p_order:order});if(tick!==epoch)return;if(r.error)throw r.error;
  if(r.data?.official!==false||!Array.isArray(r.data.results)||!r.data.finalTeams)throw Error('Run result unavailable');
  showResult(r.data);q.history=[{run_id:r.data.runId,release_id:q.releaseId,created_at:new Date().toISOString(),request_ids:order.slice(),results:r.data.results},...(q.history||[])].slice(0,10);
  status(stage?'Launch review saved. All official writes remain disabled.':'Rehearsal complete. No official records changed.','good');if(stage)await loadReviews(tick)
 }catch(e){if(tick===epoch)status(e.message||'Run unavailable. Refresh before retrying.','error')}
 finally{if(tick===epoch){busy=false;render()}}
}
$('run').onclick=()=>void execute(false);$('stage').onclick=()=>void execute(true);
try{
 const c=root.DYNASTY_AUTH_CONFIG,u=new URL(c.url);
 if(location.protocol!=='https:'||u.protocol!=='https:'||!/^[a-z0-9-]+\.supabase\.co$/.test(u.hostname)||u.pathname!=='/'||u.search||u.hash||u.port||u.username||u.password||!/^sb_publishable_[A-Za-z0-9_-]{12,}$/.test(c.publishableKey))throw Error();
 client=root.supabase.createClient(u.origin,c.publishableKey,{auth:{storage:root.sessionStorage,storageKey:'dynasty-elite-v171-auth',persistSession:true,autoRefreshToken:false,detectSessionInUrl:false,flowType:'implicit'},global:{...(root.DEAuthGuard?{fetch:root.DEAuthGuard.fetch}:{})}});
 client.auth.onAuthStateChange(e=>{if(e==='SIGNED_OUT')setTimeout(()=>gate('Signed out.'),0)});
 void load();
}catch{gate('Connection not configured. Verify existing auth-pilot/config.js.')}
})(window);
