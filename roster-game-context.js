(function(root){
'use strict';
const teams={1:'ATL',2:'BUF',3:'CHI',4:'CIN',5:'CLE',6:'DAL',7:'DEN',8:'DET',9:'GB',10:'TEN',11:'IND',12:'KC',13:'LV',14:'LAR',15:'MIA',16:'MIN',17:'NE',18:'NO',19:'NYG',20:'NYJ',21:'PHI',22:'ARI',23:'PIT',24:'LAC',25:'SF',26:'SEA',27:'TB',28:'WAS',29:'CAR',30:'JAX',33:'BAL',34:'HOU'};
const validWeek=(s,w)=>Number.isInteger(s)&&s>=2018&&s<=2099&&Number.isInteger(w)&&w>=1&&w<=18;
const timestamp=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))?s:null;
function normalize(league,scoreboard,season,week){
 if(!validWeek(season,week)||league?.id!==25556||league.seasonId!==season||league.scoringPeriodId!==week||!Array.isArray(league.teams)||league.teams.length!==12||new Set(league.teams.map(t=>t.id)).size!==12)throw Error('Invalid weekly roster');
 if(scoreboard?.season?.year!==season||scoreboard.season.type!==2||scoreboard.week?.number!==week||!Array.isArray(scoreboard.events))throw Error('Invalid NFL schedule');
 const games=new Map(),ambiguous=new Set(),players=new Map(),seen=new Set();
 for(const e of scoreboard.events){
  const c=e.competitions?.[0],s=c?.status?.type||e.status?.type,cs=c?.competitors;
  if(!Array.isArray(cs)||cs.length!==2)continue;
  for(const x of cs){
   const id=Number(x.team?.id),opp=Number(cs.find(y=>y!==x)?.team?.id);
   if(!teams[id]||!teams[opp]||id===opp||!['home','away'].includes(x.homeAway))continue;
   if(games.has(id)){ambiguous.add(id);continue}
   const kickoff=timestamp(c.date||e.date);
   games.set(id,{opponent:(x.homeAway==='away'?'@ ':'vs ')+teams[opp],kickoff,status:s?.completed===true?'Final':s?.state==='in'?'Live':null});
  }
 }
 for(const t of scoreboard.week.teamsOnBye||scoreboard.teamsOnBye||[]){const id=Number(t.id||t.team?.id);if(teams[id]&&!games.has(id))games.set(id,{opponent:'BYE',kickoff:null,status:null})}
 for(const t of league.teams){
  if(!Array.isArray(t.roster?.entries))throw Error('Incomplete roster');
  for(const e of t.roster.entries){
   const p=e.playerPoolEntry?.player,id=Number(p?.id),team=Number(p?.proTeamId);
   if(!Number.isSafeInteger(id)||id<=0||seen.has(id))throw Error('Ambiguous player identity');
   seen.add(id);if(!teams[team])continue;
   const g=ambiguous.has(team)?null:games.get(team);
   // Positional opponent ranks are not published in the verified sources.
   // Never substitute overall defensive rankings or invent a rank.
   players.set(id,{nfl:teams[team],opponent:g?.opponent||null,kickoff:g?.kickoff||null,status:g?.status||null,opponentRank:null,injury:p.injuryStatus||null,news:root.DEPlayerSignals?.news(p)||null});
  }
 }
 return players;
}
const kickoffText=x=>x?.kickoff?new Date(x.kickoff).toLocaleString('en-US',{timeZone:'America/New_York',weekday:'short',hour:'numeric',minute:'2-digit'})+' ET':null;
if(typeof module==='object'&&module.exports){module.exports={normalize,kickoffText};return}
const cache=new Map();
async function json(url){const r=await fetch(url,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
function get(season,week){
 if(!validWeek(season,week))return Promise.resolve(new Map());
 const key=season+':'+week,old=cache.get(key);
 if(old&&Date.now()-old.at<120000)return old.promise;
 const base='https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/'+season+'/segments/0/leagues/25556';
 const promise=Promise.all([json(base+'?scoringPeriodId='+week+'&view=mRoster&view=mTeam'),json('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates='+season+'&seasontype=2&week='+week)]).then(([l,s])=>normalize(l,s,season,week)).catch(()=>new Map());
 cache.set(key,{at:Date.now(),promise});return promise;
}
root.DERosterGames={get,kickoffText};
})(typeof window==='undefined'?globalThis:window);
