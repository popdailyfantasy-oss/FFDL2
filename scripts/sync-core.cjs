'use strict';
const ESPN='https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/2026/segments/0/leagues/25556?view=mRoster&view=mTeam&view=mSettings&view=mMatchup&view=mMatchupScore&view=mLiveScoring';
const SHEET='https://script.google.com/macros/s/AKfycbwuB36srY4wWkWz2QXqQ_bY7TeYkmNV-prkdJ8Qds-djBRn9hVvkFO46h1IXpe3yM-S/exec';
const numeric=x=>typeof x==='number'&&Number.isFinite(x)?x:null;
const id=x=>Number.isSafeInteger(x)&&x>0?x:null;
function scoreboard(espn){
 if(Number(espn?.id)!==25556||Number(espn?.seasonId)!==2026)throw Error('Wrong source league');
 const current=espn.status?.currentMatchupPeriod;
 if(!Number.isInteger(current)||current<1||current>25||!Array.isArray(espn.schedule))throw Error('Schedule incomplete');
 // If the league ends before NFL Week 18, show the most recent real matchup period.
 const periods=espn.schedule.map(m=>m.matchupPeriodId).filter(w=>Number.isInteger(w)&&w>=1&&w<=current);
 const period=periods.length?Math.max(...periods):current;
 const ended=espn.status?.isActive===false&&Number.isInteger(espn.status?.latestScoringPeriod)&&Number.isInteger(espn.status?.finalScoringPeriod)&&espn.status.latestScoringPeriod>=espn.status.finalScoringPeriod;
 const ids=new Set(),teams=new Set(),games=[];
 for(const m of espn.schedule.filter(m=>m.matchupPeriodId===period)){
  const home=id(m.home?.teamId),away=id(m.away?.teamId);
  // A bye/placeholder is not a matchup. Never invent opposing team or totals.
  if(!home||!away)continue;
  if(home>12||away>12||home===away||teams.has(home)||teams.has(away)||!id(m.id)||ids.has(m.id))throw Error('Duplicate or invalid matchup');
  ids.add(m.id);teams.add(home);teams.add(away);
  const marker=['HOME','AWAY','TIE'].includes(m.winner)?m.winner:'UNDECIDED';
  const hp=numeric(m.home.totalPoints),ap=numeric(m.away.totalPoints);
  const final=(period<current||ended)&&marker!=='UNDECIDED'&&hp!==null&&ap!==null;
  games.push({id:m.id,homeId:home,awayId:away,homePoints:final?hp:numeric(m.home.totalPointsLive)??hp,awayPoints:final?ap:numeric(m.away.totalPointsLive)??ap,winner:final?marker:'UNDECIDED',final});
 }
 return {period,games:games.sort((a,b)=>a.id-b.id)};
}
function canonicalize(lineup){
 return {...lineup,teams:lineup.teams.map(t=>({...t,entries:t.entries.slice().sort((a,b)=>a.id-b.id)}))};
}
function validateConfig(env){
 const u=new URL(env.DE_SUPABASE_URL);
 if(u.protocol!=='https:'||!/^([a-z0-9-]+)\.supabase\.co$/.test(u.hostname)||u.pathname!=='/'||u.search||u.hash||u.username||u.password||u.port)throw Error('Invalid Supabase project URL');
 if(!/^sb_publishable_[A-Za-z0-9_-]{12,}$/.test(env.DE_SUPABASE_PUBLISHABLE_KEY||''))throw Error('Use the publishable key');
 if(!env.DE_SYNC_EMAIL||!env.DE_SYNC_PASSWORD)throw Error('Missing dedicated worker credentials');
 return {url:u.origin,key:env.DE_SUPABASE_PUBLISHABLE_KEY,email:env.DE_SYNC_EMAIL,password:env.DE_SYNC_PASSWORD};
}
module.exports={ESPN,SHEET,scoreboard,canonicalize,validateConfig};
