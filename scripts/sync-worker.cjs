// Node 20+; no dependencies. No secrets, response bodies, or raw source records in logs.
'use strict';
const {prepare}=require('./roster-normalizer.cjs');
const {ESPN,SHEET,scoreboard,canonicalize,validateConfig}=require('./sync-core.cjs');
async function fetchJSON(url,init={},fetcher=fetch){
 const r=await fetcher(url,{...init,signal:AbortSignal.timeout(35000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 const length=Number(r.headers?.get?.('content-length')||0);
 if(length>20_000_000)throw Error('Oversize response');
 const body=await r.text();if(body.length>20_000_000)throw Error('Oversize response');
 try{return JSON.parse(body)}catch{throw Error('Non-JSON response')}
}
async function run(env=process.env,fetcher=fetch,log=console.log){
 const cfg=validateConfig(env),mode=env.DE_SYNC_MODE||'verify';
 if(!['verify','publish'].includes(mode))throw Error('Unsupported mode');
 const base={'apikey':cfg.key,'Content-Type':'application/json','Accept':'application/json'};
 let token;
 try{
  const auth=await fetchJSON(cfg.url+'/auth/v1/token?grant_type=password',{method:'POST',headers:base,redirect:'error',body:JSON.stringify({email:cfg.email,password:cfg.password})},fetcher);
  token=auth.access_token;if(typeof token!=='string'||token.length<20)throw Error('Missing access token');
 }catch{throw Error('Sync worker sign-in failed; verify the dedicated account and repository secrets.')}
 const rpc=(name,body={})=>fetchJSON(cfg.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{...base,Authorization:'Bearer '+token},redirect:'error',body:JSON.stringify(body)},fetcher);
 try{const check=await rpc('de_v174_worker_check');if(check?.ready!==true||check.leagueId!==25556||check.season!==2026)throw Error('Worker not ready')}
 catch{throw Error('Worker is not registered or SQL migration is not installed.')}
 let failure='sheet_unavailable',sheet,espn,normalized,scores;
 try{
  sheet=await fetchJSON(SHEET,{headers:{Accept:'application/json'},cache:'no-store'},fetcher);
  failure='espn_unavailable';
  espn=await fetchJSON(ESPN,{headers:{Accept:'application/json'},cache:'no-store',redirect:'error'},fetcher);
  failure='reconciliation_failed';
  normalized=prepare(sheet,espn,new Date());
  if(normalized.problems.length)throw Error('Roster reconciliation failed ('+normalized.problems.length+' discrepancies)');
  scores=scoreboard(espn);
  if(mode==='verify'){log('PASS: dedicated worker, 12 teams, '+normalized.review.reduce((n,r)=>n+r.espn,0)+' players, 96 picks, '+scores.games.length+' matchups. No publish performed.');return {result:'verified'};}
  failure='publish_failed';
  const result=await rpc('de_v174_publish',{p_sheet:sheet,p_lineup:canonicalize(normalized.lineup),p_scoreboard:scores});
  if(result?.ok!==true||!['published','unchanged'].includes(result.result)||!Number.isSafeInteger(result.releaseId))throw Error('Invalid publish response');
  log('PASS: '+result.result+' · roster release '+result.releaseId+' · lineup week '+normalized.lineup.week+' · matchup period '+scores.period);
  return result;
 }catch(e){
  // Verification is genuinely read-only; the scheduled/publish mode records a safe status.
  if(mode==='publish'){try{await rpc('de_v174_report_failure',{p_code:failure})}catch{}}
  const hint={sheet_unavailable:'Sheet source unavailable.',espn_unavailable:'ESPN source unavailable. If the league is private, use the manual import and report this blocker; no credentials were requested.',reconciliation_failed:'Roster or scoreboard validation failed. Re-run V17.3 manual review to see discrepancies.',publish_failed:'Supabase rejected the publish. Check SQL installation, source time, and the audit.'}[failure];
  throw Error(hint);
 }
}
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={run,fetchJSON};
