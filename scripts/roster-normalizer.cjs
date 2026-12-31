(function(root){
'use strict';
const COUNTS={0:1,2:2,4:3,6:1,20:12,21:2,23:1};
const SHEET='https://script.google.com/macros/s/AKfycbwuB36srY4wWkWz2QXqQ_bY7TeYkmNV-prkdJ8Qds-djBRn9hVvkFO46h1IXpe3yM-S/exec';
const ESPN='https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/2026/segments/0/leagues/25556?view=mRoster&view=mTeam&view=mSettings&view=mLiveScoring';
const whole=x=>x!==null&&x!==''&&Number.isSafeInteger(Number(x))?Number(x):NaN;
const fail=s=>{throw Error(s)};
function prepare(sheet,espn,date=new Date()){
 if(!sheet||sheet.schema!==1||Number(sheet.season)!==2026||!sheet.sourceUpdated||sheet.teams?.length!==12||sheet.cap?.length!==12||!Array.isArray(sheet.players))fail('Incomplete 2026 league-sheet feed.');
 if(Number(espn?.id)!==25556||Number(espn?.seasonId)!==2026||!Number.isInteger(espn.scoringPeriodId)||espn.scoringPeriodId<1||espn.scoringPeriodId>25||espn.teams?.length!==12)fail('Wrong ESPN league, season, or incomplete roster response.');
 const settings=espn.settings?.rosterSettings?.lineupSlotCounts;
 if(!settings||Object.entries(settings).some(([k,v])=>!/^\d+$/.test(k)||!Number.isInteger(v)||v<0)||Object.keys(COUNTS).some(k=>settings[k]!==COUNTS[k])||Object.entries(settings).some(([k,v])=>v>0&&!Object.hasOwn(COUNTS,k)))fail('ESPN lineup settings differ from 8 starters, 12 bench and 2 IR. Do not guess slot assignments.');
 const names=new Map(sheet.teams.map(t=>[whole(t[0]),t[1]])),byid=new Map(),problems=[];
 if(names.size!==12||Array.from({length:12},(_,i)=>i+1).some(i=>!names.has(i)))fail('Invalid sheet team IDs.');
 for(const p of sheet.players){
  if(p[9]!=='ACTIVE')continue;
  const id=whole(p[0]),team=whole(p[10])||whole(p[1]);
  if(!Number.isSafeInteger(id)||id<=0||byid.has(id)||!names.has(team)||!['QB','RB','WR','TE'].includes(p[3])||!Number.isInteger(whole(p[4]))||whole(p[4])<0||whole(p[4])>4||p[5]==null||p[5]===''||!Number.isFinite(Number(p[5]))||Number(p[5])<0)fail('Invalid active contract: '+p[2]);
  byid.set(id,{team,name:p[2],salary:Number(p[5])});
 }
 const picks=sheet.draftPicks?.picks, pickKeys=new Set();
 if(!Array.isArray(picks)||picks.length!==96)fail('Expected 96 draft picks from the live sheet. Retrieve the current feed.');
 for(const p of picks){
  const yr=whole(p.year),r=whole(p.round),o=whole(p.originalId),own=whole(p.ownerId),k=[yr,r,o].join('/');
  if(![2027,2028].includes(yr)||![1,2,3,4].includes(r)||!names.has(o)||!names.has(own)||pickKeys.has(k))fail('Unresolved or duplicate draft pick: '+k);pickKeys.add(k);
 }
 const seen=new Set(),teams=[],review=[],teamIDs=new Set();
 for(const t of espn.teams){
  const id=whole(t.id);if(!names.has(id)||teamIDs.has(id)||!Array.isArray(t.roster?.entries))fail('Invalid or duplicate ESPN team roster.');teamIDs.add(id);
  const slots={},entries=[];
  for(const e of t.roster.entries){
   const p=e.playerPoolEntry?.player,pid=whole(e.playerId??p?.id),slot=e.lineupSlotId;
   if(!Number.isSafeInteger(pid)||pid<=0||seen.has(pid)||!Number.isInteger(slot)||!Object.hasOwn(COUNTS,slot)||!p?.fullName||(p.id!=null&&whole(p.id)!==pid))fail('Invalid/duplicate ESPN entry or missing slot on '+names.get(id));
   seen.add(pid);slots[slot]=(slots[slot]||0)+1;if(slots[slot]>COUNTS[slot])fail('Overfilled slot on '+names.get(id));
   const c=byid.get(pid);if(!c)problems.push(names.get(id)+': '+p.fullName+' missing from active sheet contracts');else if(c.team!==id)problems.push(p.fullName+': ESPN '+names.get(id)+' / sheet '+names.get(c.team));
   const stats=Array.isArray(p.stats)?p.stats:[],stat=s=>{const v=stats.find(x=>x.seasonId===2026&&x.scoringPeriodId===espn.scoringPeriodId&&x.statSourceId===s&&x.statSplitTypeId===1)?.appliedTotal;return typeof v==='number'&&Number.isFinite(v)?v:null};
   entries.push({id:pid,slot,points:stat(0),projection:stat(1)});
  }
  const contracts=[...byid.values()].filter(x=>x.team===id),reported=whole(sheet.teams.find(x=>whole(x[0])===id)[7]),cap=sheet.cap.find(x=>whole(x[0])===id);
  const obligations=contracts.reduce((a,x)=>a+x.salary,0);
  if(entries.length!==contracts.length||reported!==contracts.length)problems.push(names.get(id)+': roster counts differ (ESPN '+entries.length+', sheet '+contracts.length+', reported '+reported+')');
  if(!cap||cap.slice(2,6).some(v=>v==null||v===''||!Number.isFinite(Number(v)))||Math.abs(Number(cap[2])-obligations)>0.05||whole(cap[6])!==0)problems.push(names.get(id)+': cap/contract reconciliation failed');
  teams.push({id,entries});
  review.push({id,name:names.get(id),sheet:contracts.length,espn:entries.length,starters:entries.length-(slots[20]||0)-(slots[21]||0),bench:slots[20]||0,ir:slots[21]||0,empty:22-entries.length});
 }
 for(const [id,c] of byid)if(!seen.has(id))problems.push(names.get(c.team)+': '+c.name+' missing from ESPN roster');
 return {review:review.sort((a,b)=>a.id-b.id),problems,lineup:{leagueId:25556,season:2026,week:espn.scoringPeriodId,preparedAt:date.toISOString(),counts:COUNTS,teams:teams.sort((a,b)=>a.id-b.id)},pickCount:picks.length};
}
function sql(sheet,result){
 if(!result||result.problems.length)fail('Resolve reconciliation issues before publishing.');
 // PostgreSQL standard-conforming string literal; dollar quote with collision-free delimiter.
 const literal=(x)=>{const s=JSON.stringify(x);let i=0;while(s.includes('$de173_'+i+'$'))i++;const tag='$de173_'+i+'$';return tag+s+tag+'::jsonb'};
 return 'select dynasty.publish_roster_v173(\n'+literal(sheet)+',\n'+literal(result.lineup)+'\n) as release_id;';
}
if(typeof module==='object'&&module.exports){module.exports={prepare,sql,COUNTS};return}
})(typeof window==="undefined"?globalThis:window);
