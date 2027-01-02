/* Dynasty Elite V15.8: browser-local planning and read-only research. No writes to league services. */
(function(root){
'use strict';
const POS=['QB','RB','WR','TE'], START={QB:1,RB:2,WR:3,TE:1}, LIMIT={2:5,3:3,4:2}, CAP=350, MIN=18, MAX=22;
const DEFAULT={QB:10,RB:6.8,WR:8.9,TE:8.7};
const ranges={QB:[25,36],RB:[49,60],WR:[61,72],TE:[25,36]};
const round=x=>Math.round((x+1e-9)*10)/10;
const validNum=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const dollars=x=>validNum(x)?'$'+x.toFixed(1):'—';
const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const teamId=r=>String(r[10]||r[1]);
const active=d=>(d?.players||[]).filter(r=>r[9]==='ACTIVE');
function baseline(d,id){
 return active(d).filter(r=>teamId(r)===String(id)).map(r=>({id:String(r[0]),name:r[2],pos:r[3],salary:r[5]==null||r[5]===''?null:Number(r[5]),years:r[4]==null||r[4]===''?null:Number(r[4])-1,tag:r[7],source:'Current roster'}));
}
function assess(roster,minimums=DEFAULT,offset=0){
 const signed=roster.filter(p=>p.years>offset), invalidTerm=roster.filter(p=>!Number.isInteger(p.years)||p.years<0||p.years>4), unknown=signed.filter(p=>!validNum(p.salary)||!POS.includes(p.pos)||!Number.isInteger(p.years)||p.years>4);
 const counts=Object.fromEntries(POS.map(p=>[p,signed.filter(r=>r.pos===p).length]));
 const short=Object.fromEntries(POS.map(p=>[p,Math.max(0,START[p]-counts[p])]));
 const needFlex=Math.max(0,1-POS.slice(1).reduce((s,p)=>s+Math.max(0,counts[p]-START[p]),0));
 const starterMissing=Object.values(short).reduce((s,n)=>s+n,needFlex);
 const open=Math.max(0,MIN-signed.length);
 const reserve=round(POS.reduce((s,p)=>s+short[p]*minimums[p],0)+needFlex*Math.min(...POS.slice(1).map(p=>minimums[p]))+Math.max(0,open-starterMissing)*Math.min(...POS.map(p=>minimums[p])));
 const salary=round(signed.reduce((s,p)=>s+(validNum(p.salary)?p.salary:0),0));
 const years=Object.fromEntries([2,3,4].map(y=>[y,signed.filter(p=>p.years-offset===y).length]));
 const issues=[]; if(unknown.length||invalidTerm.length)issues.push('Unresolved contract or position');
 if(salary>CAP)issues.push('Over salary cap');
 if(signed.length>MAX)issues.push('Over roster maximum');
 if(signed.length+starterMissing>MAX)issues.push('Insufficient roster room for starters');
 if(salary+reserve>CAP)issues.push('Insufficient reserve to fill roster');
 for(const y of [2,3,4])if(years[y]>LIMIT[y])issues.push(y+'yr contract limit exceeded');
 return {salary,reserve,available:round(CAP-salary),spendable:round(CAP-salary-reserve),signed:signed.length,open,starterMissing,short,needFlex,years,issues,unknown:unknown.length+invalidTerm.length};
}
function valuation(players,contracts){
 const c=new Map(contracts.filter(r=>Number(r[4])>1&&r[5]!==''&&r[5]!=null&&validNum(Number(r[5]))).map(r=>[String(r[0]),r]));
 const unique=new Map(players.map(p=>[String(p.id),p]));
 const result={};
 for(const pos of POS){
  const list=[...unique.values()].filter(p=>p.pos===pos&&validNum(p.points)).sort((a,b)=>b.points-a.points||String(a.name).localeCompare(String(b.name)));
  const [lo,hi]=ranges[pos],tier=list.slice(lo-1,hi);
  const raw=tier.length===12?tier.reduce((a,p)=>a+p.points,0)/120:null;
  const band=raw===null?null:[1,2,2.5,3.5].map(m=>round(raw*m));
  const candidates=new Map();
  for(const p of list){const contract=c.get(String(p.id));const salary=contract?Number(contract[5]):null;const performance=round(p.points/10);const ask=band?Math.max(band[0],performance):performance;candidates.set(String(p.id),{name:p.name,salary,performance,ask,value:Math.max(salary??0,ask)});}
  for(const [id,r] of c)if(r[3]===pos&&!candidates.has(id))candidates.set(id,{name:r[2],salary:Number(r[5]),performance:null,ask:null,value:Number(r[5])});
  const top=[...candidates.values()].sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name)).slice(0,5);
  result[pos]={count:list.length,lo,hi,tier,raw,band,top,tag:top.length===5?round(top.reduce((s,p)=>s+p.value,0)/5):null};
 }
 return result;
}
function opening(points,band){if(!band||!validNum(points))return null;const salary=Math.max(round(points/10),band[0]);return {salary,years:band.reduce((y,n,i)=>salary>=n?i+1:y,1)}}
let cache={};function read(key,fallback){try{return JSON.parse(localStorage.getItem('dynasty158:'+key))??fallback}catch(e){return cache[key]??fallback}}
function write(key,value){cache[key]=value;try{localStorage.setItem('dynasty158:'+key,JSON.stringify(value));return true}catch(e){return false}}
const options=(items,selected)=>items.map(([v,l])=>'<option value="'+escape(v)+'" '+(String(v)===String(selected)?'selected':'')+'>'+escape(l)+'</option>').join('');
const table=(h,rows)=>rows.length?'<div class="scroll"><table><thead><tr>'+h.map(x=>'<th scope="col">'+escape(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+escape(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="empty">No matching records.</p>';
const metric=(t,v)=>'<div class="card"><small>'+escape(t)+'</small><div class="big">'+escape(v)+'</div></div>';
const cards=arr=>'<div class="cards">'+arr.map(r=>metric(...r)).join('')+'</div>';
const heading=(t,sub)=>'<div class="de-heading"><h2>'+escape(t)+'</h2><p class="muted">'+escape(sub)+'</p></div>';
let plannerTab='roster',plannerOpenId='',plannerRookieKey='',plannerAccountId='';
let plannerTeam='',plannerChosen=false,researchId='',filter='',researchPos='',watchOnly=false,calendarEdit=false,flash='',researchSort='points';
let container,ctx,mode;
function mount(el,view,context){if(view==='watchlist'&&mode!==view){filter='';researchPos='';researchId='';watchOnly=false}container=el;ctx=context;mode=view;draw()}
function openPlayer(id){researchId=String(id);filter='';researchPos='';watchOnly=false}
function draw(){if(!container)return;const old=container.querySelector('[data-de-focus]:focus');const focus=old?.id, caret=old?.selectionStart;
 if(mode==='planner')planner();else if(mode==='research'||mode==='watchlist')research();else if(mode==='valuations')values();else if(mode==='calendar')calendar();else if(mode==='buying')buying();
 if(focus){const target=container.querySelector('#'+focus);if(target){target.focus();try{target.setSelectionRange(caret,caret)}catch(e){}}}
}
function source(){return (ctx.live?'Live contract feed':'Snapshot / cached contract feed')+' · '+(ctx.data?.sourceUpdated||'timestamp unavailable')}
function getBands(){return read('minimums',DEFAULT)}
function plans(){return read('plans',{})}
function savePlan(p){plannerChosen=true;const all=plans();all[plannerTeam]=p;flash=write('plans',all)?'Scenario saved on this device.':'Storage unavailable; scenario lasts for this session.'}
function currentPlan(){return plans()[plannerTeam]}
function freshPlan(){return {asOf:ctx.data?.sourceUpdated||'unknown',roster:baseline(ctx.data,plannerTeam),created:new Date().toISOString()}}
// The original franchise, round and year identify the asset even after a trade.
function pickKey(p){const y=Number(p?.year),r=Number(p?.round),o=Number(p?.originalId);return [2027,2028].includes(y)&&Number.isInteger(r)&&r>=1&&r<=4&&Number.isInteger(o)&&o>=1&&o<=12?`${y}/${r}/${o}`:null}
function normalizedPicks(raw){
 const seen=new Map(),duplicates=new Set();
 for(const row of Array.isArray(raw)?raw:[]){const key=pickKey(row),owner=Number(row?.ownerId);if(!key)continue;if(seen.has(key)||duplicates.has(key)){duplicates.add(key);seen.delete(key);continue;}seen.set(key,{key,year:Number(row.year),round:Number(row.round),originalId:Number(row.originalId),ownerId:Number.isInteger(owner)&&owner>=1&&owner<=12?owner:null,status:String(row.status??'')});}
 const rows=[...seen.values()],complete=Array.isArray(raw)&&raw.length===96&&rows.length===96&&rows.every(p=>p.ownerId!=null);
 return {rows,complete,available:Array.isArray(raw)&&raw.length>0};
}
function plannerPicks(context,franchise,roster){
 const feed=normalizedPicks(context.data?.draftPicks?.picks),stored=normalizedPicks(context.stored?.teams?.flatMap(t=>t.picks||[]));
 const ft=Date.parse(context.data?.sourceUpdated),st=Date.parse(context.stored?.sourceUpdated);
 const useStored=stored.complete&&(!feed.complete||!Number.isFinite(ft)||(Number.isFinite(st)&&st>=ft));
 const source=useStored?stored:feed;
 const consumed=new Set(roster.map(p=>p.rookiePickKey).filter(Boolean));
 const owned=source.rows.filter(p=>p.ownerId===Number(franchise)).sort((a,b)=>a.year-b.year||a.round-b.round||a.originalId-b.originalId);
 return {owned,remaining:owned.filter(p=>!consumed.has(p.key)),available:source.available,complete:source.complete,source:useStored?'Stored draft ownership':'League sheet draft ownership'};
}
function canSignPick(p){return !!p&&p.year===2027&&p.ownerId!=null&&!/UNRESOLVED|UNKNOWN|CONDITIONAL|PENDING|INVALID|DISPUTED/i.test(p.status)}
function makeRookie(p,fields,roster){
 const name=String(fields.name??'').trim(),pos=String(fields.pos??''),salary=Number(fields.salary),years=Number(fields.years);
 if(!canSignPick(p)||roster.some(r=>r.rookiePickKey===p.key))return {error:'That 2027 draft pick is not available for this scenario.'};
 if(!name||name.length>100||!POS.includes(pos)||!validNum(salary)||salary<=0||salary>350||!Number.isInteger(years)||years<1||years>4)return {error:'Enter a player name, position, positive annual salary (up to $350) and 1–4 years.'};
 if(roster.some(r=>String(r.name).trim().toLowerCase()===name.toLowerCase()))return {error:'Player already exists in this scenario.'};
 return {player:{id:'rookie-'+p.key,name,pos,salary,years,source:'Rookie draft',rookiePickKey:p.key,rookiePick:{year:p.year,round:p.round,originalId:p.originalId}}};
}
function planner(){
 if(!ctx.data){container.innerHTML=heading('Franchise planner','Waiting for league contracts.');return}
 const teams=ctx.data.teams||[];
 const account=String(ctx.franchiseId||ctx.session?.teamId||'');
 if(account&&account!==plannerAccountId){plannerAccountId=account;plannerChosen=false;plannerTab='roster';plannerOpenId='';plannerRookieKey='';}
 if(!plannerChosen&&account&&teams.some(t=>String(t[0])===account))plannerTeam=account;
 if(!teams.some(t=>String(t[0])===plannerTeam))plannerTeam=String(teams.find(t=>String(t[0])===account)?.[0]||teams[0]?.[0]||'');
 const plan=currentPlan(),minimums=getBands(),roster=plan?.roster||freshPlan().roster, a=assess(roster,minimums);
 const signed=roster.filter(p=>p.years>0||!Number.isInteger(p.years)||p.years<0),exp=roster.filter(p=>p.years===0);
 const pickData=plannerPicks(ctx,plannerTeam,roster),pickRows=pickData.remaining;
 const legacyRookies=roster.filter(p=>p.source==='Rookie'&&!p.rookiePickKey).length;
 const pickLabel=p=>p.year+' · Round '+p.round+' · '+(teams.find(t=>Number(t[0])===Number(p.originalId))?.[1]||'Franchise '+p.originalId);
 const mobileMoney=x=>a.unknown?'—':(x<0?'−$'+Math.abs(x).toFixed(1):dollars(x));
 const panel=(name,html)=>'<div class="de-plan-panel" data-planner-panel="'+name+'">'+html+'</div>';
 const mobileSummary='<div class="de-plan-mobile de-plan-summary"><div class="de-plan-cap-grid">'+[['Cap remaining',mobileMoney(a.available)],['Roster reserve',dollars(a.reserve)],['Spendable cap',mobileMoney(a.spendable)]].map(([label,value])=>'<div><small>'+escape(label)+'</small><strong>'+escape(value)+'</strong></div>').join('')+'</div><div class="de-plan-counts"><span>Signed: <b>'+a.signed+' / 22</b></span><span>RFA rights: <b>'+exp.length+'</b></span></div></div>';
 const tabs='<nav class="de-plan-mobile de-plan-tabs" aria-label="Roster planner sections">'+[['roster','Roster'],['rfa','RFA'],['add','Add'],['details','Details']].map(([key,label])=>'<button type="button" data-planner-tab-button="'+key+'" aria-pressed="'+(plannerTab===key)+'" class="'+(plannerTab===key?'active':'')+'">'+label+'</button>').join('')+'</nav>';
 container.innerHTML='<div class="de-planner" data-planner-view="'+plannerTab+'">'+heading('Franchise planner','Build a private 2027 offseason scenario using real contracts. No changes are submitted to the league.')
 +'<div class="de-toolbar de-plan-toolbar"><label>Franchise <select id="de-team">'+options(teams.map(t=>[t[0],t[1]]),plannerTeam)+'</select></label><button id="de-reset">Start fresh from contracts</button><button id="de-csv">Export scenario CSV</button><button type="button" class="de-plan-mobile de-plan-reset" data-planner-command="de-reset">Reset Plan</button></div>'
 +'<p class="muted de-plan-desktop">'+escape(source())+' · Scenario baseline: '+escape(plan?.asOf||ctx.data.sourceUpdated||'unknown')+'</p>'
 +(plan&&plan.asOf!==ctx.data.sourceUpdated?'<p class="de-notice">Saved scenario uses an earlier roster snapshot. It has not been silently changed; start fresh to use the latest contracts.</p>':'')
 +mobileSummary+'<p class="de-plan-mobile de-plan-provisional">2027 estimates · Simulation only'+(a.issues.length?' · <span class="de-plan-alert">'+a.issues.length+' planning issue'+(a.issues.length===1?'':'s')+'</span>':'')+'</p>'+tabs+'<p class="de-plan-mobile de-plan-flash" role="status">'+escape(flash)+'</p>'
 +'<div class="de-plan-panel" data-planner-panel="details"><div class="de-plan-mobile de-plan-source">'+escape(source())+' · Scenario baseline: '+escape(plan?.asOf||ctx.data.sourceUpdated||'unknown')+'</div><p class="de-plan-mobile de-plan-committed">Committed salary: <strong>'+escape(a.unknown?'Unresolved':dollars(a.salary))+'</strong></p><div class="de-notice">2027 veteran minimums are provisional planning estimates, not official values. No IR relief is applied. All signing / release / trade actions here are simulations, not legality checks for individual deals or retention restrictions. RFA rights are not signed roster spots until retained.</div>'
 +'<div class="de-plan-accounting">'+cards([['Committed salary',a.unknown?'Unresolved':dollars(a.salary)],['Cap remaining',a.unknown?'—':dollars(a.available)],['Roster minimum reserve',dollars(a.reserve)],['Spendable cap',a.unknown?'—':(a.spendable<0?'−$'+Math.abs(a.spendable).toFixed(1):dollars(a.spendable))],['Signed roster',a.signed+' / 22'],['Unsigned rights',exp.length]])+'</div>'
 +'<div class="de-split"><section class="card"><h3>Contract allocations</h3>'+[4,3,2].map(y=>'<div class="de-meter"><span>'+y+'yr</span><div class="de-track">'+Array.from({length:LIMIT[y]},(_,i)=>'<i class="'+(i<a.years[y]?'filled':'')+'"></i>').join('')+'</div><span>'+a.years[y]+' / '+LIMIT[y]+'</span></div>').join('')+'<p class="muted">Limits apply entering the season. Excess slots are flagged rather than hidden.</p></section><section class="card"><h3>Roster readiness</h3><p>'+a.open+' additional players needed to reach 18 · '+a.starterMissing+' starter vacancies</p><p>QB '+a.short.QB+' · RB '+a.short.RB+' · WR '+a.short.WR+' · TE '+a.short.TE+' · FLEX '+a.needFlex+'</p>'+(a.issues.length?'<ul class="de-warning">'+a.issues.map(x=>'<li>'+escape(x)+'</li>').join('')+'</ul>':'<p class="de-good">Scenario passes cap, reserve and contract-limit checks.</p>')+'</section></div>'
 +'<h3>Cap-only new signing limits</h3><div class="cards">'+POS.map(pos=>{const x=assess([...roster,{id:'quote',pos,salary:0,years:1}],minimums);return metric(pos+' maximum',a.unknown||x.signed>MAX||x.signed+x.starterMissing>MAX||x.spendable<minimums[pos]?'Unavailable':dollars(x.spendable))}).join('')+'</div><p class="muted">Estimates account for the reserve released when adding a player. They exclude MYC band, individual contract eligibility and outstanding auction offers; not permission to bid.</p>'
 +'<h3>Future contract obligations</h3><div class="card">'+[0,1,2,3].map(i=>{const x=assess(roster,minimums,i);return '<div class="de-meter"><span>'+ (2027+i)+'</span><div class="de-bar"><i style="width:'+Math.min(100,x.salary/CAP*100)+'%"></i></div><strong>'+escape(x.unknown?'Unresolved':dollars(x.salary))+'</strong></div>'}).join('')+'<p class="muted">Only signed scenario contracts; no future re-signings or automatic extensions assumed.</p></div>'
 +'</div>'+ '<div class="de-plan-panel" data-planner-panel="add"><h3>Simulate a free agent signing</h3><form id="de-add" class="de-toolbar card"><label>Player <input name="player" required maxlength="100"></label><label>Position <select name="pos">'+options(POS.map(p=>[p,p]),'QB')+'</select></label><label>Annual salary <input name="salary" required type="number" min="0.1" max="350" step="0.1"></label><label>Years <select name="years">'+options([1,2,3,4].map(y=>[y,y+'yr']),1)+'</select></label><button class="active">Add free agent</button></form>'+draftSigningPanel()+'</div>' 
 +'<p id="de-flash" role="status" class="muted de-plan-desktop">'+escape(flash)+'</p>'+panel('roster','<h3>Signed roster</h3>'+rosterTable(signed,false)+mobileRoster(signed,false))
 +panel('rfa','<h3>Expiring contracts / RFA rights</h3>'+rosterTable(exp,true)+mobileRoster(exp,true))
 +'<div class="de-plan-panel" data-planner-panel="details"><div class="de-plan-mobile de-plan-management"><button type="button" data-planner-goto-add>View owned draft picks'+(pickData.available?' ('+pickRows.length+')':'')+'</button></div>' 
 +'<details class="card"><summary>Adjust provisional veteran minimum assumptions</summary><form id="de-min" class="de-toolbar">'+POS.map(p=>'<label>'+p+' <input name="'+p+'" type="number" min="0.1" max="350" step="0.1" required value="'+minimums[p]+'"></label>').join('')+'<button>Save planning assumptions</button></form></details><div class="de-plan-mobile de-plan-management"><button type="button" data-planner-command="de-csv">Export scenario CSV</button></div></div></div>';
 function draftSigningPanel(){
  const note=!pickData.available?'Draft ownership is unavailable. Refresh or check the league sync.':!pickData.complete?'Draft ownership is incomplete. Only resolved picks reported for this franchise are shown.':pickData.source+' · 2027 picks can be used in this scenario; 2028 picks are listed for reference.';
  const list=pickRows.map(p=>{
   const open=plannerRookieKey===p.key,enabled=canSignPick(p),key=escape(p.key);
   return '<article class="de-plan-draft-card"><div class="de-plan-draft-head"><div><strong>'+escape(p.year+' · Round '+p.round)+'</strong><small>Original: '+escape(teams.find(t=>Number(t[0])===p.originalId)?.[1]||'Franchise '+p.originalId)+'</small>'+(p.status?'<small>'+escape(p.status)+'</small>':'')+'</div>'+(enabled?'<button type="button" class="de-plan-sign-rookie" data-rookie-open="'+key+'" aria-expanded="'+open+'">'+(open?'Close':'Sign Rookie')+'</button>':'<small>'+escape(p.year!==2027?'Future pick':'Ownership under review')+'</small>')+'</div>'+(enabled?'<form class="de-plan-rookie-form de-toolbar" data-rookie-form="'+key+'"'+(!open?' hidden':'')+'><label>Rookie name <input name="player" required maxlength="100" placeholder="Player name"></label><label>Position <select name="pos">'+options(POS.map(p=>[p,p]),'QB')+'</select></label><label>Annual salary <input name="salary" required type="number" min="0.1" max="350" step="0.1"></label><label>Years <select name="years">'+options([1,2,3,4].map(y=>[y,y+'yr']),1)+'</select></label><button type="submit" class="de-plan-sign-rookie">Sign Rookie</button></form>':'')+'</article>';
  }).join('');
  return '<section class="de-plan-draft"><h3>Owned draft picks'+(pickData.available?' ('+pickRows.length+')':'')+'</h3><p class="muted de-plan-draft-note">'+escape(note)+'</p>'+(legacyRookies?'<p class="de-notice">'+legacyRookies+' earlier simulated rookie signing(s) have no linked pick. Remove and re-sign using a pick to link them.</p>':'')+(list?'<div class="de-plan-draft-list">'+list+'</div>':pickData.available?'<p class="empty">No unused owned picks reported for this scenario.</p>':'')+'</section>';
 }
 function rosterTable(rows,isRfa){return '<div class="de-plan-desktop">'+(rows.length?'<div class="scroll"><table><thead><tr><th>Player</th><th>Pos</th><th>'+ (isRfa?'Previous salary':'2027 salary')+'</th><th>Years</th><th>Type</th><th>Scenario action</th></tr></thead><tbody>'+rows.map(p=>'<tr><td>'+escape(p.name)+'</td><td>'+escape(p.pos)+'</td><td>'+escape(dollars(p.salary))+'</td><td>'+p.years+'</td><td>'+escape(p.source+(p.rookiePick?' · '+pickLabel(p.rookiePick):''))+'</td><td>'+(isRfa?'<button data-retain="'+escape(p.id)+'">Plan retention</button> <button data-remove="'+escape(p.id)+'">Release rights</button>':'<button data-remove="'+escape(p.id)+'">Remove / trade out</button>')+'</td></tr>').join('')+'</tbody></table></div>':'<p class="empty">None.</p>')+'</div>'}
 function mobileRoster(rows,isRfa){
  return '<div class="de-plan-mobile de-plan-player-list">'+(rows.length?rows.map(p=>{
   const open=plannerOpenId===p.id, pid=escape(p.id), name=escape(p.name);
   const action=isRfa?'<button type="button" data-retain="'+pid+'">Plan retention</button><button type="button" data-remove="'+pid+'">Renounce rights</button>':'<button type="button" data-remove="'+pid+'">Remove / trade out</button>';
   return '<article class="de-plan-player" data-planner-player="'+pid+'"><div class="de-plan-player-top"><div><strong>'+name+'</strong><small>'+escape(p.pos)+' · '+(isRfa?'Prior: ':'')+escape(dollars(p.salary))+' · '+escape(p.years==null?'Years unknown':p.years+' yr')+'</small><small class="de-plan-player-source">'+escape(p.source+(p.rookiePick?' · '+pickLabel(p.rookiePick):''))+'</small></div>'+(!isRfa?'<button type="button" class="de-plan-menu" data-planner-menu="'+pid+'" aria-label="Actions for '+name+'" aria-expanded="'+open+'">&#8943;</button>':'')+'</div><div class="de-plan-player-actions'+(isRfa?' de-plan-rfa-actions':'')+'"'+(!isRfa&&!open?' hidden':'')+'>'+action+'</div></article>';
  }).join(''):'<p class="empty">None.</p>')+'</div>';
 }
 function selectTab(key){
  plannerTab=key;plannerOpenId='';plannerRookieKey='';syncRookieForms();const wrapper=container.querySelector('.de-planner');wrapper.dataset.plannerView=key;
  container.querySelectorAll('[data-planner-tab-button]').forEach(b=>{const selected=b.dataset.plannerTabButton===key;b.setAttribute('aria-pressed',String(selected));b.classList.toggle('active',selected)});
  syncMenus();
 }
 function syncMenus(){container.querySelectorAll('[data-planner-menu]').forEach(b=>{const open=plannerOpenId===b.dataset.plannerMenu;b.setAttribute('aria-expanded',String(open));b.closest('.de-plan-player').querySelector('.de-plan-player-actions').hidden=!open})}
 function syncRookieForms(){
  container.querySelectorAll('[data-rookie-open]').forEach(b=>{const open=plannerRookieKey===b.dataset.rookieOpen;b.setAttribute('aria-expanded',String(open));b.textContent=open?'Close':'Sign Rookie'});
  container.querySelectorAll('[data-rookie-form]').forEach(f=>{f.hidden=plannerRookieKey!==f.dataset.rookieForm});
 }
 container.querySelectorAll('[data-rookie-open]').forEach(b=>b.onclick=()=>{plannerRookieKey=plannerRookieKey===b.dataset.rookieOpen?'':b.dataset.rookieOpen;syncRookieForms()});
 container.querySelectorAll('[data-planner-goto-add]').forEach(b=>b.onclick=()=>selectTab('add'));
 container.querySelectorAll('[data-rookie-form]').forEach(form=>form.onsubmit=e=>{
  e.preventDefault();const latest=currentPlan(),latestRoster=latest?.roster||freshPlan().roster,pick=plannerPicks(ctx,plannerTeam,latestRoster).remaining.find(p=>p.key===form.dataset.rookieForm),f=new FormData(form);
  const result=makeRookie(pick,{name:f.get('player'),pos:f.get('pos'),salary:f.get('salary'),years:f.get('years')},latestRoster);
  if(result.error){flash=result.error;draw();return}
  plannerRookieKey='';savePlan({...latest||freshPlan(),roster:[...latestRoster,result.player]});flash='Rookie signed in scenario. Pick '+pickLabel(pick)+' is now used.';draw();
 });
 container.querySelectorAll('[data-planner-tab-button]').forEach(b=>b.onclick=()=>selectTab(b.dataset.plannerTabButton));
 container.querySelectorAll('[data-planner-menu]').forEach(b=>b.onclick=()=>{plannerOpenId=plannerOpenId===b.dataset.plannerMenu?'':b.dataset.plannerMenu;syncMenus()});
 container.querySelectorAll('[data-planner-command]').forEach(b=>b.onclick=()=>container.querySelector('#'+b.dataset.plannerCommand)?.click());
 container.querySelector('#de-team').onchange=e=>{plannerTeam=e.target.value;plannerChosen=true;plannerOpenId='';plannerRookieKey='';flash='';draw()};
 container.querySelector('#de-reset').onclick=()=>{if(!plan||confirm('Replace this saved scenario with current contracts?')){plannerOpenId='';plannerRookieKey='';savePlan(freshPlan());draw()}};
 container.querySelector('#de-add').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target),p={id:'sim-'+Date.now()+'-'+Math.random().toString(36).slice(2),name:String(f.get('player')??'').trim(),pos:f.get('pos'),salary:Number(f.get('salary')),years:Number(f.get('years')),source:'Signing'};if(!p.name||p.name.length>100||!POS.includes(p.pos)||!validNum(p.salary)||p.salary<=0||p.salary>350||!Number.isInteger(p.years)||p.years<1||p.years>4)return;if(roster.some(r=>r.name.toLowerCase()===p.name.toLowerCase())){flash='Player already exists; use Plan retention for an expiring contract.';draw();return}savePlan({...plan||freshPlan(),roster:[...roster,p]});draw()};
 container.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{const p=roster.find(r=>r.id===b.dataset.remove);if(!p)return;if(confirm('Remove '+p.name+' from this simulation? '+(p.rookiePickKey?'The linked pick will return to your unused owned picks if still owned.':'A real release or trade may be restricted.'))){savePlan({...plan||freshPlan(),roster:roster.filter(r=>r.id!==p.id)});plannerOpenId='';if(p.rookiePickKey)flash='Rookie removed from the scenario; linked pick restored if still owned.';draw()}});
 container.querySelectorAll('[data-retain]').forEach(b=>b.onclick=()=>{const p=roster.find(r=>r.id===b.dataset.retain);if(!p)return;const value=prompt('Proposed annual salary for '+p.name, String(minimums[p.pos]||''));if(value===null)return;const y=prompt('Proposed contract years (1–4)','1');if(y===null)return;const salary=Number(value),years=Number(y);if(!value.trim()||!validNum(salary)||salary<minimums[p.pos]||salary>350||!Number.isInteger(years)||years<1||years>4){flash='Enter a salary at or above veteran minimum and 1–4 years.';draw();return}savePlan({...plan||freshPlan(),roster:roster.map(r=>r.id===p.id?{...r,salary,years,source:'Planned RFA retention'}:r)});draw()});
 container.querySelector('#de-min').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target),m=Object.fromEntries(POS.map(p=>[p,Number(f.get(p))]));if(POS.every(p=>validNum(m[p])&&m[p]>0)){write('minimums',m);flash='Planning minimums saved; not official.';draw()}};
 container.querySelector('#de-csv').onclick=()=>download('Dynasty_Elite_2027_scenario.csv',[['Player','Position','Salary','Years','Type','Rookie pick'],...roster.map(p=>[p.name,p.pos,p.salary,p.years,p.source,p.rookiePick?pickLabel(p.rookiePick):''])]);
}
function download(name,rows){const quote=x=>'"'+String(x??'').replace(/^[=+@-](?=\D)/,"'$&").replace(/"/g,'""')+'"';const blob=new Blob([rows.map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function research(){
 const dedicated=mode==='watchlist',ws=root.DEWatchlist?.snapshot()||{status:'signedout',items:[],busy:false},ready=ws.status==='ready',watch=ready?ws.items.map(p=>p.id):[],enabled=ready&&!ws.busy;
 const retry=()=>root.DEWatchlist?.ensure(true);
 if(dedicated&&!ready){
  container.innerHTML=heading('My Watchlist','Private to your Dynasty Elite account.')+(ws.status==='signedout'?'<p>Sign in as a league owner to view and manage your watchlist.</p><a class="action-link" href="auth-pilot/">Sign in</a>':ws.status==='unavailable'?'<p class="warn">'+escape(ws.error||'Watchlist unavailable')+'</p><button id="de-watch-retry">Retry watchlist</button>':'<p role="status">Loading your watchlist…</p>');
  const b=container.querySelector('#de-watch-retry');if(b)b.onclick=retry;return
 }
 const contracts=active(ctx.data), cmap=new Map(contracts.map(r=>[String(r[0]),r])), players=new Map((ctx.players||[]).map(p=>[String(p.id),p]));
 for(const r of contracts)if(!players.has(String(r[0])))players.set(String(r[0]),{id:String(r[0]),name:r[2],pos:r[3],team:ctx.data?.teams?.find(t=>String(t[0])===teamId(r))?.[1],rostered:true});
 for(const p of ws.items||[])if(!players.has(p.id))players.set(p.id,{...p,team:'Roster status unavailable',savedOnly:true});
 const v=ctx.poolReady?valuation([...players.values()],contracts):{}, search=filter.toLowerCase().trim();
 let all=[...players.values()].filter(p=>(!researchPos||p.pos===researchPos)&&(!search||[p.name,p.team,p.pos].join(' ').toLowerCase().includes(search))&&(!(dedicated||watchOnly)||watch.includes(String(p.id))));
 const efficiency=p=>{const r=cmap.get(String(p.id));return r&&Number(r[5])>0&&validNum(p.points)?p.points/Number(r[5]):null};
 all.sort((a,b)=>{if(researchSort==='name')return a.name.localeCompare(b.name);const x=researchSort==='efficiency'?efficiency(a):a.points,y=researchSort==='efficiency'?efficiency(b):b.points;return (validNum(y)?y:-1)-(validNum(x)?x:-1)||a.name.localeCompare(b.name)});
 const selected=(!dedicated||watch.includes(researchId))?players.get(researchId):null,r=selected&&cmap.get(researchId),ask=selected&&opening(selected.points,v[selected.pos]?.band),trade=selected&&ctx.tradeProfileChoice?.(researchId);
 container.innerHTML=(dedicated?heading('My Watchlist','Private to your Dynasty Elite account · '+watch.length+' saved players.'):heading('Player research','Research current contracts, scoring, provisional asking prices and compare production per salary dollar.'))+(dedicated?'<a class="action-link" href="#research">Find more players</a> <button id="de-watch-retry">Refresh watchlist</button>':'<p class="de-watchlist-notice"><a href="#watchlist">My Watchlist</a> · '+escape(ready?'Saved to your account':ws.status==='signedout'?'Sign in to save players':ws.status==='unavailable'?ws.error:'Loading watchlist…')+(ws.status==='unavailable'?' <button id="de-watch-retry">Retry watchlist</button>':'')+'</p>')
 +'<div class="de-toolbar"><label>Search <input id="de-search" data-de-focus value="'+escape(filter)+'" placeholder="Player or franchise"></label><label>Position <select id="de-pos">'+options([['','All positions'],...POS.map(p=>[p,p])],researchPos)+'</select></label><label>Sort <select id="de-sort">'+options([['points','Season points'],['efficiency','Points per salary dollar'],['name','Name']],researchSort)+'</select></label>'+(dedicated?'':'<label><input id="de-watch-only" type="checkbox" '+(watchOnly?'checked':'')+' '+(!ready?'disabled':'')+'> Watchlist only</label>')+'<button id="de-refresh">Refresh player data</button></div><p class="muted">'+escape(source())+' · '+(ctx.poolReady?'Retrieved ESPN pool; coverage not guaranteed exhaustive.':'Full ESPN scoring unavailable or loading; missing metrics remain blank.')+'</p>'
 +(selected?'<section class="card de-profile"><div class="de-toolbar"><h3>'+escape(selected.name)+'</h3><div class="de-profile-actions"><button id="de-watch-selected" '+(!enabled?'disabled':'')+'>'+(watch.includes(researchId)?'Remove from watchlist':'Add to watchlist')+'</button>'+(trade?'<button id="de-profile-trade" type="button">'+escape(trade.owner===trade.mine?'Trade Player':'Trade For')+'</button>':'')+'</div><button id="de-close">Close profile</button></div><p>'+escape(selected.pos)+' · '+escape(selected.team||'Unrostered')+'</p>'+cards([['Contract salary',r&&r[5]!=null&&r[5]!==''?dollars(Number(r[5])):'—'],['Years remaining (2026)',r?.[4]??'—'],['2026 fantasy points',validNum(selected.points)?selected.points.toFixed(2):'—'],['Points per dollar',validNum(efficiency(selected))?efficiency(selected).toFixed(2):'—'],['2027 RFA estimate',ask?dollars(ask.salary)+' / '+ask.years+'yr':'—'],['Tag status',r?.[7]??'—']])+'<p class="muted">RFA estimate is a performance benchmark, not a contract extension or eligibility ruling. UFA starts at vet minimum.</p><h3>Recorded contract events</h3>'+table(['Date','Action','Salary'],(ctx.data?.events||[]).filter(e=>String(e[1])===researchId||e[2]===selected.name).slice().reverse().map(e=>[e[0],e[3],e[6]]))+'<h3>Rookie draft record</h3>'+table(['Year','Pick','Round','Franchise','Salary','Player','Years','Trade recipient'],(ctx.data?.rookieHistory?.rows||[]).filter(e=>String(e[5]).toLowerCase()===selected.name.toLowerCase()))+'</section>':'')
 +'<p>'+all.length+' matching players · showing first '+Math.min(dedicated?200:150,all.length)+'; search to narrow.</p><div class="scroll"><table><thead><tr><th>Player</th><th>Pos</th><th>Franchise</th><th>Salary</th><th>FPTS</th><th>FPTS / $</th><th>Watch</th></tr></thead><tbody>'+all.slice(0,dedicated?200:150).map(p=>{const r=cmap.get(String(p.id)),eff=efficiency(p);return '<tr><td><button class="de-text-button" data-player="'+escape(p.id)+'">'+escape(p.name)+'</button></td><td>'+escape(p.pos)+'</td><td>'+escape(p.team||'—')+'</td><td>'+escape(r&&r[5]!=null&&r[5]!==''?dollars(Number(r[5])):'—')+'</td><td>'+escape(validNum(p.points)?p.points.toFixed(2):'—')+'</td><td>'+escape(validNum(eff)?eff.toFixed(2):'—')+'</td><td><button '+(!enabled?'disabled':'')+' aria-label="'+escape((watch.includes(String(p.id))?'Remove ':'Watch ')+p.name)+'" data-watch="'+escape(p.id)+'">'+(watch.includes(String(p.id))?'★':'☆')+'</button></td></tr>'}).join('')+'</tbody></table></div>';
 const setWatch=id=>{const p=players.get(String(id));if(p&&enabled)void root.DEWatchlist.toggle(p)};const retryButton=container.querySelector('#de-watch-retry');if(retryButton)retryButton.onclick=retry;
 container.querySelector('#de-search').oninput=e=>{filter=e.target.value;draw()};container.querySelector('#de-pos').onchange=e=>{researchPos=e.target.value;draw()};container.querySelector('#de-sort').onchange=e=>{researchSort=e.target.value;draw()};const watchFilter=container.querySelector('#de-watch-only');if(watchFilter)watchFilter.onchange=e=>{watchOnly=e.target.checked;draw()};
 container.querySelector('#de-refresh').onclick=()=>ctx.refreshPlayers(true);
 container.querySelectorAll('[data-player]').forEach(b=>{b.onclick=()=>{researchId=b.dataset.player;draw();container.querySelector('.de-profile')?.scrollIntoView({block:'nearest'})};const p=players.get(b.dataset.player),newsButton=root.DEPlayerSignals?.button(p?.news,p?.name);if(newsButton)b.parentNode.append(newsButton)});
 container.querySelectorAll('[data-watch]').forEach(b=>b.onclick=()=>setWatch(b.dataset.watch));
 if(selected){const profile=container.querySelector('.de-profile .de-toolbar');const newsButton=root.DEPlayerSignals?.button(selected.news,selected.name);if(profile&&newsButton)profile.append(newsButton);if(profile&&/^\d{1,13}$/.test(researchId)){const a=document.createElement('a');a.href='https://www.espn.com/nfl/player/_/id/'+researchId;a.target='_blank';a.rel='noopener noreferrer';a.textContent='ESPN player page';profile.append(a)}const tradeButton=container.querySelector('#de-profile-trade');if(tradeButton)tradeButton.onclick=()=>ctx.startProfileTrade?.(researchId);container.querySelector('#de-watch-selected').onclick=()=>setWatch(researchId);container.querySelector('#de-close').onclick=()=>{researchId='';draw()}}
}
function values(){
 const contracts=active(ctx.data), result=valuation(ctx.players||[],contracts);
 const exp=contracts.filter(r=>Number(r[4])===1), pool=new Map((ctx.players||[]).map(p=>[String(p.id),p])), openings=exp.map(r=>{const p=pool.get(String(r[0]));const a=opening(p?.points,result[r[3]]?.band);return [r[2],r[3],p?.points??null,a?.salary??null,a?.years??null,r[7]]});
 const missing=openings.filter(r=>r[2]===null).length;
 container.innerHTML=heading('Annual valuation preview','2027 provisional values · read-only test; official calculation must use final Week 18 scoring and verified ending contracts.')
 +'<div class="de-notice">No publish or sign action exists here. ESPN scoring period '+escape(ctx.week??'unknown')+' is not proof that Week 18 is complete. Verify data coverage and final contracts before using these numbers.</div><div class="de-toolbar"><button id="de-refresh">Refresh scoring</button><button id="de-export" '+(!ctx.poolReady||!ctx.data?'disabled':'')+'>Export RFA preview CSV</button><span class="muted">'+escape(source())+'</span></div>'
 +(!ctx.poolReady||!ctx.data?'<p class="empty">Waiting for a verified retrieved ESPN player pool and contract data. No provisional salary bands are shown until it is available.</p>':''
 +table(['Position','Scored players','Veteran min','2yr+','3yr+','4yr','Tag'],POS.map(p=>[p,result[p].count,...(result[p].band||[null,null,null,null]).map(dollars),dollars(result[p].tag)]))
 +'<p class="muted">Veteran minimum = average positional rank band × 10%. Thresholds use raw minimum × 2, 2.5, 3.5; each rounded to the nearest tenth. Tags use continuing contracts only or greater 2027 asking values, one entry per player.</p>'
 +POS.map(p=>{const v=result[p];return '<details class="card de-detail"><summary>'+p+' valuation audit · '+v.lo+'–'+v.hi+' · '+v.count+' scored players</summary><p>Unrounded vet min: '+escape(v.raw===null?'Unavailable':v.raw.toFixed(6))+'</p>'+table(['Rank','Player','2026 FPTS'],v.tier.map((r,i)=>[v.lo+i,r.name,r.points]))+'<h3>Franchise tag contributors</h3>'+table(['Player','Continuing salary','Scoring value','2027 asking benchmark','Value used'],v.top.map(r=>[r.name,dollars(r.salary),dollars(r.performance),dollars(r.ask),dollars(r.value)]))+'</details>'}).join('')
 +'<h3>Expiring contracts · '+openings.length+' candidates</h3><p class="muted">'+missing+' missing scoring records. Tagged-player eligibility and offseason roster changes require review.</p>'+table(['Player','Pos','FPTS','RFA asking','Min years','Current tag'],openings.sort((a,b)=>(b[3]??-1)-(a[3]??-1)).map(r=>[r[0],r[1],r[2]??'—',dollars(r[3]),r[4]??'—',r[5]])));
 container.querySelector('#de-refresh').onclick=()=>ctx.refreshPlayers(true);container.querySelector('#de-export').onclick=()=>download('Dynasty_Elite_2027_valuation_preview.csv',[['Player','Position','2026 FPTS','Provisional RFA asking','Minimum years','Current tag'],...openings]);
}
const DEADLINES=['Final scoring (Week 18 complete)','Franchise tag deadline','Rookie draft','Rookie contract assignment deadline','RFA initial bidding opens','RFA initial bidding closes','RFA live auction','RFA retention deadline','UFA initial bidding opens','UFA initial bidding closes','UFA live auction','UFA roster compliance deadline','Start of 2027 season','Trade deadline'];
function calendar(){
 const dates=read('calendar',{});container.innerHTML=heading('League calendar','Personal planning dates. Official dates remain commissioner-announced; no unconfirmed dates are populated.')
 +'<div class="de-notice">These dates are stored in this browser only. They do not control actual auction phases or retention locks. No reminders are sent.</div><form id="de-calendar"><div class="de-calendar">'+DEADLINES.map(t=>'<label class="card"><span>'+escape(t)+'</span><input aria-label="'+escape(t)+'" name="'+escape(t)+'" type="date" value="'+escape(dates[t]||'')+'"></label>').join('')+'</div><div class="de-toolbar"><button class="active">Save my dates</button><button type="button" id="de-clear">Clear dates</button><span role="status">'+escape(flash)+'</span></div></form>';
 container.querySelector('#de-calendar').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);flash=write('calendar',Object.fromEntries(DEADLINES.map(t=>[t,f.get(t)])))?'Dates saved on this device.':'Dates saved for this session only.';draw()};container.querySelector('#de-clear').onclick=()=>{if(confirm('Clear personal planning dates?')){write('calendar',{});flash='';draw()}};
}
function buying(){
 if(!ctx.data){container.innerHTML=heading('Opponent buying power','Waiting for contract data.');return}
 const min=getBands(),rows=ctx.data.teams.map(t=>{const rs=baseline(ctx.data,t[0]),a=assess(rs,min);return {t,a,rights:rs.filter(p=>p.years===0).length}}).sort((a,b)=>b.a.spendable-a.a.spendable);
 container.innerHTML=heading('Opponent buying power','Baseline 2027 outlook across all 12 franchises, before rookies, tags, RFA or UFA moves.')+'<p class="muted">'+escape(source())+' · Offseason IR relief disabled · Personal provisional veteran minimum assumptions.</p>'+table(['Franchise','Returning players','RFA rights','Committed salary','Cap remaining','RMCW','Spendable cap','2yr','3yr','4yr','Readiness'],rows.map(({t,a,rights})=>[t[1],a.signed,rights,a.unknown?'—':dollars(a.salary),a.unknown?'—':a.available.toFixed(1),dollars(a.reserve),a.unknown?'—':a.spendable.toFixed(1),a.years[2]+'/5',a.years[3]+'/3',a.years[4]+'/2',a.issues.join('; ')||'Within projected limits']))+'<p class="muted">This is not live shared-auction spending power: fictional pilot rosters and future actual signings are not reflected.</p>';
}
const api={mount,openPlayer,baseline,assess,valuation,opening,DEFAULT,plannerPicks,makeRookie,pickKey};if(typeof module==='object'&&module.exports)module.exports=api;else root.DynastyTools=api;
})(typeof window!=='undefined'?window:globalThis);
