/* Read-only current matchup strip. Shares the Matchup Center schedule request. */
(()=>{'use strict';
const E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=x=>typeof x==='number'&&Number.isFinite(x),id=x=>Number.isSafeInteger(x)&&x>0;
const points=x=>num(x)?x.toFixed(2):'—';
const stamp=x=>new Date(x).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' ET';
let root=null,stored=()=>null,last=null,failed=false,inflight=null,lastAttempt=0;
function current(result){
 const v=result?.v;
 if(!v||v.season!==window.FFDLMatchData?.SEASON||!id(v.current)||!Array.isArray(v.matches)||!Array.isArray(v.teams))return null;
 const names=new Map(v.teams.map(t=>[t.id,t.name]));
 const games=v.matches.filter(m=>m.period===v.current&&id(m.id)&&id(m.away?.teamId)&&id(m.home?.teamId)&&m.away.teamId!==m.home.teamId&&names.has(m.home.teamId)&&names.has(m.away.teamId)).map(m=>{
  const final=v.final===true&&['HOME','AWAY','TIE'].includes(m.winner),score=s=>final?s.points:s.live??s.points;
  return {id:m.id,away:names.get(m.away.teamId),home:names.get(m.home.teamId),awayPoints:score(m.away),homePoints:score(m.home),final,winner:final?m.winner:null};
 });
 return {period:v.current,weeks:v.periods?.[v.current],games,checked:result.checked,source:result.src,stored:false};
}
function snapshot(s){
 if(s?.season!==window.FFDLMatchData?.SEASON||!Array.isArray(s.teams))return null;
 const b=window.DEIndependentRosters?.validScoreboard(s.scoreboard);if(!b)return null;
 const names=new Map(s.teams.map(t=>[t.id,t.name]));
 const games=b.games.map(g=>({id:g.id,away:names.get(g.awayId)||'Franchise '+g.awayId,home:names.get(g.homeId)||'Franchise '+g.homeId,awayPoints:g.awayPoints,homePoints:g.homePoints,final:g.final,winner:g.final?g.winner:null}));
 return {period:b.period,games,source:'Stored scores',checked:Date.parse(s.preparedAt),stored:true};
}
function choose(fresh,backup,isFailed){
 // Never replace known current schedule with an older period. On feed failure,
 // allow a newer verified release to supersede cached scores; label all caches.
 if(!fresh)return backup;
 if(backup&&isFailed&&(backup.period>fresh.period||(backup.period===fresh.period&&backup.checked>fresh.checked)))return backup;
 return fresh;
}
function markup(s,isFailed){
 if(!s)return '<div class="de-ticker-head"><strong>Matchups</strong><a href="#matchups">All matchups</a></div><p class="de-ticker-note" role="status">'+(isFailed?'Scores currently unavailable.':'Loading current matchup scores…')+'</p>';
 const week=Array.isArray(s.weeks)&&s.weeks.length?s.weeks.join('–'):null;
 const label=week?'NFL week '+week:'Matchup period '+s.period;
 const reported=(s.stored?'Stored scores':isFailed?'Last loaded scores':s.source||'ESPN scores')+(Number.isFinite(s.checked)?' · '+stamp(s.checked):'');
 const line=(name,score,win)=>'<span class="de-ticker-team'+(win?' de-ticker-winner':'')+'"><span class="de-ticker-name">'+E(name)+'</span><strong>'+points(score)+'</strong></span>';
 const cards=s.games.map(g=>'<a class="de-ticker-game" href="#matchups/'+s.period+'/'+g.id+'" aria-label="'+E(g.away+' '+points(g.awayPoints)+' versus '+g.home+' '+points(g.homePoints)+' · '+(g.final?'Final':'Current matchup')+' · Open box score')+'">'+line(g.away,g.awayPoints,g.final&&g.winner==='AWAY')+line(g.home,g.homePoints,g.final&&g.winner==='HOME')+'<small>'+ (g.final?'Final':s.stored||isFailed?'Latest reported':'Current')+'</small></a>').join('');
 return '<div class="de-ticker-head"><strong>'+E(label)+'</strong><span class="de-ticker-source">'+E(reported)+'</span><a href="#matchups">All matchups</a></div>'+(cards?'<div class="de-ticker-track" tabindex="0" aria-label="Current matchup scores; scroll to see all games">'+cards+'</div>':'<p class="de-ticker-note">No two-team matchups reported for this period.</p>');
}
function draw(){
 if(!root?.isConnected)return;
 const selected=choose(last,snapshot(stored()),failed),html=markup(selected,failed);
 if(root.innerHTML===html)return;
 // Preserve horizontal position and focused game on score updates.
 const pos=root.querySelector('.de-ticker-track')?.scrollLeft||0,focus=root.contains(document.activeElement)?document.activeElement:null,href=focus?.getAttribute('href'),track=focus?.classList.contains('de-ticker-track');
 root.innerHTML=html;
 const next=root.querySelector('.de-ticker-track');
 if(next)next.scrollLeft=pos;
 if(href)Array.from(root.querySelectorAll('a')).find(a=>a.getAttribute('href')===href)?.focus({preventScroll:true});else if(track)next?.focus({preventScroll:true});
}
function refresh(){
 if(!root?.isConnected||document.hidden||inflight)return;
 if(Date.now()-lastAttempt<25000){draw();return;}
 lastAttempt=Date.now();
 inflight=Promise.resolve().then(()=>window.FFDLMatches.getCurrentSchedule()).then(result=>{
  const v=current(result);if(!v)throw Error('Invalid schedule');last=v;failed=false;
 }).catch(()=>{failed=true;}).finally(()=>{inflight=null;draw();});
 return inflight;
}
function mount(el,getStored){root=el;stored=getStored;draw();void refresh();}
window.addEventListener('de-roster-change',draw);
window.addEventListener('de-account-change',()=>queueMicrotask(draw));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
setInterval(()=>{void refresh();},30000);
window.DEScoreTicker={mount,tests:{current,snapshot,choose,markup}};
})();
