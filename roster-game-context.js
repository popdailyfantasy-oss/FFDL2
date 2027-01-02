(function(root){
'use strict';
const teams={1:'ATL',2:'BUF',3:'CHI',4:'CIN',5:'CLE',6:'DAL',7:'DEN',8:'DET',9:'GB',10:'TEN',11:'IND',12:'KC',13:'LV',14:'LAR',15:'MIA',16:'MIN',17:'NE',18:'NO',19:'NYG',20:'NYJ',21:'PHI',22:'ARI',23:'PIT',24:'LAC',25:'SF',26:'SEA',27:'TB',28:'WAS',29:'CAR',30:'JAX',33:'BAL',34:'HOU'};
const positions={1:'QB',2:'RB',3:'WR',4:'TE'},abbr=new Set(Object.values(teams)),validRank=x=>Number.isInteger(x)&&x>=1&&x<=32;
const validWeek=(s,w)=>Number.isInteger(s)&&s>=2018&&s<=2099&&Number.isInteger(w)&&w>=1&&w<=18;
const timestamp=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))?s:null;
function positionalRatings(payload,season,week){
 if(!payload||Number(payload.id)!==25556||(payload.seasonId!=null&&Number(payload.seasonId)!==season)||(payload.scoringPeriodId!=null&&Number(payload.scoringPeriodId)!==week))return new Map();
 const raw=payload.positionAgainstOpponent?.positionalRatings,out=new Map();
 for(const [id,pos] of Object.entries(positions)){
  const byOpponent=raw?.[id]?.ratingsByOpponent;
  if(!byOpponent||typeof byOpponent!=='object')continue;
  const all=new Map();
  for(const tid of Object.keys(teams)){const rank=byOpponent[tid]?.rank;if(validRank(rank))all.set(Number(tid),rank)}
  if(all.size)out.set(pos,all);
 }
 return out;
}
function rankClass(x){return !validRank(x)?'':x<=11?'de-oprk-tough':x>=22?'de-oprk-favorable':'de-oprk-neutral'}
function ordinal(x){if(!validRank(x))return '—';return x+([11,12,13].includes(x)?'th':({1:'st',2:'nd',3:'rd'}[x%10]||'th'))}
function normalize(league,scoreboard,season,week,ratings=null){
 if(!validWeek(season,week)||league?.id!==25556||league.seasonId!==season||league.scoringPeriodId!==week||!Array.isArray(league.teams)||league.teams.length!==12||new Set(league.teams.map(t=>t.id)).size!==12)throw Error('Invalid weekly roster');
 if(scoreboard?.season?.year!==season||scoreboard.season.type!==2||scoreboard.week?.number!==week||!Array.isArray(scoreboard.events))throw Error('Invalid NFL schedule');
 const games=new Map(),ambiguous=new Set(),players=new Map(),seen=new Set(),ranks=positionalRatings(ratings,season,week);
 for(const e of scoreboard.events){
  const c=e.competitions?.[0],s=c?.status?.type||e.status?.type,cs=c?.competitors;
  if(!Array.isArray(cs)||cs.length!==2)continue;
  for(const x of cs){
   const id=Number(x.team?.id),opp=Number(cs.find(y=>y!==x)?.team?.id);
   if(!teams[id]||!teams[opp]||id===opp||!['home','away'].includes(x.homeAway))continue;
   if(games.has(id)){ambiguous.add(id);continue}
   const kickoff=timestamp(c.date||e.date);
   games.set(id,{opponentId:opp,opponent:(x.homeAway==='away'?'@ ':'vs ')+teams[opp],kickoff,status:s?.completed===true?'Final':s?.state==='in'?'Live':null});
  }
 }
 for(const t of scoreboard.week.teamsOnBye||scoreboard.teamsOnBye||[]){const id=Number(t.id||t.team?.id);if(teams[id]&&!games.has(id))games.set(id,{opponentId:null,opponent:'BYE',kickoff:null,status:null})}
 for(const t of league.teams){
  if(!Array.isArray(t.roster?.entries))throw Error('Incomplete roster');
  for(const e of t.roster.entries){
   const p=e.playerPoolEntry?.player,id=Number(p?.id),team=Number(p?.proTeamId);
   if(!Number.isSafeInteger(id)||id<=0||seen.has(id))throw Error('Ambiguous player identity');
   seen.add(id);if(!teams[team])continue;
   const g=ambiguous.has(team)?null:games.get(team);
   const position=positions[p?.defaultPositionId]||null,opponentRank=position&&g?.opponentId?ranks.get(position)?.get(g.opponentId)??null:null;
   players.set(id,{nfl:teams[team],position,opponent:g?.opponent||null,kickoff:g?.kickoff||null,status:g?.status||null,opponentRank,injury:p.injuryStatus||null,news:root.DEPlayerSignals?.news(p)||null});
  }
 }
 return players;
}
const kickoffText=x=>x?.kickoff?new Date(x.kickoff).toLocaleString('en-US',{timeZone:'America/New_York',weekday:'short',hour:'numeric',minute:'2-digit'})+' ET':null;
// A shared feed contains only NFL game context for player IDs, no owner names,
// fantasy franchise assignments, contracts, accounts, tokens or credentials.
function centralFeed(league,scoreboard,ratings,season,week,now=new Date()){
 const ranks=positionalRatings(ratings,season,week);
 if(Object.values(positions).some(pos=>ranks.get(pos)?.size!==32))throw Error('Incomplete positional rankings: need all 32 NFL teams for QB, RB, WR, TE');
 const mapped=normalize(league,scoreboard,season,week,ratings);
 const players={};
 for(const [id,x] of [...mapped].sort((a,b)=>a[0]-b[0])){
  const {nfl,position,opponent,kickoff,status,opponentRank}=x;
  players[id]={nfl,position,opponent,kickoff,status,opponentRank};
 }
 if(!Object.values(players).some(p=>validRank(p.opponentRank)))throw Error('No rank matched a verified roster player');
 return {schema:1,leagueId:25556,season,week,generatedAt:now.toISOString(),players};
}
function readCentral(feed,season,week,now=Date.now()){
 const empty=()=>new Map(),ts=Date.parse(feed?.generatedAt);
 if(!validWeek(season,week)||feed?.schema!==1||feed.leagueId!==25556||feed.season!==season||feed.week!==week||!Number.isFinite(ts)||now-ts>8*3600000||ts-now>5*60000||!feed.players||typeof feed.players!=='object'||Array.isArray(feed.players)||Object.keys(feed.players).length>300)return empty();
 const result=new Map();
 for(const [key,x] of Object.entries(feed.players)){
  const id=Number(key),opp=typeof x?.opponent==='string'?x.opponent.match(/^(?:@ |vs )([A-Z]{2,3})$/):null;
  if(!/^[1-9]\d{0,12}$/.test(key)||!Number.isSafeInteger(id)||!abbr.has(x?.nfl)||!(x.position===null||Object.values(positions).includes(x.position))||!(x.opponent===null||x.opponent==='BYE'||(opp&&abbr.has(opp[1])&&opp[1]!==x.nfl))||!(x.kickoff===null||timestamp(x.kickoff))||![null,'Live','Final'].includes(x.status)||!(x.opponentRank===null||(validRank(x.opponentRank)&&!!opp&&!!x.position)))return empty();
  result.set(id,{nfl:x.nfl,position:x.position,opponent:x.opponent,kickoff:x.kickoff,status:x.status,opponentRank:x.opponentRank});
 }
 return result;
}
function mergeContext(direct,central){
 const out=new Map(central);
 for(const [id,x] of direct){
  const c=central.get(id),compatible=c&&c.nfl===x.nfl&&c.position===x.position&&c.opponent===x.opponent;
  out.set(id,{...x,opponentRank:x.opponentRank??(compatible?c.opponentRank:null)});
 }
 return out;
}
if(typeof module==='object'&&module.exports){module.exports={normalize,kickoffText,positionalRatings,rankClass,ordinal,centralFeed,readCentral,mergeContext};return}
const cache=new Map();
async function json(url){const r=await fetch(url,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
function get(season,week){
 if(!validWeek(season,week))return Promise.resolve(new Map());
 const key=season+':'+week,old=cache.get(key);if(old&&Date.now()-old.at<120000)return old.promise;
 const base='https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/'+season+'/segments/0/leagues/25556';
 const direct=Promise.all([json(base+'?scoringPeriodId='+week+'&view=mRoster&view=mTeam'),json('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates='+season+'&seasontype=2&week='+week),json(base+'?scoringPeriodId='+week+'&view=mPositionalRatings').catch(()=>null)]).then(([l,s,r])=>normalize(l,s,season,week,r)).catch(()=>new Map());
 const saved=json('player-context.json').then(x=>readCentral(x,season,week)).catch(()=>new Map());
 const promise=Promise.all([direct,saved]).then(([a,b])=>mergeContext(a,b));
 cache.set(key,{at:Date.now(),promise});return promise;
}
root.DERosterGames={get,kickoffText,rankClass,ordinal};
})(typeof window==='undefined'?globalThis:window);
