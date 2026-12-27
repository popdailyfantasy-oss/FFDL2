/* FFDL II Awards & History. No transactions, credentials, or owner metadata. */
(()=>{'use strict';
const D=window.FFDLMatchData, CURRENT=D.SEASON, LEAGUE=D.LEAGUE;
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const numeric=v=>typeof v==='number'&&Number.isFinite(v), validYear=y=>Number.isInteger(y)&&y>=1990&&y<=CURRENT;
const fmt=v=>numeric(v)?v.toFixed(2):'—', str=v=>typeof v==='string'?v.trim().slice(0,500):'';
const rounded=v=>Math.round((v+Number.EPSILON)*100)/100;
let root,picked=CURRENT,archive={schema:1,firstAwardSeason:CURRENT,firstHistorySeason:2019,awards:[],seasonHistory:[]},archiveStatus='Loading award archive…',archiveFlight,initialized=false,loading=false,filter='all',recordsMode='weekly';
const seasons=new Map(), errors=new Map();
function label(t){return str(t?.name)||str([t?.location,t?.nickname].filter(Boolean).join(' '))||'Team '+t?.id}
function normalizeRaw(x,y){
 if(x?.id!==LEAGUE||x.seasonId!==y||!Array.isArray(x.teams)||x.teams.length<2||!Array.isArray(x.schedule))throw Error('Historical ESPN data unavailable');
 const s=x.settings?.scheduleSettings||{}, st=x.status||{}, periods={};
 for(const [p,w] of Object.entries(s.matchupPeriods||{}))if(Number.isInteger(+p)&&Array.isArray(w)&&w.length&&w.every(Number.isInteger))periods[p]=w;
 const side=t=>t?{teamId:t.teamId,points:t.totalPoints,byWeek:t.pointsByScoringPeriod||{}}:null;
 return {season:y,teams:x.teams.map(t=>({id:t.id,name:label(t),rank:t.rankCalculatedFinal})),regular:s.matchupPeriodCount,current:st.currentMatchupPeriod,scoring:st.latestScoringPeriod,
 final:st.isActive===false&&Number.isInteger(st.finalScoringPeriod)&&st.latestScoringPeriod>=st.finalScoringPeriod,periods,
 matches:x.schedule.map(g=>({id:g.id,period:g.matchupPeriodId,tier:g.playoffTierType,winner:g.winner,home:side(g.home),away:side(g.away)}))};
}
function analyze(s,source){
 if(!validYear(s?.season)||!Array.isArray(s.teams)||!Array.isArray(s.matches)||!Number.isInteger(s.current)||!Number.isInteger(s.regular))throw Error('Schedule incomplete');
 const names=new Map(s.teams.map(t=>[t.id,t.name])),weekly=[],margins=[],regularTotals=new Map(),seasonWeeks=new Set(),seenWeeks=new Set(),regularGames=new Map();
 const complete=g=>['HOME','AWAY','TIE'].includes(g.winner)&&(g.period<s.current||s.final===true)&&names.has(g.home?.teamId)&&names.has(g.away?.teamId)&&g.home.teamId!==g.away.teamId;
 // Treat only finalized matchup periods as records. Use explicit scoring-week mapping,
 // and never use a multi-week matchup total as a single-week score.
 for(const g of s.matches){
  if(!complete(g))continue;
  const weeks=s.periods?.[g.period]; if(!Array.isArray(weeks)||!weeks.length)continue;
  const scores=side=>weeks.map(w=>numeric(side.byWeek?.[w])?side.byWeek[w]:weeks.length===1&&numeric(side.points)?side.points:null);
  const hp=scores(g.home),ap=scores(g.away);
  for(let i=0;i<weeks.length;i++){
   const week=weeks[i],h=hp[i],a=ap[i],reg=g.period<=s.regular;
   if(!numeric(h)||!numeric(a))continue;
   const key=[week,...[g.home.teamId,g.away.teamId].sort()].join(':');if(seenWeeks.has(key))continue;seenWeeks.add(key);seasonWeeks.add(week);
   const base={season:s.season,week,period:g.period,id:g.id,phase:reg?'Regular season':'Postseason',source};
   weekly.push({...base,team:names.get(g.home.teamId),opponent:names.get(g.away.teamId),points:rounded(h)},{...base,team:names.get(g.away.teamId),opponent:names.get(g.home.teamId),points:rounded(a)});
   if(h!==a)margins.push({...base,team:names.get(h>a?g.home.teamId:g.away.teamId),opponent:names.get(h>a?g.away.teamId:g.home.teamId),points:rounded(Math.abs(h-a)),score:fmt(Math.max(h,a))+' – '+fmt(Math.min(h,a))});
   if(reg){for(const [id,pts] of [[g.home.teamId,h],[g.away.teamId,a]]){const k=id+':'+week;regularGames.set(k,(regularGames.get(k)||0)+1);regularTotals.set(id,(regularTotals.get(id)||0)+pts)}}
  }
 }
 const expected=Array.from({length:s.regular},(_,i)=>s.periods?.[i+1]);
 const allWeeks=expected.flatMap(w=>w||[]), regularComplete=(s.current>s.regular||s.final)&&expected.every(w=>Array.isArray(w)&&w.length)&&new Set(allWeeks).size===allWeeks.length&&s.teams.every(t=>allWeeks.every(w=>regularGames.get(t.id+':'+w)===1));
 const totals=regularComplete?s.teams.map(t=>({season:s.season,team:t.name,points:rounded(regularTotals.get(t.id)),source})):[]; 
 let champion=null;
 // The final must be a unique championship-bracket match in the published
 // final period, not merely the last semifinal currently present.
 const last=Math.max(...Object.keys(s.periods||{}).map(Number),0);
 if(s.final===true&&last>s.regular&&s.current>=last){
  const finals=s.matches.filter(g=>g.period===last&&g.tier==='WINNERS_BRACKET'&&names.has(g.home?.teamId)&&names.has(g.away?.teamId));
  if(finals.length===1&&complete(finals[0])&&['HOME','AWAY'].includes(finals[0].winner)){
   const m=finals[0],w=m.winner==='HOME'?m.home:m.away,l=m.winner==='HOME'?m.away:m.home;
   if(numeric(w.points)&&numeric(l.points))champion={champion:names.get(w.teamId),runnerUp:names.get(l.teamId),score:fmt(w.points)+' – '+fmt(l.points),source};
  }
 }
 return {season:s.season,champion,weekly,margins,totals,finished:s.final===true,weeks:seasonWeeks.size,regularComplete,source};
}
function archiveCheck(x){
 if(x?.schema!==1||!Array.isArray(x.awards)||!Array.isArray(x.seasonHistory))throw Error('Invalid award archive');
 return {schema:1,firstAwardSeason:validYear(x.firstAwardSeason)?x.firstAwardSeason:CURRENT,firstHistorySeason:validYear(x.firstHistorySeason)?x.firstHistorySeason:2019,
 awards:x.awards.filter(a=>validYear(a?.season)&&str(a.award)&&str(a.recipient)),
 seasonHistory:x.seasonHistory.filter(a=>validYear(a?.season)&&str(a.source))};
}
const api=async url=>{const r=await fetch(url,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('ESPN unavailable');return r.json()};
function bridge(){
 return new Promise((resolve,reject)=>{
  const requestId=crypto.randomUUID();let timer;
  const receive=e=>{if(e.source!==window||e.origin!==location.origin||e.data?.type!=='FFDL151_MATCH_RESULT'||e.data.requestId!==requestId)return;clearTimeout(timer);window.removeEventListener('message',receive);e.data.ok?resolve(e.data.data):reject(Error('Extension unavailable'))};
  window.addEventListener('message',receive);timer=setTimeout(()=>{window.removeEventListener('message',receive);reject(Error('Extension did not respond'))},18000);
  window.postMessage({type:'FFDL151_MATCH_REQUEST',requestId,action:'schedule'},location.origin);
 });
}
async function loadSeason(y){
 if(seasons.has(y)&&y!==CURRENT)return;
 try{
  let s,source='ESPN schedule';
  try{s=normalizeRaw(await api('https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/'+y+'/segments/0/leagues/'+LEAGUE+'?view=mMatchup&view=mMatchupScore&view=mTeam&view=mSettings'),y)}catch(e){
   if(y!==CURRENT)throw e;s=await bridge();if(s?.season!==CURRENT||s.teams?.length!==12)throw Error('Invalid ESPN schedule');source='ESPN via connected extension';
  }
  seasons.set(y,analyze(s,source));errors.delete(y);
 }catch(e){errors.set(y,seasons.has(y)?'Refresh unavailable; showing last loaded results':'ESPN history unavailable')}
 draw();
}
function years(){const start=Math.min(archive.firstHistorySeason,...archive.seasonHistory.map(x=>x.season),...archive.awards.map(x=>x.season));return Array.from({length:CURRENT-start+1},(_,i)=>CURRENT-i)}
function manual(y){return archive.seasonHistory.find(r=>r.season===y)}
function result(y){const a=manual(y);return str(a?.champion)?{champion:a.champion,runnerUp:a.runnerUp,score:a.finalScore,source:a.source}:seasons.get(y)?.champion}
function manualRecord(r,y,mode,source){if(!str(r?.team)||!numeric(r?.points)||!Number.isInteger(r.week)&&mode!=='totals')return null;return {season:y,week:r.week,team:r.team,opponent:r.opponent,points:r.points,score:r.score,phase:r.phase||'',source}}
function allRecords(mode){
 const rows=[];
 for(const y of years()){
  if(filter!=='all'&&Number(filter)!==y)continue;
  const r=manual(y), live=seasons.get(y);
  // Commissioner-entered historical records can supplement a missing season.
  // If ESPN data exists, we use it and don't double-count manually copied rows.
  const current=live?.[mode]||[];
  if(current.length){rows.push(...current);continue}
  const array=r?.[mode];if(Array.isArray(array))rows.push(...array.map(x=>manualRecord(x,y,mode,r.source)).filter(Boolean));
 }
 return rows.sort((a,b)=>b.points-a.points||b.season-a.season||(a.week||0)-(b.week||0)||String(a.team).localeCompare(String(b.team)));
}
function table(headers,rows){return rows.length?'<div class="aw-table-wrap"><table><thead><tr>'+headers.map(x=>'<th scope="col">'+E(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+E(c??'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="empty">No verified records available for this selection.</p>'}
function trophyTile(title,main,sub){return '<div class="aw-stat"><small>'+E(title)+'</small><strong>'+E(main)+'</strong><span>'+E(sub)+'</span></div>'}
function draw(){
 if(!root?.isConnected)return;
 const awards=archive.awards.filter(x=>x.season===picked), champs=years().map(y=>({y,r:result(y)})), last=champs.find(x=>x.r), rows=allRecords(recordsMode);
 const known=years().filter(y=>seasons.has(y)||manual(y)), available=seasons.size;
 root.innerHTML='<section class="aw-hero"><div><h2>League Awards &amp; History</h2><p>Annual honors, champions and the performances that define FFDL II.</p></div><div class="aw-seal" aria-hidden="true">FFDL<br><span>II</span></div></section>'+
 '<div class="aw-summary">'+trophyTile('Latest recorded champion',last?.r?.champion||'Pending',last?last.y+' season':'Awaiting verified results')+trophyTile('Annual awards begin',archive.firstAwardSeason,'Inaugural award season')+trophyTile('Archive coverage',known.length+' of '+years().length+' seasons','Some seasons may be partial')+'</div>'+
 '<section class="aw-section"><div class="aw-heading"><h3>Annual League Awards</h3><label>Season <select id="aw-year">'+years().map(y=>'<option value="'+y+'" '+(y===picked?'selected':'')+'>'+y+'</option>').join('')+'</select></label></div>'+
 (awards.length?'<div class="aw-awards">'+awards.map(a=>'<article><small>'+E(a.award)+'</small><h4>'+E(a.recipient)+'</h4>'+(str(a.franchise)?'<p>'+E(a.franchise)+'</p>':'')+(str(a.details)?'<p>'+E(a.details)+'</p>':'')+'</article>').join('')+'</div>':'<p class="empty">'+(picked<archive.firstAwardSeason?'Annual awards were not held in this season.':picked===archive.firstAwardSeason?'The inaugural awards class has not been announced. Winners will appear here once published by the commissioner.':'No awards published for this season.')+'</p>')+
 '</section><section class="aw-section"><div class="aw-heading"><h3>Championship history</h3><a href="#playoffs">View current playoff bracket →</a></div>'+
 table(['Season','Champion','Runner-up','Final score','Source / status'],champs.map(({y,r})=>[y,r?.champion||'—',r?.runnerUp||'—',r?.score||'—',r?.source||(y===CURRENT&&!seasons.get(y)?.finished?'Champion not confirmed':errors.get(y)||'Historical result not recorded')]))+'</section>'+
 '<section class="aw-section"><div class="aw-heading"><h3>League scoring records</h3><label>Season <select id="aw-filter"><option value="all" '+(filter==='all'?'selected':'')+'>All available seasons</option>'+years().map(y=>'<option value="'+y+'" '+(String(filter)===String(y)?'selected':'')+'>'+y+'</option>').join('')+'</select></label></div>'+
 '<div class="aw-modes" role="group" aria-label="Record type">'+[['weekly','Highest weekly scores'],['margins','Largest weekly margins'],['totals','Regular-season points']].map(([id,l])=>'<button data-record="'+id+'" class="'+(recordsMode===id?'active':'')+'" aria-pressed="'+(recordsMode===id)+'">'+l+'</button>').join('')+'</div>'+
 '<p class="muted">Rankings cover available verified data only, not necessarily all league history. Live matchups are excluded. Regular-season totals require complete scoring coverage or a commissioner-confirmed record.</p>'+
 table(['Rank','Franchise','Season',...(recordsMode==='totals'?[]:['NFL week','Opponent']),recordsMode==='margins'?'Margin':'Points',...(recordsMode==='margins'?['Score']:[]),'Source'],rows.slice(0,10).map((r,i)=>[i&&rows[i-1].points===r.points?rows.findIndex(x=>x.points===r.points)+1:i+1,r.team,r.season,...(recordsMode==='totals'?[]:[r.week,r.opponent||'—']),fmt(r.points),...(recordsMode==='margins'?[r.score||'—']:[]),r.source]))+
 '</section><section class="aw-section"><div class="aw-heading"><h3>Record coverage</h3><div class="aw-modes"><button id="aw-refresh" '+(loading?'disabled':'')+'>Refresh current season</button><button id="aw-history" '+(loading?'disabled':'')+'>Check prior ESPN seasons</button></div></div>'+
 '<p class="muted" role="status">'+E(loading?'Checking ESPN records…':archiveStatus+' · '+available+' season(s) loaded from ESPN')+'</p>'+
 table(['Season','ESPN coverage','Commissioner archive'],years().map(y=>[y,seasons.has(y)?seasons.get(y).weeks+' completed scoring weeks'+(seasons.get(y).regularComplete?' · regular season complete':'')+(errors.has(y)?' · refresh failed':''):errors.get(y)||'Not checked',manual(y)?manual(y).source:'Not recorded']))+
 '<p class="muted">Historical seasons are checked on request; private ESPN seasons may require commissioner entry. Current-season data uses the existing read-only matchup connection if ESPN is private.</p></section>';
 root.querySelector('#aw-year').onchange=e=>{picked=Number(e.target.value);draw()};
 root.querySelector('#aw-filter').onchange=e=>{filter=e.target.value;draw()};
 for(const b of root.querySelectorAll('[data-record]'))b.onclick=()=>{recordsMode=b.dataset.record;draw()};
 root.querySelector('#aw-refresh').onclick=()=>run([CURRENT]);
 root.querySelector('#aw-history').onclick=()=>run(years().filter(y=>y!==CURRENT));
}
async function run(list){if(loading)return;loading=true;draw();try{for(let i=0;i<list.length;i+=2)await Promise.all(list.slice(i,i+2).map(loadSeason))}finally{loading=false;draw()}}
async function fetchArchive(){try{const r=await fetch('awards.json',{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Archive missing');archive=archiveCheck(await r.json());archiveStatus='Commissioner archive loaded'}catch{archiveStatus='Commissioner archive unavailable'}draw()}
function mount(el){root=el;draw();if(!initialized){initialized=true;archiveFlight=fetchArchive();void run([CURRENT])}}
window.FFDLAwards={mount,tests:{analyze,normalizeRaw,archiveCheck}};
})();
