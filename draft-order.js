(function(root){
'use strict';
function knownFirstRoundLosers(teams){
 const find=name=>{const matches=(teams||[]).filter(t=>String(t.name||'').trim().toLowerCase().replace(/^team\s+/,'')===name);return matches.length===1?matches[0].id:null};
 const a=find('doso squad'),b=find('rip dart');return a&&b&&a!==b?[a,b]:[];
}
function projected(teams){
 if(!Array.isArray(teams)||teams.length!==12)return [];
 const seeded=teams.slice().sort((a,b)=>(b.wins+b.ties/2)-(a.wins+a.ties/2)||b.pf-a.pf);
 const bottom=seeded.slice(9).sort((a,b)=>b.pf-a.pf);
 const rows=bottom.map((t,i)=>({slot:i+1,originalId:bottom.filter(x=>x.pf===t.pf).length===1?t.id:null,reason:'Projected bottom-three PF; official seeds not verified'}));
 for(let i=4;i<=6;i++)rows.push({slot:i,originalId:seeded[12-i].id,reason:'Projected reverse standings'});
 const confirmed=knownFirstRoundLosers(teams);
 for(const row of rows)if(confirmed.includes(row.originalId)){row.originalId=null;row.reason='Projected standings conflict with commissioner-reported playoff result';}
 for(let i=7;i<=12;i++)rows.push({slot:i,originalId:i<=8?(confirmed[i-7]??null):null,reason:i<=8&&confirmed.length?'Commissioner-reported original pick; not locked':'Await verified playoff results'});
 return rows;
}
if(typeof module==='object'&&module.exports){module.exports={projected,knownFirstRoundLosers};return}
const $=id=>document.getElementById(id),n=(tag,text,cls)=>{let a=document.createElement(tag);if(text!=null)a.textContent=String(text);if(cls)a.className=cls;return a};
let client=null,data=null,busy=false,epoch=0,entries=[],pairs=[],play={};
const roleLabels={firstLoserA:'First-round loser A',firstLoserB:'First-round loser B',thirdLoser:'Third-place matchup loser',thirdWinner:'Third-place matchup winner',runnerUp:'Championship runner-up',champion:'Champion'};
const name=id=>data?.teams?.find(t=>t.id===id)?.name||'Team '+id;
const status=(x,cls='')=>{$('status').textContent=x;$('status').className=cls};
function gate(x){epoch++;data=null;busy=false;entries=[];pairs=[];play={};$('workspace').hidden=true;$('editor').hidden=true;$('locked-editor').hidden=true;for(const id of ['order','standings','h2h','playoffs'])$(id).replaceChildren();$('note').value='';$('reason').value='';$('login').hidden=false;$('commissioner-back').hidden=true;$('refresh').disabled=false;status(x,'error')}
function option(v,text){let o=n('option',text);o.value=String(v);return o}
function teamSelect(value,blank=false){let s=n('select');if(blank)s.append(option('','Not final'));for(const t of data.teams)s.append(option(t.id,t.name));s.value=String(value??'');return s}
function input(value,step='1'){let a=n('input');a.type='number';a.min='0';a.step=step;a.value=String(value??'');return a}
function table(headers,rows){const wrap=n('div',null,'scroll'),t=n('table'),head=n('thead'),hr=n('tr'),body=n('tbody');for(const h of headers)hr.append(n('th',h));head.append(hr);for(const row of rows){let tr=n('tr');for(const x of row){let c=n('td');if(x&&typeof x==='object')c.append(x);else c.textContent=x??'—';tr.append(c)}body.append(tr)}t.append(head,body);wrap.append(t);return wrap}
function renderBoard(){
 const round=Number($('round').value)||1,slots=data.result?.slots||projected(data.teams);
 $('order-label').textContent=data.locked?'Locked official order':data.result?'Commissioner proposal · not locked':'Projected order · not official';
 $('source').textContent=(data.result?'Source: '+data.sourceNote+' · Reviewed release #'+data.sourceRelease:'Latest validated standings estimate; no final playoff outcome is inferred.')+' · Ownership release #'+(data.releaseId??'—');
 const known=knownFirstRoundLosers(data.teams);if(known.length&&data.result&&[7,8].some((slot,i)=>slots.find(x=>x.slot===slot)?.originalId!==known[i]))$('source').textContent+=' · Correction needed: commissioner reported Doso Squad at 7 and RIP Dart at 8. Existing saved order is unchanged until corrected.';
 $('order').replaceChildren(table(['Pick','Original franchise','Current pick owner','Basis'],slots.map(x=>{
  const pick=x.originalId&&data.picks.find(p=>p.round===round&&p.originalId===x.originalId);
  return [round+'.'+String(x.slot).padStart(2,'0'),x.originalId?name(x.originalId):'TBD',pick?name(pick.ownerId):'TBD',x.reason];
 })));
}
function collectRows(){return entries.map(e=>({id:Number(e.team.value),wins:e.w.value===''?null:Number(e.w.value),losses:e.l.value===''?null:Number(e.l.value),ties:e.t.value===''?null:Number(e.t.value),pf:e.pf.value===''?null:Number(e.pf.value)}))}
function collectPairs(){return pairs.map(p=>({a:p.a,b:p.b,aWins:p.aw.value===''?null:Number(p.aw.value),bWins:p.bw.value===''?null:Number(p.bw.value),ties:p.t.value===''?null:Number(p.t.value)})).filter(p=>p.aWins!==null||p.bWins!==null||p.ties!==null)}
function renderPairs(saved=[]){
 const bottom=collectRows().slice(9).map(x=>x.id);pairs=[];
 for(let i=0;i<3;i++)for(let j=i+1;j<3;j++){
  let a=bottom[i],b=bottom[j],p=saved.find(x=>x.a===a&&x.b===b)||saved.find(x=>x.a===b&&x.b===a);
  pairs.push({a,b,aw:input(p?(p.a===a?p.aWins:p.bWins):null),bw:input(p?(p.a===a?p.bWins:p.aWins):null),t:input(p?.ties)});
 }
 $('h2h').replaceChildren(table(['Team A','Team B','A wins','B wins','Ties'],pairs.map(p=>[name(p.a),name(p.b),p.aw,p.bw,p.t])));
}
function editor(){
 const can=data.commissioner;$('commissioner-back').hidden=!can;$('editor').hidden=!can||data.locked;$('locked-editor').hidden=!can||!data.locked;
 if(!can||data.locked)return;
 const s=data.inputs?.standings||data.teams;
 entries=s.map(t=>({team:teamSelect(t.id),w:input(t.wins),l:input(t.losses),t:input(t.ties),pf:input(t.pf,'.01')}));
 $('standings').replaceChildren(table(['Official seed','Franchise','Wins','Losses','Ties','Points For'],entries.map((e,i)=>[i+1,e.team,e.w,e.l,e.t,e.pf])));
 renderPairs(data.inputs?.h2h||[]);play={};const known=knownFirstRoundLosers(data.teams);$('playoffs').replaceChildren(...Object.entries(roleLabels).map(([k,v])=>{let l=n('label',v),s=teamSelect(data.inputs?.playoffs?.[k]??(k==='firstLoserA'?known[0]:k==='firstLoserB'?known[1]:null),true);play[k]=s;l.append(s);return l}));
 $('note').value=data.sourceNote||'';
}
function render(full=true){$('workspace').hidden=false;renderBoard();if(full)editor();for(const id of ['save','lock','reopen','refresh'])$(id).disabled=busy}
async function load(){
 if(busy)return;if(root.DEAuthGuard?.remaining()>0){status(root.DEAuthGuard.message(),'error');return}
 busy=true;const tick=++epoch;$('refresh').disabled=true;
 try{const {data:{session}={},error}=await client.auth.getSession();if(tick!==epoch)return;if(error||!session){gate('Sign in to view validated draft order and pick ownership.');return}
 const r=await client.rpc('de_v184_draft_context');if(tick!==epoch)return;if(r.error){gate(r.error.message||'Draft order unavailable.');return}
 if(!Array.isArray(r.data?.teams)||r.data.teams.length!==12||!Array.isArray(r.data.picks)){gate('Validated league data unavailable');return}
 data=r.data;$('login').hidden=true;status('Draft order service connected.','good');render();
 }catch(e){if(tick===epoch)gate(e.message||'Connection unavailable')}
 finally{if(tick===epoch){busy=false;if(data)render(false)}}
}
async function mutate(rpc,args,msg){if(busy||!data||!root.confirm(msg)||root.DEAuthGuard?.remaining()>0)return;busy=true;const tick=epoch;render(false);
 try{let r=await client.rpc(rpc,args);if(tick!==epoch)return;if(r.error)throw r.error;data=r.data;status(data.locked?'Official order locked. Pick ownership unchanged.':'Draft order proposal saved.','good');render()}
 catch(e){if(tick===epoch)status(e.message||'Update rejected; review the inputs.','error')}
 finally{if(tick===epoch){busy=false;render(false)}}
}
function save(lock){
 if(!data||busy)return;const s=collectRows(),b=s.slice(9).map(t=>t.id);
 if(new Set(s.map(t=>t.id)).size!==12){status('Select each franchise exactly once.','error');return}
 if(pairs.some(p=>!b.includes(p.a)||!b.includes(p.b))){status('Bottom three changed. Refresh head-to-head inputs before saving.','error');return}
 if(s.some(t=>[t.wins,t.losses,t.ties,t.pf].some(v=>v===null))){status('Enter all final regular-season records and Points For.','error');return}
 const h=collectPairs();if(h.some(p=>[p.aWins,p.bWins,p.ties].some(v=>v===null))){status('Fill all three boxes for each entered head-to-head pair, including zero.','error');return}
 const args={p_revision:data.revision,p_release:data.releaseId,p_standings:s,p_h2h:h,p_playoffs:Object.fromEntries(Object.entries(play).map(([k,v])=>[k,v.value===''?null:Number(v.value)])),p_note:$('note').value.trim(),p_lock:lock};
 void mutate('de_v184_save_draft',args,lock?'Confirm you reviewed the official FINAL regular-season seeding, PF, head-to-head and completed playoff results. Lock the original-franchise order for all four rounds?':'Save a non-official draft proposal based on the entered results?');
}
$('round').onchange=()=>{if(data)renderBoard()};$('refresh').onclick=()=>void load();$('h2h-refresh').onclick=()=>renderPairs(collectPairs());$('save').onclick=()=>save(false);$('lock').onclick=()=>save(true);
$('reopen').onclick=()=>void mutate('de_v184_reopen_draft',{p_revision:data.revision,p_reason:$('reason').value.trim()},'Reopen the locked draft order for an audited correction?');
function theme(t){document.documentElement.dataset.theme=t;$('theme').textContent=t==='light'?'Dark mode':'Light mode';try{localStorage.setItem('de183-theme',t)}catch{}}
try{theme(localStorage.getItem('de183-theme')||'dark')}catch{theme('dark')}$('theme').onclick=()=>theme(document.documentElement.dataset.theme==='light'?'dark':'light');
try{const c=root.DYNASTY_AUTH_CONFIG,u=new URL(c.url);if(location.protocol!=='https:'||u.protocol!=='https:'||!/^[a-z0-9-]+\.supabase\.co$/.test(u.hostname)||u.pathname!=='/'||u.search||u.hash||u.port||u.username||u.password||!/^sb_publishable_[A-Za-z0-9_-]{12,}$/.test(c.publishableKey))throw Error();
 client=root.DESession.create(u.origin,c.publishableKey,{});
 client.auth.onAuthStateChange(e=>{if(e==='SIGNED_OUT')setTimeout(()=>gate('Signed out.'),0)});void load();
}catch{gate('Connection not configured. Verify existing auth-pilot/config.js.')}
})(typeof window==='undefined'?globalThis:window);
