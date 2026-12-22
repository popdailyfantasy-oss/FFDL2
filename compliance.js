/* FFDL II Compliance Center — read-only, in-season checks. */
(()=>{
'use strict';
const CAP=35000, MIN=18, MAX=22, MYC={4:2,3:3,2:5};
const ELIGIBLE=new Set(['OUT','O','IR','INJURY_RESERVE']);
const KNOWN_INJURIES=new Set(['ACTIVE','HEALTHY','OUT','O','IR','INJURY_RESERVE','QUESTIONABLE','Q','DOUBTFUL','D','PROBABLE','PUP','PHYSICALLY_UNABLE_TO_PERFORM','SUSPENSION','SUSPENDED','NON_FOOTBALL_INJURY','NON_FOOTBALL_ILLNESS','DAY_TO_DAY','COVID_19','COVID','RESERVE','C','NFI']);
const SLOTS={0:'QB',2:'RB',4:'WR',6:'TE',23:'FLEX',20:'Bench',21:'IR'};
const E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const integer=x=>typeof x==='number'&&Number.isInteger(x);
const teamId=x=>Number.isInteger(Number(x))&&Number(x)>=1&&Number(x)<=12?Number(x):null;
const cents=x=>typeof x==='number'&&Number.isFinite(x)?Math.round(x*100):null;
const money=x=>integer(x)?(x<0?'−$':'$')+(Math.abs(x)/100).toFixed(2):'—';
const upper=x=>typeof x==='string'?x.trim().toUpperCase():'';
const pid=x=>Number.isSafeInteger(Number(x))&&Number(x)>0?Number(x):null;
const arr=x=>Array.isArray(x)?x:[];
const isFresh=(ctx,now)=>{const t=Date.parse(ctx.updated||'');return !!ctx.live&&Number.isFinite(t)&&now-t<=48*3600000&&t-now<=15*60000};
function issue(list,level,title,detail){list.push({level,title,detail})}
function draftAudit(data,teams,global){
 const out=new Map([...teams.keys()].map(id=>[id,{owned:0,verified:0,issues:[]}]));
 const season=integer(data?.season)?data.season:2026,years=[season+1,season+2],expected=new Map();
 for(const year of years)for(let round=1;round<=4;round++)for(let orig=1;orig<=12;orig++)expected.set(year+':'+round+':'+orig,[]);
 const available=Array.isArray(data?.draftPicks?.picks);
 if(!available){
  issue(global,'review','Draft ownership unavailable','The live feed did not include the 96 upcoming and following-year draft picks.');
  for(const t of out.values())issue(t.issues,'review','Draft ownership unavailable','No draft ownership records are present in this feed.');
  return {out,years,total:96,verified:0,missing:96,conflicts:0,unresolved:0,available:false};
 }
 let invalid=0,verified=0,missing=0,conflicts=0,unresolved=0;
 for(const p of data.draftPicks.picks){
  if(!p||typeof p!=='object'){invalid++;continue}
  const y=Number(p.year),r=Number(p.round),o=teamId(p.originalId),key=y+':'+r+':'+o;
  if(!expected.has(key)){invalid++;const own=teamId(p.ownerId);if(own)issue(out.get(own).issues,'review','Unexpected draft-pick record','Year/round/original franchise is outside the 96 expected picks.');continue}
  expected.get(key).push(p);
 }
 const issues=[];
 for(const [key,records] of expected){
  const [year,round,orig]=key.split(':').map(Number);
  const text=year+' R'+round+' · '+(teams.get(orig)?.name||'Team '+orig);
  if(records.length===0){missing++;const detail=text+' is not present; current owner is unknown.';issue(issues,'review','Missing draft pick',detail);issue(out.get(orig).issues,'review','Original pick not accounted for',detail);continue}
  if(records.length>1){
   conflicts++;const detail=text+' appears '+records.length+' times; reconcile ownership.';
   issue(issues,'review','Conflicting draft pick',detail);
   const affected=new Set([orig,...records.map(p=>teamId(p.ownerId)).filter(Boolean)]);
   for(const id of affected)issue(out.get(id).issues,'review','Conflicting draft pick',detail);
   continue;
  }
  const p=records[0],own=teamId(p.ownerId),status=upper(p.status);
  if(own)out.get(own).owned++;
  if(own&&status==='VERIFIED'){verified++;out.get(own).verified++}
  else{
   unresolved++;const detail=text+' · '+(own?'listed owner '+(teams.get(own)?.name||'Team '+own):'owner unknown')+' · '+(status||'no verification status');
   issue(issues,'review','Unresolved draft pick',detail);
   issue(out.get(own||orig).issues,'review','Unresolved draft pick',detail);
  }
 }
 if(invalid)issue(global,'review','Unexpected draft-pick records',invalid+' records have an invalid year, round, or original franchise.');
 if(missing||conflicts||unresolved)issue(global,'review','Draft ownership audit incomplete',verified+' of 96 picks verified · '+missing+' missing · '+conflicts+' duplicate keys · '+unresolved+' unresolved.');
 return {out,years,total:96,verified,missing,conflicts,unresolved,invalid,available:true,issues};
}
function lineupDataFromESPN(data,season){
 if(!data||Number(data.id)!==25556||Number(data.seasonId)!==season||!Array.isArray(data.teams)||data.teams.length!==12||!Number.isInteger(data.scoringPeriodId))throw Error('League or season mismatch');
 const raw=data.settings?.rosterSettings?.lineupSlotCounts;
 if(!raw||typeof raw!=='object')throw Error('Missing ESPN slot limits');
 const counts={};for(const [k,v] of Object.entries(raw)){if(!/^\d+$/.test(k)||!integer(v)||v<0||v>40)throw Error('Invalid ESPN slot limits');counts[k]=v}
 if(!Object.keys(counts).length)throw Error('Missing ESPN slot limits');
 const result=new Map();
 for(const t of data.teams){
  const id=teamId(t.id);if(!id||result.has(id)||!Array.isArray(t.roster?.entries))throw Error('Incomplete team rosters');
  const rows=t.roster.entries.map(e=>({id:pid(e.playerId??e.playerPoolEntry?.player?.id),slot:integer(e.lineupSlotId)?e.lineupSlotId:null,name:String(e.playerPoolEntry?.player?.fullName||'Player '+(e.playerId||''))}));
  result.set(id,{rows,counts,week:data.scoringPeriodId,source:'ESPN league roster'});
 }
 return result;
}
function extensionLineup(session,now){
 if(!session||!teamId(session.teamId)||!integer(session.week)||!Array.isArray(session.rows)||!session.counts||!Number.isFinite(session.observedAt)||Math.abs(now-session.observedAt)>120000)return null;
 return {rows:session.rows.map(r=>({id:pid(r.id),slot:integer(r.slot)?r.slot:null,name:String(r.name||'Player')})),counts:session.counts,week:session.week,source:'ESPN My Team connection'};
}
function reviewLineup(lineup,roster,rosterCount,rosterComplete,issues){
 if(!lineup)return {checked:false,source:'Not checked',empty:[],count:null};
 const seen=new Set(),used=new Map(),empty=[];
 let invalid=0;
 for(const r of lineup.rows){
  if(!r.id||seen.has(r.id)||r.slot===null){invalid++;continue}
  seen.add(r.id);used.set(r.slot,(used.get(r.slot)||0)+1);
 }
 if(invalid)issue(issues,'review','Incomplete ESPN lineup records',invalid+' duplicate or invalid player/slot records require review.');
 for(const [slot,n] of used){
  const limit=lineup.counts[slot];
  if(!integer(limit))issue(issues,'review','Unrecognized ESPN lineup slot',(SLOTS[slot]||'Slot '+slot)+' has '+n+' assigned but no published limit.');
  else if(n>limit)issue(issues,'review','ESPN slot count discrepancy',(SLOTS[slot]||'Slot '+slot)+': '+n+' assigned, published limit '+limit+'. Confirm on ESPN.');
 }
 for(const [k,v] of Object.entries(lineup.counts)){
  const slot=Number(k);if(slot!==20&&slot!==21&&integer(v)&&v>(used.get(slot)||0))empty.push({slot:SLOTS[slot]||'Slot '+slot,count:v-(used.get(slot)||0)})
 }
 if(integer(rosterCount)&&lineup.rows.length!==rosterCount)issue(issues,'review','ESPN roster count changed','ESPN currently shows '+lineup.rows.length+' players; the sheet reports '+rosterCount+'. Refresh the league sync.');
 if(rosterComplete&&!invalid){
  const expected=new Set(roster.map(p=>p.id)),missing=[...seen].filter(id=>!expected.has(id)),extra=[...expected].filter(id=>!seen.has(id));
  if(missing.length||extra.length)issue(issues,'review','ESPN and contract roster differ',missing.length+' ESPN player(s) missing a matching sheet contract; '+extra.length+' sheet player(s) not in current ESPN roster.');
 }
 return {checked:true,source:lineup.source,week:lineup.week,count:lineup.rows.length,empty};
}
function audit(data,context={},now=Date.now()){
 const global=[],teams=new Map();
 for(const r of arr(data?.teams)){
  const id=teamId(r?.[0]);
  if(!id||teams.has(id)){issue(global,'review','Invalid franchise mapping','The team feed has an invalid or repeated franchise ID.');continue}
  teams.set(id,{id,name:String(r[1]||'Team '+id),count:integer(r[7])&&r[7]>=0?r[7]:null});
 }
 const leagueValid=teams.size===12&&global.length===0, fresh=isFresh(context,now);
 if(!leagueValid)issue(global,'review','League data incomplete','Expected 12 uniquely identified franchises.');
 if(!fresh)issue(global,'review','Live data not current','A live sheet sync within 48 hours is required to confirm violations or compliance. Snapshot results are provisional.');
 // Always initialize all team buckets, including an incomplete feed, to avoid attributing unknown ownership.
 const allTeams=new Map(Array.from({length:12},(_,i)=>[i+1,teams.get(i+1)||{id:i+1,name:'Team '+(i+1),count:null}]));
 const draft=draftAudit(data,allTeams,global);
 const rosters=new Map([...allTeams.keys()].map(id=>[id,[]])), contractIssues=new Map([...allTeams.keys()].map(id=>[id,[]]));
 const playerById=new Map(),globalUnassigned=[];
 for(const r of arr(data?.players)){
  if(!Array.isArray(r))continue;
  // Inactive historical records are not roster salary obligations.
  if(upper(r[9])!=='ACTIVE'){
   if(!upper(r[9])&&teamId(r[1]))issue(contractIssues.get(teamId(r[1])),'review','Unresolved contract status',String(r[2]||'Unknown player')+' has no active/inactive designation.');
   continue;
  }
  const owner=teamId(r[1]),actual=teamId(r[10]),id=pid(r[0]),salary=cents(r[5]),years=Number(r[4]),injury=upper(r[6]),tag=upper(r[7]),name=String(r[2]||('Player '+(id||'unknown')));
  if(!owner){globalUnassigned.push(name);if(actual)issue(contractIssues.get(actual),'review','Unassigned contract',name+' appears on this roster without a valid contract franchise.');continue}
  const p={id,owner,actual,name,position:String(r[3]||'—'),salary,years:integer(years)&&years>=1&&years<=4?years:null,injury,tag};
  rosters.get(owner).push(p);
  if(!id)issue(contractIssues.get(owner),'review','Missing player ID',name+' cannot be matched uniquely.');
  else{if(!playerById.has(id))playerById.set(id,[]);playerById.get(id).push(p)}
  if(salary===null||salary<0)issue(contractIssues.get(owner),'review','Unresolved salary',name+' has a missing or invalid contract salary.');
  if(p.years===null)issue(contractIssues.get(owner),'review','Unresolved contract length',name+' does not have a valid 1–4 year term.');
  if(!tag||!['NOT TAGGED','TAGGED','FRANCHISE TAG','FRANCHISE TAGGED'].includes(tag))issue(contractIssues.get(owner),'review','Unresolved tag status',name+' has an unrecognized or missing franchise-tag designation.');
  if(!injury||!KNOWN_INJURIES.has(injury))issue(contractIssues.get(owner),'review','Unresolved injury status',name+' has an unknown injury designation, so cap relief cannot be verified.');
  if(actual&&actual!==owner){
   const detail=name+' is contracted to '+allTeams.get(owner).name+' but linked to '+allTeams.get(actual).name+' in the roster feed.';
   issue(contractIssues.get(owner),'review','Contract franchise mismatch',detail);issue(contractIssues.get(actual),'review','Contract franchise mismatch',detail);
  }else if(r.length>10&&!actual)issue(contractIssues.get(owner),'review','Unverified roster assignment',name+' has no valid ESPN roster team in the feed.');
 }
 if(globalUnassigned.length)issue(global,'review','Unassigned active contracts',globalUnassigned.length+' active contract record(s) do not have a valid franchise.');
 for(const group of playerById.values())if(group.length>1){
  for(const owner of new Set(group.map(p=>p.owner)))issue(contractIssues.get(owner),'review','Duplicate active contract',group[0].name+' has '+group.length+' active contract records in the league.');
 }
 const capRows=new Map([...allTeams.keys()].map(id=>[id,[]]));
 for(const r of arr(data?.cap)){const id=teamId(r?.[0]);if(id)capRows.get(id).push(r);else issue(global,'review','Invalid cap row','A cap record has no valid franchise.')}
 const irAvailable=Array.isArray(data?.ir),results=[];
 for(const t of allTeams.values()){
  const checks=[],players=rosters.get(t.id),issues=contractIssues.get(t.id);
  checks.push(...issues,...draft.out.get(t.id).issues);
  const capList=capRows.get(t.id),cap=capList.length===1?capList[0]:null;
  const rosterCount=t.count,rosterComplete=rosterCount!==null&&rosterCount===players.length&&issues.length===0;
  if(rosterCount===null)issue(checks,'review','Roster count unavailable','ESPN total roster count is missing from the sheet.');
  else if(rosterCount!==players.length)issue(checks,'review','Roster and contract count mismatch','Sheet roster count '+rosterCount+'; '+players.length+' active contract record(s).');
  const allSalary=players.every(p=>integer(p.salary)&&p.salary>=0),allInjury=players.every(p=>KNOWN_INJURIES.has(p.injury)),gross=allSalary?players.reduce((a,p)=>a+p.salary,0):null;
  const eligible=players.filter(p=>ELIGIBLE.has(p.injury)&&integer(p.salary)&&p.salary>=0).sort((a,b)=>b.salary-a.salary||Number(a.id)-Number(b.id));
  const top=eligible.slice(0,2),relief=allSalary&&allInjury?top.reduce((a,p)=>a+p.salary,0):null;
  const adjusted=gross!==null&&relief!==null?gross-relief:null,room=adjusted===null?null:CAP-adjusted;
  const sheet=cap?{gross:cents(cap[2]),relief:cents(cap[3]),adjusted:cents(cap[4]),room:cents(cap[5]),unresolved:typeof cap[6]==='number'&&Number.isFinite(cap[6])?cap[6]:null,status:upper(cap[7])}:null;
  const capReconciled=!!(sheet&&sheet.unresolved===0&&sheet.status==='CALCULATED'&&gross!==null&&relief!==null&&adjusted!==null&&sheet.gross===gross&&sheet.relief===relief&&sheet.adjusted===adjusted&&sheet.room===room&&rosterComplete);
  if(capList.length!==1)issue(checks,'review','Cap record unavailable or duplicated','Expected one cap row for this franchise.');
  else{
   if(sheet.unresolved!==0||sheet.status!=='CALCULATED')issue(checks,'review','Unresolved cap calculation','Sheet status '+(sheet.status||'unknown')+'; unresolved '+(sheet.unresolved??'unknown')+'.');
   if(gross===null||sheet.gross!==gross)issue(checks,'review','Salary obligations do not reconcile','Sheet '+money(sheet.gross)+'; active contract total '+money(gross)+'.');
   if(relief===null||sheet.relief!==relief)issue(checks,'review','IR relief does not reconcile','Sheet '+money(sheet.relief)+'; top two eligible contracts '+money(relief)+'.');
   if(adjusted===null||sheet.adjusted!==adjusted||sheet.room!==room)issue(checks,'review','Adjusted cap discrepancy','Sheet adjusted '+money(sheet.adjusted)+'; recalculated '+money(adjusted)+'.');
  }
  const irRows=irAvailable?data.ir.filter(r=>teamId(r?.[0])===t.id):[];
  const selected=irRows.filter(r=>upper(r[5])==='SELECTED'),irSeen=new Set();
  let badIR=false,selectedTotal=0;
  for(const r of selected){
   const id=pid(r[1]),amount=cents(r[4]),p=players.find(x=>x.id===id);
   if(!id||irSeen.has(id)||!p||!ELIGIBLE.has(p.injury)||!integer(amount)||amount!==p.salary){badIR=true}
   if(id)irSeen.add(id);if(integer(amount))selectedTotal+=amount;
  }
  // Tied salaries may make different eligible players equally valid. Compare amounts, not tie order.
  const irReconciled=irAvailable&&relief!==null&&!badIR&&selected.length===top.length&&selected.length<=2&&selectedTotal===relief;
  if(!irAvailable)issue(checks,'review','IR selection records unavailable','Cannot verify which contracts receive the sheet relief.');
  else if(!irReconciled)issue(checks,'review','IR selection needs review','Recorded selected relief '+money(selectedTotal)+' across '+selected.length+' contracts; expected '+money(relief)+' across '+top.length+'.');
  let lineup=context.lineups?.get?.(t.id)||null;
  if(!lineup&&Number(context.session?.teamId)===t.id)lineup=extensionLineup(context.session,now);
  const beforeLineup=checks.length,lineupResult=reviewLineup(lineup,players,rosterCount,rosterComplete,checks),lineupDiscrepancy=checks.length>beforeLineup;
  const proof=fresh&&leagueValid&&rosterComplete&&!lineupDiscrepancy;
  // Avoid declaring a current violation from a stale or internally inconsistent snapshot.
  if(rosterCount!==null&&(rosterCount<MIN||rosterCount>MAX))issue(checks,proof?'violation':'review',rosterCount<MIN?'Roster below minimum':'Roster above maximum',rosterCount+' players including IR; in-season limit '+MIN+'–'+MAX+'.');
  if(adjusted!==null&&adjusted>CAP)issue(checks,proof&&capReconciled&&irReconciled?'violation':'review',proof&&capReconciled&&irReconciled?'Salary cap exceeded':'Potential cap overage',money(adjusted-CAP)+' over the $350 adjusted cap, based on the recorded contracts.');
  for(const p of players)if(['TAGGED','FRANCHISE TAG','FRANCHISE TAGGED'].includes(p.tag)&&p.years!==null&&p.years!==1)issue(checks,proof?'violation':'review','Tagged contract length',p.name+' is franchise-tagged for '+p.years+' years; tagged deals must be one year.');
  const myc={4:players.filter(p=>p.years===4).length,3:players.filter(p=>p.years===3).length,2:players.filter(p=>p.years===2).length};
  const over=[4,3,2].filter(n=>myc[n]>MYC[n]);
  if(!fresh||!leagueValid)issue(checks,'review','Provisional data','Refresh a complete live sheet feed before confirming the current status.');
  if(globalUnassigned.length)issue(checks,'review','League contract assignments unresolved','One or more active contracts could not be attributed to a franchise.');
  const status=checks.some(x=>x.level==='violation')?'Noncompliant':checks.length?'Needs review':'Compliant';
  results.push({id:t.id,name:t.name,status,checks,players,rosterCount,contractCount:players.length,contractIssues:issues.length,capReconciled,irReconciled,gross,relief,adjusted,room,sheet,top,myc,over,draft:draft.out.get(t.id),lineup:lineupResult,rosterComplete});
 }
 return {teams:results,global,draft,fresh,leagueValid,mode:'in-season',lineupsChecked:results.filter(t=>t.lineup.checked).length};
}
let root=null,ctx={},filter='all',selectedTeam=null,manual=false,espnMap=null,espnStatus='Not checked',espnFlight=null,espnAt=0,espnSeason=null;
const STATUS_CLASS={'Compliant':'cc-pass','Needs review':'cc-review','Noncompliant':'cc-violation'};
const $=id=>root?.querySelector('#'+id);
function badge(status){return '<span class="cc-status '+(STATUS_CLASS[status]||'cc-review')+'">'+E(status)+'</span>'}
function metric(label,value,style=''){return '<div class="card cc-metric '+style+'"><small>'+E(label)+'</small><div class="big">'+E(value)+'</div></div>'}
function simpleTable(head,rows){return rows.length?'<div class="scroll" tabindex="0" role="region" aria-label="'+E(head.join(', '))+'"><table><thead><tr>'+head.map(h=>'<th scope="col">'+E(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+E(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="cc-muted">No records to display.</p>'}
function checksHTML(list){if(!list.length)return '<p class="cc-good">All monitored sheet-based compliance checks passed.</p>';return '<ul class="cc-issues">'+list.map(x=>'<li><strong class="'+(x.level==='violation'?'cc-alert':'cc-warn')+'">'+E(x.title)+'</strong><span>'+E(x.detail)+'</span></li>').join('')+'</ul>'}
function reportNow(){
 const current=espnMap&&Date.now()-espnAt<=5*60000&&espnSeason===(ctx.data?.season||2026)?espnMap:null;
 return audit(ctx.data,{live:ctx.live,updated:ctx.data?.sourceUpdated,lineups:current,session:ctx.session});
}
function detail(t){
 if(!t)return '<p class="cc-muted">Select a franchise.</p>';
 const reliefRows=t.top.map((p,i)=>[p.name,p.injury,money(p.salary),i+1]);
 const baseRows=[['Roster count (includes IR)',t.rosterCount??'—',t.contractCount],['Gross obligations',money(t.sheet?.gross),money(t.gross)],['Eligible IR relief',money(t.sheet?.relief),money(t.relief)],['Adjusted cap',money(t.sheet?.adjusted),money(t.adjusted)],['Available cap',money(t.sheet?.room),money(t.room)]];
 const mycs=[4,3,2].map(n=>[n+' years',t.myc[n],MYC[n],t.myc[n]>MYC[n]?'In-season overage allowed':'Within offseason limit']);
 return '<section class="card cc-detail"><div class="cc-detail-head"><h3>'+E(t.name)+'</h3>'+badge(t.status)+'</div>'
 +checksHTML(t.checks)
 +'<h3>Roster and salary reconciliation</h3>'+simpleTable(['Metric','Sheet total','Recalculated / contracts'],baseRows)
 +'<h3>Two highest eligible relief contracts</h3>'+simpleTable(['Player','Injury status','Salary','Relief order'],reliefRows)
 +'<p class="cc-muted">Relief follows league injury eligibility and does not move players into or out of ESPN lineup slots. Equal salaries may tie.</p>'
 +'<h3>Multi-year contract usage</h3>'+simpleTable(['Contract length','Currently rostered','Season-entry limit','In-season status'],mycs)
 +(t.over.length?'<p class="cc-note">Overages are allowed during the season. This team will need to review its MYC counts before entering the next season.</p>':'')
 +'<h3>Draft pick ownership</h3><p>'+E(t.draft.verified)+' verified / '+E(t.draft.owned)+' uniquely recorded owned picks. Unassigned or conflicting picks appear in the league draft audit.</p>'
 +'<h3>ESPN lineup cross-check</h3>'+(t.lineup.checked?'<p>Week '+E(t.lineup.week)+' · '+E(t.lineup.source)+' · '+E(t.lineup.count)+' total player entries.</p>'+(t.lineup.empty.length?'<p class="cc-muted">Empty starting slots (informational only): '+E(t.lineup.empty.map(x=>x.slot+' ×'+x.count).join(', '))+'.</p>':'<p class="cc-muted">No empty starting slots detected.</p>'):'<p class="cc-muted">Lineup data not verified. Review ESPN directly for lineup slots and pending changes.</p>')
 +'<a href="https://fantasy.espn.com/football/team?leagueId=25556&amp;teamId='+t.id+'" target="_blank" rel="noopener">View franchise on ESPN</a></section>';
}
function draw(){
 if(!root?.isConnected)return;
 if(!ctx.data){root.innerHTML='<h2>Compliance Center</h2><p class="empty">League data is loading or unavailable. Compliance checks require league records.</p>';return}
 const r=reportNow(),counts={Compliant:0,'Needs review':0,Noncompliant:0};
 r.teams.forEach(t=>counts[t.status]++);
 if(!manual&&ctx.session?.teamId&&r.teams.some(t=>t.id===ctx.session.teamId))selectedTeam=ctx.session.teamId;
 if(!r.teams.some(t=>t.id===selectedTeam))selectedTeam=r.teams.find(t=>t.status==='Noncompliant')?.id||r.teams.find(t=>t.status==='Needs review')?.id||r.teams[0]?.id;
 const shown=r.teams.filter(t=>filter==='all'||t.status===filter).sort((a,b)=>({'Noncompliant':0,'Needs review':1,Compliant:2}[a.status]-{'Noncompliant':0,'Needs review':1,Compliant:2}[b.status])||a.id-b.id);
 const rows=shown.map(t=>'<tr><td><button type="button" class="cc-team" data-team="'+t.id+'"'+(selectedTeam===t.id?' aria-current="true"':'')+'>'+E(t.name)+'</button></td><td>'+badge(t.status)+'</td><td>'+E(t.rosterCount??'—')+'</td><td>'+E(money(t.adjusted))+'</td><td class="'+(t.room!==null&&t.room<0?'cc-alert':'')+'">'+E(money(t.room))+'</td><td>'+E(money(t.relief))+'</td><td>'+t.contractIssues+'</td><td>'+t.draft.verified+'</td><td>'+[4,3,2].map(n=>'<span class="'+(t.myc[n]>MYC[n]?'cc-myc-over':'')+'">'+t.myc[n]+'</span>').join(' / ')+'</td></tr>').join('');
 const table=rows?'<div class="scroll" tabindex="0" role="region" aria-label="League compliance results"><table class="cc-table"><thead><tr>'+['Franchise','Status','Roster','Adjusted cap','Cap room','IR relief','Contract issues','Verified picks','MYCs 4/3/2'].map(x=>'<th scope="col">'+E(x)+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>':'<p class="empty">No franchises match this status.</p>';
 const draftIssues=r.draft.issues||[];
 root.innerHTML='<div class="cc-top"><div><h2>Compliance Center</h2><p class="cc-muted">In-season rules · $350 cap · 18–22 total roster spots including IR · two highest eligible relief contracts</p></div><button type="button" id="cc-refresh">Refresh checks</button></div>'
 +'<p class="cc-source">'+E(r.fresh?'Current live sheet sync':'Provisional sheet data')+' · Source: '+E(ctx.data.sourceUpdated||'unknown')+'<br>ESPN lineup cross-check: '+E(espnFlight?'Checking…':espnStatus)+' · '+r.lineupsChecked+'/12 franchises checked</p>'
 +'<div class="cc-summary">'+metric('Compliant',counts.Compliant,'cc-summary-pass')+metric('Needs review',counts['Needs review'],'cc-summary-review')+metric('Noncompliant',counts.Noncompliant,'cc-summary-violation')+metric('Verified draft picks',r.draft.verified+' / 96')+'</div>'
 +(r.global.length?'<section class="card cc-global"><h3>League-wide items to review</h3>'+checksHTML(r.global)+'</section>':'')
 +'<div class="cc-filters"><label for="cc-filter">Show <select id="cc-filter">'+[['all','All franchises'],['Noncompliant','Noncompliant'],['Needs review','Needs review'],['Compliant','Compliant']].map(([v,l])=>'<option value="'+E(v)+'" '+(filter===v?'selected':'')+'>'+E(l)+'</option>').join('')+'</select></label><small>For detailed results, select a franchise.</small></div>'
 +table+'<p class="cc-muted">MYC counts are informational during the season; permitted overages do not affect compliance. The main status covers monitored sheet-based rules, not ESPN transactions, pending moves or unverified lineup settings.</p>'
 +'<div class="cc-filters"><label for="cc-franchise">Franchise details <select id="cc-franchise">'+r.teams.map(t=>'<option value="'+t.id+'" '+(t.id===selectedTeam?'selected':'')+'>'+E(t.name)+'</option>').join('')+'</select></label></div>'
 +detail(r.teams.find(t=>t.id===selectedTeam))
 +'<details class="card cc-drafts"><summary>League draft-pick audit · '+r.draft.verified+'/96 verified</summary><p class="cc-muted">Expected '+r.draft.years.join(' and ')+' · four rounds × 12 original franchises per year. Conflicts are flagged for review, not attributed as a rule violation.</p>'+(r.draft.available?checksHTML(draftIssues):'<p class="cc-warn">Draft ownership feed not available.</p>')+'</details>';
 $('cc-filter').onchange=e=>{filter=e.target.value;draw()};
 $('cc-franchise').onchange=e=>{selectedTeam=Number(e.target.value);manual=true;draw()};
 for(const b of root.querySelectorAll('[data-team]'))b.onclick=()=>{selectedTeam=Number(b.dataset.team);manual=true;draw();$('cc-franchise')?.focus()};
 $('cc-refresh').onclick=()=>{ctx.refresh?.();void fetchLineups(true)};
 $('cc-refresh').disabled=!!espnFlight;
}
async function fetchLineups(force=false){
 if(espnFlight)return espnFlight;
 const season=integer(ctx.data?.season)?ctx.data.season:2026;
 if(!force&&espnAt&&Date.now()-espnAt<120000&&espnSeason===season)return;
 const task=(async()=>{
  try{
   const r=await fetch('https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/'+season+'/segments/0/leagues/25556?view=mRoster&view=mTeam&view=mSettings',{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(12000)});
   if(!r.ok)throw Error('ESPN HTTP '+r.status);
   espnMap=lineupDataFromESPN(await r.json(),season);espnStatus='Live public ESPN roster';
  }catch{espnMap=null;espnStatus='Public ESPN unavailable; sheet checks continue'}
  finally{espnAt=Date.now();espnSeason=season;espnFlight=null;draw()}
 })();
 espnFlight=task;draw();return task;
}
function mount(el,context){
 root=el;ctx=context;draw();
 if(ctx.data)void fetchLineups();
}
window.FFDLCompliance={mount,tests:{audit,draftAudit,lineupDataFromESPN,reviewLineup,isFresh}};
})();
