'use strict';
// Separate non-credentialed collection. This never writes to Supabase/ESPN.
const fs=require('node:fs'),path=require('node:path');
const {centralFeed,readCentral}=require('../roster-game-context.js');
const file=path.join(__dirname,'../player-context.json'),season=2026;
const base='https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/'+season+'/segments/0/leagues/25556';
async function json(url){const r=await fetch(url,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('ESPN HTTP '+r.status);const body=await r.text();if(body.length>20_000_000)throw Error('Oversize response');return JSON.parse(body)}
async function run(){
 const first=await json(base+'?view=mRoster&view=mTeam');
 if(first.id!==25556||first.seasonId!==season||!Number.isInteger(first.scoringPeriodId)||first.scoringPeriodId<1||first.scoringPeriodId>18)throw Error('No verified current regular-season scoring period');
 const week=first.scoringPeriodId;
 const [scoreboard,ratings]=await Promise.all([json('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates='+season+'&seasontype=2&week='+week),json(base+'?view=mPositionalRatings&scoringPeriodId='+week)]);
 const next=centralFeed(first,scoreboard,ratings,season,week);
 let old=null;try{old=JSON.parse(fs.readFileSync(file,'utf8'))}catch{}
 if(old&&readCentral(old,season,week).size&&Date.now()-Date.parse(old.generatedAt)<4*3600000&&JSON.stringify(old.players)===JSON.stringify(next.players)){console.log('PASS: current week '+week+' context unchanged; retained existing publication.');return}
 fs.writeFileSync(file+'.tmp',JSON.stringify(next)+'\n');fs.renameSync(file+'.tmp',file);
 console.log('PASS: Week '+week+' · '+Object.keys(next.players).length+' player records · '+Object.values(next.players).filter(x=>x.opponentRank!==null).length+' ranked. No private league fields published.');
}
if(require.main===module)run().catch(e=>{console.error('Player context not updated; previous publication retained. '+(String(e.message).match(/^ESPN HTTP \d+$/)?.[0]||'Source missing or incomplete.'));process.exitCode=1});
