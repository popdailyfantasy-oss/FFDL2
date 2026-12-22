/* FFDL II V14.0 — Read-only season rollover preview. */
(()=>{
'use strict';
const CAP=35000,MIN=18,MAX=22,LIMITS={4:2,3:3,2:5};
const arr=x=>Array.isArray(x)?x:[];
const int=x=>typeof x==='number'&&Number.isSafeInteger(x);
const id=x=>(typeof x==='number'||typeof x==='string'&&/^\d+$/.test(x))&&Number.isSafeInteger(Number(x))&&Number(x)>0?Number(x):null;
const tid=x=>id(x)>=1&&id(x)<=12?id(x):null;
const cents=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0?Math.round(x*100):null;
const signedCents=x=>typeof x==='number'&&Number.isFinite(x)?Math.round(x*100):null;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cash=x=>int(x)?(x<0?'−$':'$')+(Math.abs(x)/100).toFixed(2):'—';
const fmt=x=>x==null?'—':String(x);
const upper=x=>String(x??'').trim().toUpperCase();
const tagInfo=x=>['TAGGED','FRANCHISE TAG','FRANCHISE TAGGED'].includes(upper(x))?'Tagged':upper(x)==='NOT TAGGED'?'Not tagged':null;
const knownPosition=x=>['QB','RB','WR','TE'].includes(upper(x));
const issue=(a,s)=>{if(!a.includes(s))a.push(s)};
function sourceFresh(data,live,now){
 let raw=String(data?.sourceUpdated??'');
 // The Apps Script feed normally emits timestamps with an explicit offset.
 // Timestamp without offset is not sufficient to certify freshness.
 if(!/(?:Z|[+-]\d\d:\d\d)$/i.test(raw))return false;
 const time=Date.parse(raw);return !!live&&Number.isFinite(time)&&now-time<=48*3600000&&time-now<=15*60000;
}
function preview(data,context={},now=Date.now()){
 const global=[],teamMap=new Map(),season=int(data?.season)&&data.season>=2000&&data.season<=2100?data.season:null;
 if(!season)issue(global,'Invalid or missing source season. Rollover year cannot be confirmed.');
 for(const r of arr(data?.teams)){
  const t=tid(r?.[0]);if(!t||teamMap.has(t)){issue(global,'Team mapping contains an invalid or duplicate franchise ID.');continue}
  teamMap.set(t,{id:t,name:String(r[1]||'Team '+t),rosterCount:int(r[7])&&r[7]>=0?r[7]:null});
 }
 if(teamMap.size!==12)issue(global,'Expected 12 unique franchises; received '+teamMap.size+'.');
 const all=new Map(Array.from({length:12},(_,i)=>[i+1,{...(teamMap.get(i+1)||{id:i+1,name:'Team '+(i+1),rosterCount:null}),players:[],issues:[],unresolved:[]}]));
 const playerGroups=new Map(),capRows=new Map(),unassigned=[];
 for(const r of arr(data?.players)){
  if(!Array.isArray(r)){issue(global,'Invalid player record.');continue}
  const own=tid(r[1]),actual=tid(r[10]),player=id(r[0]),status=upper(r[9]),name=String(r[2]||'Unknown player');
  if(status!=='ACTIVE'){
   if(actual){issue(all.get(actual).issues,name+' has a roster assignment but is not marked ACTIVE.');all.get(actual).unresolved.push(name)}
   else if(!status&&own){issue(all.get(own).issues,name+' has no contract status.');all.get(own).unresolved.push(name)}
   continue
  }
  if(!own||!actual||own!==actual){
   const msg=name+' has an unresolved contract/roster franchise assignment.';
   if(own){issue(all.get(own).issues,msg);all.get(own).unresolved.push(name)}
   if(actual&&actual!==own){issue(all.get(actual).issues,msg);all.get(actual).unresolved.push(name)}
   if(!own&&!actual)unassigned.push(name);
   // Do not attribute rights or salary to a franchise when assignment is unverified.
   if(!own)continue;
  }
  const p={id:player,owner:own,actual,name,position:upper(r[3]),years:int(r[4])&&r[4]>=1&&r[4]<=4?r[4]:null,salary:cents(r[5]),tag:tagInfo(r[7]),injury:upper(r[6]),errors:[]};
  if(!player)issue(p.errors,'missing player ID');
  if(!r[2])issue(p.errors,'missing name');
  if(!knownPosition(p.position))issue(p.errors,'unknown position');
  if(p.years===null)issue(p.errors,'invalid contract length');
  if(p.salary===null)issue(p.errors,'missing or invalid salary');
  if(p.tag===null)issue(p.errors,'unverified franchise tag');
  if(p.tag==='Tagged'&&p.years!==1)issue(p.errors,'tagged contract is not one year');
  if(!actual||actual!==own)issue(p.errors,'roster assignment does not match contract');
  if(player){if(!playerGroups.has(player))playerGroups.set(player,[]);playerGroups.get(player).push(p)}
  all.get(own).players.push(p);
 }
 if(unassigned.length)issue(global,unassigned.length+' active player record(s) cannot be attributed to any franchise.');
 for(const group of playerGroups.values())if(group.length>1)for(const p of group)issue(p.errors,'duplicate active contract');
 for(const r of arr(data?.cap)){const t=tid(r?.[0]);if(!t){issue(global,'Invalid salary cap record.');continue}if(!capRows.has(t))capRows.set(t,[]);capRows.get(t).push(r)}
 const teams=[];
 for(const t of all.values()){
  const players=t.players,valid=players.filter(p=>!p.errors.length),unresolved=players.filter(p=>p.errors.length);
  for(const p of unresolved){issue(t.issues,p.name+': '+p.errors.join(', ')+'.');t.unresolved.push(p.name)}
  if(t.rosterCount===null)issue(t.issues,'Sheet roster count unavailable.');
  else if(t.rosterCount!==players.length)issue(t.issues,'Roster count '+t.rosterCount+' differs from '+players.length+' active contract records.');
  const caps=capRows.get(t.id)||[],cap=caps.length===1?caps[0]:null;
  const total=players.every(p=>p.salary!==null)?players.reduce((a,p)=>a+p.salary,0):null;
  const currentGross=cap?cents(cap[2]):null,currentRelief=cap?cents(cap[3]):null,currentAdjusted=cap?cents(cap[4]):null,currentRoom=cap?signedCents(cap[5]):null;
  if(!cap)issue(t.issues,'Expected exactly one salary cap record.');
  else{
   if(cap[6]!==0||upper(cap[7])!=='CALCULATED')issue(t.issues,'Current sheet cap calculation has unresolved records.');
   if(total===null||total!==currentGross)issue(t.issues,'Current gross salary does not reconcile to active contracts.');
   if(currentRelief===null||currentGross===null||currentAdjusted===null||currentRoom===null||currentRelief>currentGross||currentGross-currentRelief!==currentAdjusted||CAP-currentAdjusted!==currentRoom)issue(t.issues,'Current sheet cap and relief totals do not reconcile.');
  }
  const carry=valid.filter(p=>p.years>1).map(p=>({...p,nextYears:p.years-1})),rfa=valid.filter(p=>p.years===1).map(p=>({...p,nextYears:0}));
  const complete=!!season&&global.length===0&&t.issues.length===0;
  const carrySalary=complete?carry.reduce((s,p)=>s+p.salary,0):null,expiringSalary=complete?rfa.reduce((s,p)=>s+p.salary,0):null;
  const counts=Object.fromEntries([4,3,2,1].map(y=>[y,carry.filter(p=>p.nextYears===y).length]));
  const excess=[4,3,2].filter(y=>counts[y]>LIMITS[y]).map(y=>({years:y,count:counts[y],limit:LIMITS[y],over:counts[y]-LIMITS[y]}));
  const vacancies=complete?Math.max(0,MAX-carry.length):null;
  const needed=complete?Math.max(0,MIN-carry.length):null;
  const space=complete?CAP-carrySalary:null;
  const status=!complete?'Needs review':space<0||carry.length>MAX||excess.length?'Planning issue':'Within projected limits';
  teams.push({...t,valid,carry,rfa,unresolved:[...new Set(t.unresolved)],complete,carrySalary,expiringSalary,currentGross,currentRelief,currentAdjusted,currentRoom,counts,excess,vacancies,needed,space,status});
 }
 const fresh=sourceFresh(data,context.live,now),complete=teams.every(t=>t.complete);
 const sum=key=>complete?teams.reduce((s,t)=>s+t[key],0):null;
 const totalRfa=teams.reduce((s,t)=>s+t.rfa.length,0),totalCarry=teams.reduce((s,t)=>s+t.carry.length,0);
 return {season,nextSeason:season?season+1:null,teams,global,fresh,complete,totalRfa,totalCarry,totalSalary:sum('carrySalary'),totalExpiring:sum('expiringSalary'),ready:teams.filter(t=>t.status==='Within projected limits').length,problems:teams.filter(t=>t.status==='Planning issue').length,review:teams.filter(t=>t.status==='Needs review').length};
}
const state={root:null,ctx:{},selected:null,manual:false,rfaTeam:'all',position:'all',query:'',order:'salary'};
const $=x=>state.root?.querySelector('#'+x);
const card=(label,value)=>'<div class="card os-metric"><small>'+esc(label)+'</small><div class="big">'+esc(value)+'</div></div>';
const statusBadge=(t,fresh)=>'<span class="os-badge '+(t.status==='Needs review'?'os-warn':t.status==='Planning issue'?'os-alert':fresh?'os-good':'os-neutral')+'">'+esc(t.status)+'</span>';
function tabular(head,rows,empty='No records to display.'){
 if(!rows.length)return '<p class="empty">'+esc(empty)+'</p>';
 return '<div class="scroll" tabindex="0" role="region" aria-label="'+esc(head.join(', '))+'"><table><thead><tr>'+head.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(fmt(v))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function detail(t,fresh){
 const c=t.complete;
 const rows=t.carry.slice().sort((a,b)=>b.nextYears-a.nextYears||b.salary-a.salary||a.name.localeCompare(b.name)).map(p=>[p.name,p.position,cash(p.salary),p.years,p.nextYears,p.injury||'—']);
 const exp=t.rfa.slice().sort((a,b)=>b.salary-a.salary||a.name.localeCompare(b.name)).map(p=>[p.name,p.position,cash(p.salary),p.tag,'Potential RFA']);
 const myc=[4,3,2,1].map(y=>[y+' yr',c?t.counts[y]:null,LIMITS[y]??'No MYC limit',c&&LIMITS[y]!==undefined?Math.max(0,t.counts[y]-LIMITS[y]):null]);
 let h='<section class="card os-detail"><div class="os-heading"><h3>'+esc(t.name)+'</h3>'+statusBadge(t,fresh)+'</div>';
 if(t.issues.length)h+='<div class="os-review"><strong>Data to reconcile before using totals</strong><ul>'+t.issues.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div>';
 h+='<div class="os-grid">'+card('Next-year signed players',c?t.carry.length:'—')+card('Potential RFAs',c?t.rfa.length:t.rfa.length+' verified')+card('Carried salary',cash(t.carrySalary))+card('Projected cap room',cash(t.space))+'</div>';
 h+='<h3>Projected cap position</h3>'+tabular(['Calculation','Amount'],[['Current gross contract salary',cash(t.currentGross)],['Current in-season IR relief (ends at rollover)',cash(t.currentRelief)],['Current adjusted salary',cash(t.currentAdjusted)],['Current expiring salary removed',cash(t.expiringSalary)],['Next-season carried salary (no IR relief)',cash(t.carrySalary)],['Salary cap',cash(CAP)],['Room before any tags, signings or draft charges',cash(t.space)]]);
 h+='<h3>Projected roster & contract limits</h3>'+tabular(['Metric','Projected'],[['Signed returning players',c?t.carry.length:null],['Open signed-roster places (maximum 22)',t.vacancies],['Additional signings needed to reach 18 by end of UFA',t.needed],['Offseason minimum before end of UFA','None'],['Offseason IR relief','$0.00']]);
 if(c&&t.space<0)h+='<p class="os-alert">Projected salary exceeds $350. Resolve before offseason compliance; multi-year contracts cannot be released.</p>';
 if(c&&t.carry.length>MAX)h+='<p class="os-alert">Projected signed roster exceeds 22.</p>';
 h+=tabular(['Remaining years','Projected contracts','Season-entry limit','Excess'],myc);
 if(c&&t.excess.length)h+='<p class="os-warn">Projected MYC overages: '+esc(t.excess.map(x=>x.over+' excess '+x.years+'-year').join(', '))+'. Existing in-season overages may need a commissioner-approved grace period before the rookie draft. No additional overages may be created in the offseason.</p>';
 h+='<h3>Contracts carrying forward</h3>'+tabular(['Player','Pos','Salary','Current years','Next years','Injury'],rows,'No verified continuing contracts.');
 h+='<h3>Expiring contracts & potential RFA rights</h3>'+tabular(['Player','Pos','Current salary','Current tag','Projected rights'],exp,'No verified expiring contracts.');
 h+='<p class="muted">All rostered one-year deals expire, including current franchise tags. RFA rights depend on the final end-of-season roster and are not yet official. A player cut before RFA ends goes to UFA; an unrostered player at season end bypasses RFA. No new salary or contract length has been assigned.</p></section>';
 return h;
}
function rfaTable(report){
 const q=state.query.trim().toLowerCase();
 let rows=report.teams.flatMap(t=>t.rfa.map(p=>({...p,team:t.name,teamId:t.id,complete:t.complete}))).filter(p=>(state.rfaTeam==='all'||Number(state.rfaTeam)===p.teamId)&&(state.position==='all'||state.position===p.position)&&(!q||(p.name+' '+p.team).toLowerCase().includes(q)));
 rows.sort((a,b)=>state.order==='name'?a.name.localeCompare(b.name):state.order==='team'?a.team.localeCompare(b.team)||a.name.localeCompare(b.name):b.salary-a.salary||a.name.localeCompare(b.name));
 return '<p class="muted">'+rows.length+' matching potential RFAs · salary is the current contract, not the next asking price.</p>'+tabular(['Player','Franchise','Pos','Current salary','Current tag','RFA preview'],rows.map(p=>[p.name,p.team,p.position,cash(p.salary),p.tag,p.complete?'Potential RFA':'Team data needs review']),'No matching verified expiring contracts.');
}
function draw(){
 if(!state.root?.isConnected)return;
 if(!state.ctx.data){state.root.innerHTML='<h2>Offseason Headquarters</h2><p role="status">Waiting for league contract data.</p>';return}
 const r=preview(state.ctx.data,state.ctx),teams=r.teams,own=Number(state.ctx.session?.teamId);
 if(!state.manual&&teams.some(x=>x.id===own))state.selected=own;
 if(!teams.some(t=>t.id===state.selected))state.selected=teams[0].id;
 const current=teams.find(t=>t.id===state.selected);
 const summaryRows=teams.map(t=>'<tr><td><button type="button" class="os-team" data-os-team="'+t.id+'" aria-pressed="'+(t.id===state.selected)+'">'+esc(t.name)+'</button></td><td>'+statusBadge(t,r.fresh)+'</td><td>'+esc(fmt(t.rosterCount))+'</td><td>'+esc(t.complete?t.carry.length:'—')+'</td><td>'+esc(t.complete?t.rfa.length:'—')+'</td><td>'+esc(cash(t.carrySalary))+'</td><td class="'+(t.space<0?'os-alert':'')+'">'+esc(cash(t.space))+'</td><td>'+esc(fmt(t.needed))+'</td><td>'+esc(t.complete?[4,3,2].map(y=>t.counts[y]).join(' / '):'—')+'</td></tr>').join('');
 const opt=(v,l,selected)=>'<option value="'+esc(v)+'"'+(String(v)===String(selected)?' selected':'')+'>'+esc(l)+'</option>';
 state.root.innerHTML='<div class="os-heading"><div><h2>'+esc(r.nextSeason||'Upcoming')+' Offseason Headquarters</h2><p class="muted">Season rollover · expiring contracts · RFA eligibility · salary and roster planning</p></div><button id="os-refresh" type="button">Refresh league data</button></div>'
 +'<div class="os-banner"><strong>PREVIEW ONLY — '+esc(r.season||'Current')+' season remains active.</strong><p>Projected from today’s contract roster, not a final season-close snapshot. No contracts, roster positions or owner rights are changed.</p></div>'
 +'<p class="os-source">'+esc(r.fresh?'Recent live sheet sync':'Provisional or stale sheet data')+' · Source: '+esc(state.ctx.data.sourceUpdated||'unknown')+'</p>'
 +'<div class="os-grid">'+card('Continuing contracts',r.totalCarry+(r.complete?'':' verified'))+card('Potential RFAs',r.totalRfa+(r.complete?'':' verified'))+card('League salary carried',cash(r.totalSalary))+card('League salary expiring',cash(r.totalExpiring))+'</div>'
 +(r.global.length?'<section class="card os-review"><strong>League data to review</strong><ul>'+r.global.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></section>':'')
 +'<h3>All franchises · initial rollover</h3><p class="muted">Counts and dollars exclude expiring contracts, future signings, draft salaries and franchise tags. MYCs show projected 4 / 3 / 2-year contract counts against 2 / 3 / 5 limits.</p>'
 +'<div class="scroll" tabindex="0" role="region" aria-label="League rollover preview"><table class="os-table"><thead><tr>'+['Franchise','Projected status','Current roster','Carry','Potential RFA','Carried salary','Cap room','To reach 18','MYCs 4/3/2'].map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+summaryRows+'</tbody></table></div>'
 +'<p class="muted">Planning issues are not in-season violations. Offseason cap relief is zero; roster maximum is 22, with no minimum until UFA ends. Future contracts and rookie picks are not included.</p>'
 +'<div class="os-heading"><h3>Franchise breakdown</h3><label for="os-team">Franchise <select id="os-team">'+teams.map(t=>opt(t.id,t.name,t.id===state.selected?t.id:null)).join('')+'</select></label></div>'
 +detail(current,r.fresh)
 +'<section class="os-rfa"><h3>League RFA preview</h3><p class="muted">Browse all currently rostered expiring deals. UFA eligibility, asking prices, salary bands, franchise tags and bidding will be added or finalized in later releases.</p>'
 +'<div class="os-filters"><label for="os-rfa-team">Franchise <select id="os-rfa-team">'+opt('all','All franchises',state.rfaTeam)+teams.map(t=>opt(t.id,t.name,state.rfaTeam)).join('')+'</select></label><label for="os-position">Position <select id="os-position">'+['all','QB','RB','WR','TE'].map(x=>opt(x,x==='all'?'All positions':x,state.position)).join('')+'</select></label><label for="os-search">Search <input id="os-search" value="'+esc(state.query)+'" placeholder="Player or franchise"></label><label for="os-sort">Sort <select id="os-sort">'+[['salary','Current salary'],['name','Player'],['team','Franchise']].map(x=>opt(x[0],x[1],state.order)).join('')+'</select></label></div><div id="os-rfa-table">'+rfaTable(r)+'</div></section>';
 $('os-team').onchange=e=>{state.selected=Number(e.target.value);state.manual=true;draw()};
 for(const b of state.root.querySelectorAll('[data-os-team]'))b.onclick=()=>{state.selected=Number(b.dataset.osTeam);state.manual=true;draw();$('os-team')?.focus()};
 const refreshRfa=()=>{$('os-rfa-table').innerHTML=rfaTable(r)};
 $('os-rfa-team').onchange=e=>{state.rfaTeam=e.target.value;refreshRfa()};
 $('os-position').onchange=e=>{state.position=e.target.value;refreshRfa()};
 $('os-sort').onchange=e=>{state.order=e.target.value;refreshRfa()};
 $('os-search').oninput=e=>{state.query=e.target.value;refreshRfa()};
 $('os-refresh').onclick=async()=>{const b=$('os-refresh');b.disabled=true;try{await state.ctx.refresh?.()}finally{if(b.isConnected)b.disabled=false}};
}
function mount(root,ctx){
 // Don't erase the active search cursor on ordinary feed/session refresh.
 const focused=root.querySelector('#os-search')===document.activeElement;
 const cursor=focused?document.activeElement.selectionStart:null;
 state.root=root;state.ctx=ctx;draw();
 if(focused&&$('os-search')){$('os-search').focus();$('os-search').setSelectionRange(cursor,cursor)}
}
window.FFDLOffseason={mount,tests:{preview,sourceFresh}};
})();
