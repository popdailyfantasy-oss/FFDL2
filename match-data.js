/* FFDL II: read-only, allowlisted ESPN match projections. Shared by browser and optional extension. */
(function(g){'use strict';
const LEAGUE=25556,SEASON=2026,MIN_SEASON=2018;
const year=y=>{if(!Number.isInteger(y)||y<MIN_SEASON||y>SEASON)throw Error("Invalid season");return y};
const base=y=>`https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${year(y)}/segments/0/leagues/${LEAGUE}`;
const num=v=>typeof v==='number'&&Number.isFinite(v)?v:null, int=v=>Number.isInteger(v)?v:null, str=(v,n=120)=>typeof v==='string'?v.slice(0,n):'', team=v=>Number.isInteger(v)&&v>=1&&v<=12?v:null;
const valid=(x,season=SEASON)=>{if(x?.id!==LEAGUE||x.seasonId!==year(season)||!Array.isArray(x.schedule)||x.teams?.length!==12||new Set(x.teams.map(t=>team(t.id))).size!==12||x.teams.some(t=>!team(t.id)))throw Error('ESPN league data incomplete or does not match FFDL II.');return x};
const label=t=>str(t.name)||str([t.location,t.nickname].filter(Boolean).join(' '))||'Team '+t.id;
function scheduleURL(season=SEASON){return base(season)+'?view=mMatchup&view=mMatchupScore&view=mTeam&view=mSettings'}
function detailURL(week,period,season=SEASON){if(!Number.isInteger(week)||week<1||week>18||!Number.isInteger(period)||period<1||period>18)throw Error('Invalid week');return base(season)+'?scoringPeriodId='+week+'&matchupPeriodId='+period+'&view=mBoxscore&view=mMatchup&view=mMatchupScore&view=mTeam&view=mSettings&view=mRoster&view=mLiveScoring'}
function calendar(x){const s=x.settings?.scheduleSettings||{},periods={};for(const [k,v] of Object.entries(s.matchupPeriods||{})){const p=Number(k);if(Number.isInteger(p)&&p>=1&&p<=18&&Array.isArray(v)&&v.length&&v.every(w=>Number.isInteger(w)&&w>=1&&w<=18))periods[p]=v.slice()}
return {regular:int(s.matchupPeriodCount),playoffTeams:int(s.playoffTeamCount),periods,current:int(x.status?.currentMatchupPeriod),scoring:int(x.status?.latestScoringPeriod)??int(x.scoringPeriodId),final:x.status?.isActive===false&&Number.isInteger(x.status?.finalScoringPeriod)&&x.status?.latestScoringPeriod>=x.status.finalScoringPeriod};}
function rosterStats(side){if(!side)return null;return {teamId:team(side.teamId),points:num(side.totalPoints),live:num(side.totalPointsLive),projection:num(side.totalProjectedPointsLive)??num(side.totalProjectedPoints),byWeek:Object.fromEntries(Object.entries(side.pointsByScoringPeriod||{}).filter(([k,v])=>/^\d+$/.test(k)&&num(v)!==null))}}
function schedule(x,season=SEASON){valid(x,season);const c=calendar(x);if(!c.current)throw Error('No matchup period returned');return {season,...c,teams:x.teams.map(t=>({id:t.id,name:label(t),seed:int(t.playoffSeed),record:t.record?.overall&&[t.record.overall.wins,t.record.overall.losses,t.record.overall.ties??0].every(Number.isInteger)?[t.record.overall.wins,t.record.overall.losses,t.record.overall.ties??0].join('-'):''})),matches:x.schedule.filter(m=>Number.isInteger(m.id)&&m.id>0&&Number.isInteger(m.matchupPeriodId)&&m.matchupPeriodId>0&&m.matchupPeriodId<=18&&(team(m.home?.teamId)||team(m.away?.teamId))).map(m=>({id:m.id,period:m.matchupPeriodId,tier:str(m.playoffTierType,60),winner:['HOME','AWAY','TIE'].includes(m.winner)?m.winner:null,home:rosterStats(m.home),away:rosterStats(m.away)}))}}
const pos={1:'QB',2:'RB',3:'WR',4:'TE',5:'K',16:'D/ST'};const nfl={1:'ATL',2:'BUF',3:'CHI',4:'CIN',5:'CLE',6:'DAL',7:'DEN',8:'DET',9:'GB',10:'TEN',11:'IND',12:'KC',13:'LV',14:'LAR',15:'MIA',16:'MIN',17:'NE',18:'NO',19:'NYG',20:'NYJ',21:'PHI',22:'ARI',23:'PIT',24:'LAC',25:'SF',26:'SEA',27:'TB',28:'WSH',29:'CAR',30:'JAX',33:'BAL',34:'HOU'};
// The explicitly requested scoring-period roster is authoritative. ESPN's
// rosterForMatchupPeriod is a scoring aggregate: it omits non-scoring players,
// assigns every aggregate entry to slot 0, and lacks weekly stats. Never use it
// to construct a lineup, even when the matchup spans a single NFL week.
const BOX_SCHEMA=2;
function playerRows(entries,week,weeklyPool=false,season=SEASON){
 if(!Array.isArray(entries))return null;
 const seen=new Set(),rows=[];
 for(const e of entries){
  const q=e.playerPoolEntry,p=q?.player;
  if(!p||!Number.isInteger(p.id)||p.id<=0||seen.has(p.id)||!Number.isInteger(e.lineupSlotId)||!str(p.fullName))continue;
  seen.add(p.id);
  const stats=Array.isArray(p.stats)?p.stats:[];
  const stat=source=>num(stats.find(s=>s.seasonId===season&&s.scoringPeriodId===week&&s.statSourceId===source&&s.statSplitTypeId===1)?.appliedTotal);
  // Only the requested weekly box roster's pool total is a verified weekly
  // points fallback. The general team roster can contain season/other totals.
  const points=stat(0)??(weeklyPool?num(q.appliedStatTotal):null);
  rows.push({id:p.id,name:str(p.fullName),slot:e.lineupSlotId,position:pos[p.defaultPositionId]||'',nfl:nfl[p.proTeamId]||'',proTeamId:int(p.proTeamId),points,projection:stat(1),injury:str(e.injuryStatus,40)||str(p.injuryStatus,40)});
 }
 return rows.length?rows:null;
}
function box(x,period,id,week,season=SEASON){
 valid(x,season);
 const m=x.schedule.find(m=>m.id===id&&m.matchupPeriodId===period);
 if(!m)throw Error('Requested ESPN matchup not found.');
 const c=calendar(x);
 if(!(c.periods[period]||[period]).includes(week))throw Error('Week does not belong to matchup');
 const requestedWeek=x.scoringPeriodId===week;
 // "CurrentScoringPeriod" refers to the scoringPeriodId in THIS response,
 // not the real-world current week. Verified against weeks 15 and 16.
 const currentWeek=requestedWeek&&week===c.scoring&&period===c.current;
 const rows=side=>{
  if(!team(side?.teamId)||!requestedWeek)return null;
  const weekly=playerRows(side.rosterForCurrentScoringPeriod?.entries,week,true,season);
  if(weekly)return weekly;
  // Safe fallback only for a genuinely current matchup. No pool total here.
  if(currentWeek)return playerRows(x.teams.find(t=>t.id===side.teamId)?.roster?.entries,week,false,season);
  return null;
 };
 return {schema:BOX_SCHEMA,season,period,id,week,home:{teamId:team(m.home?.teamId),rows:rows(m.home)},away:{teamId:team(m.away?.teamId),rows:rows(m.away)}};
}
function gameMap(x,week,season=SEASON){if(x?.season?.year!==season||x.season.type!==2||x.week?.number!==week||!Array.isArray(x.events))return {};const out={};for(const e of x.events){const game=e.competitions?.[0],c=game?.competitors;if(!Array.isArray(c)||c.length!==2)continue;for(const t of c){const other=c.find(y=>y!==t),id=Number(t.team?.id);if(!Number.isInteger(id)||id<=0)continue;const st=game.status?.type||e.status?.type||{},done=st.completed===true;let status=str(st.shortDetail||st.detail||st.description,80);if(done&&t.score!=null&&other.score!=null)status=(t.winner===true?'W ':other.winner===true?'L ':'T ')+str(String(t.score),8)+'–'+str(String(other.score),8)+' Final';out[id]={opponent:(t.homeAway==='away'?'@ ':'vs ')+str(other.team?.abbreviation,8),status}}}for(const t of x.week.teamsOnBye||x.teamsOnBye||[]){const id=Number(t.id||t.team?.id);if(id&&!out[id])out[id]={opponent:'BYE',status:'Bye week'}}return out;}
g.FFDLMatchData={LEAGUE,SEASON,MIN_SEASON,BOX_SCHEMA,scheduleURL,detailURL,schedule,box,gameMap};
})(globalThis);
