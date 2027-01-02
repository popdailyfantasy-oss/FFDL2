(function(root){
'use strict';
const counts={0:1,2:2,4:3,6:1,23:1,20:12,21:2},names={0:'QB',2:'RB',4:'WR',6:'TE',23:'FLEX',20:'BN',21:'IR'},order=[0,2,4,6,23,20,21];
const usable=x=>!x.stale||['preserved','source_changed'].includes(x.reconciliation);
const eligible=(p,s)=>s===20||(s===21&&p.irAllowed===true&&['O','OUT','IR','INJURY_RESERVE','INJURED_RESERVE','INJURY RESERVE','INJURED RESERVE'].includes(String(p.injury||'').trim().toUpperCase()))||(s===0&&p.position==='QB')||(s===2&&p.position==='RB')||(s===4&&p.position==='WR')||(s===6&&p.position==='TE')||(s===23&&['RB','WR','TE'].includes(p.position));
function valid(players,slots,previous=[]){
 if(!Array.isArray(players)||!Array.isArray(slots)||players.length!==slots.length)return false;
 const map=new Map(players.map(p=>[p.id,p])),seen=new Set(),use={};
 return slots.every(s=>{const p=map.get(s.id);if(!p||seen.has(s.id)||!Number.isInteger(s.slot)||!Object.hasOwn(counts,s.slot)||(!eligible(p,s.slot)&&!(s.slot===21&&previous.some(x=>x.id===s.id&&x.slot===21))))return false;seen.add(s.id);use[s.slot]=(use[s.slot]||0)+1;return use[s.slot]<=counts[s.slot]});
}
function move(players,slots,id,to,swap=null){
 const from=slots.find(s=>s.id===id);if(!from)return null;
 const next=slots.map(x=>({...x}));next.find(s=>s.id===id).slot=to;
 if(swap!==null){if(swap===id||!slots.some(x=>x.id===swap&&x.slot===to))return null;next.find(x=>x.id===swap).slot=from.slot}
 return valid(players,next,slots)?next:null;
}
if(typeof module==='object'&&module.exports){module.exports={counts,eligible,valid,move};return}
const $=id=>document.getElementById(id), el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=String(text);if(cls)n.className=cls;return n};
const opt=(v,t)=>{const n=el('option',t);n.value=String(v);return n}, money=x=>typeof x==='number'?'$'+x.toFixed(2):'—', stat=x=>typeof x==='number'?x.toFixed(2):'—';
let api=null,identity=null,unsub=null,cache=new Map(),inflight=new Map(),epoch=0,busy=false,blockCache=null,blockFlight=null,notice='',bad=false,remoteTimer=null;
const teamNode=()=>document.querySelector('[data-de-inline-team]'),blockNode=()=>$('de-pilot-trade-block');
function message(text,error=false){notice=text;bad=error;const n=$('de-inline-feedback');if(n){n.textContent=text;n.className=error?'de-inline-error':'de-inline-success'}}
function connect(bridge){api=bridge;mount()}
function clear(){epoch++;cache.clear();inflight.clear();blockCache=null;blockFlight=null;busy=false;notice='';if(unsub){try{unsub()}catch{}unsub=null}clearTimeout(remoteTimer)}
root.addEventListener('de-account-change',e=>{clear();identity=e.detail||null;mount()});
function ensureSub(){
 if(unsub||!api||!identity)return;
 try{unsub=api.subscribe(fid=>{cache.delete(Number(fid));blockCache=null;clearTimeout(remoteTimer);remoteTimer=setTimeout(()=>{if(!document.hidden&&!busy)mount(true)},1200)})}catch{}
}
function button(label,fn,disabled=false){let b=el('button',label,'de-inline-button');b.type='button';b.disabled=disabled;b.onclick=fn;return b}
const showTeam=(n,data)=>{
 if(!n||Number(n.dataset.deInlineTeam)!==data.team)return;
 const editable=data.canEdit===true&&identity?.franchiseId===data.team&&['owner','commissioner'].includes(identity?.role);
 const pmap=new Map(data.players.map(p=>[p.id,p]));
 const bar=el('div',null,'de-inline-bar'),title=el('div'),actions=el('div',null,'de-inline-actions');
 title.append(el('h3','Roster & lineup'),el('small',data.reconciliation==='preserved'?'Saved lineup reconciled · Week '+data.week:data.reconciliation==='source_changed'?'Roster changed · latest ESPN slots shown':data.stale?'Rehearsal outdated · latest ESPN slots shown':data.saved?'Saved rehearsal · Week '+data.week+' · revision '+data.revision:'ESPN snapshot · Week '+data.week+' · no saved rehearsal','muted'));
 actions.append(button('Refresh lineup',()=>mount(true),busy));
 if(editable)actions.append(button('Reset to ESPN',()=>mutate(data,'reset'),busy));
 const official=el('a','Official ESPN lineup');official.href='https://fantasy.espn.com/football/team?leagueId=25556&teamId='+data.team;official.target='_blank';official.rel='noopener';actions.append(official);
 bar.append(title,actions);
 const msg=el('p',notice,bad?'de-inline-error':'de-inline-success');msg.id='de-inline-feedback';msg.setAttribute('role','status');msg.setAttribute('aria-live','polite');
 const note=el('p','Rehearsal · Lineup moves and trade-block changes save here immediately. Official ESPN scoring, salary cap and Google Sheet records are unchanged. Game locks are not active.','muted');
 const mismatch=Number(n.dataset.deRelease)!==data.releaseId?el('p','Lineup release #'+data.releaseId+' is different from the cap/picks snapshot above. Check for a newer snapshot.','de-inline-warning'):null;
 const info=data.reconciliation==='preserved'?'Your saved lineup was kept after the source update. Move or swap as usual; the next save will use the current roster.':data.reconciliation==='source_changed'?'Roster or positions changed, so the latest ESPN slots are shown. Review the lineup; your next move saves this version.':data.stale?'Reconciliation unavailable. Refresh after installing V18.1 or use the existing Reset to ESPN option.':'';
 const warning=info?el('p',info,'de-inline-warning'):null;
 const issues=[];
 const starterCount=data.slots.filter(s=>![20,21].includes(s.slot)).length;
 if(starterCount<8)issues.push((8-starterCount)+' empty starting slot'+(8-starterCount===1?'':'s'));
 if(data.players.length<18)issues.push((18-data.players.length)+' below the 18-player roster minimum');
 if(data.players.length>22)issues.push((data.players.length-22)+' above the 22-player maximum');
 const irCount=data.slots.filter(s=>s.slot===21&&!eligible(pmap.get(s.id),21)).length;
 if(irCount)issues.push(irCount+' IR-ineligible player'+(irCount===1?' remains':'s remain')+' in IR');
 if(Number.isFinite(data.capAvailable)&&data.capAvailable<0)issues.push(money(-data.capAvailable)+' over cap (official sheet)');
 const ir=data.irOptimization;
 const irInfo=ir?el('p','Automatic IR · highest-salary eligible bench/IR players. '+(Number.isFinite(ir.irSalary)?'Eligible IR slot salary: '+money(ir.irSalary)+'. ':'')+(Number.isFinite(ir.sheetRelief)?'Official sheet relief: '+money(ir.sheetRelief)+'. ':'')+(Number.isFinite(ir.topTwoEligible)&&ir.irSalary!==ir.topTwoEligible?'Top-two eligible roster total: '+money(ir.topTwoEligible)+' (may include a starter). ':'')+(ir.warning||'')+' '+(ir.changes?.length?'Automatic moves: '+ir.changes.map(x=>x.name+' → '+names[x.to]).join(', '):''),'muted'):null;
 const compliance=issues.length?el('p','Review: '+issues.join(' · '),'de-inline-warning'):null;
 const scroll=el('div',null,'scroll de-inline-scroll de-roster-refined');scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label','Roster lineup and trade block');
 const table=el('table'),thead=el('thead'),hr=el('tr');
 const heads=['Slot','Player','NFL matchup','Salary','Years','Injury','Tag','Proj.','FPTS','IR relief','Actions'];
 for(const h of heads){const th=el('th',h);th.scope='col';hr.append(th)}thead.append(hr);table.append(thead);
 const body=el('tbody'),gameNodes=[];let opened=null;
 for(const slot of order){
  if([0,20,21].includes(slot)){const g=el('tr',null,'lineup-group'),group=slot===0?'Starting lineup':slot===20?'Bench':'Injured reserve',filled=data.slots.filter(s=>slot===0?![20,21].includes(s.slot):s.slot===slot).length,th=el('th',group+' · '+filled+' / '+(slot===0?8:counts[slot]));th.colSpan=heads.length;th.scope='rowgroup';th.append(el('small','PTS / PROJ','de-roster-group-score'));g.append(th);body.append(g)}
  const ps=data.slots.filter(s=>s.slot===slot).map(s=>pmap.get(s.id)).filter(Boolean);
  for(let j=0;j<counts[slot];j++){
   const p=ps[j],tr=el('tr',null,p?'':'empty-lineup');tr.append(el('td',names[slot]));
   if(!p){const empty=el('td','Empty');tr.append(empty);for(let k=2;k<heads.length;k++)tr.append(el('td','—'));body.append(tr);continue}
   const pc=el('td',null,'de-roster-player'),line=el('div',null,'de-roster-playerline'),link=el('a',p.name,'de-inline-player'),nfl=el('span','','de-nfl-abbr');
   link.href='#research';link.onclick=()=>{if(root.DynastyTools&&typeof root.DynastyTools.openPlayer==='function')root.DynastyTools.openPlayer(String(p.id))};line.append(link,nfl);
   const badge=(text,href,cls,description)=>{const a=el('a',text,'de-player-badge '+cls);a.href=href;a.title=description;a.setAttribute('aria-label',description);return a};
   if(root.DEFranchiseTags?.tagged(p.tag))line.append(badge('FT','#franchise-tags','de-ft-badge','Franchise tagged: '+p.name+' · View franchise tags'));
   if(p.tradeBlock)line.append(badge('TB','#trade-block','de-tb-badge','On trade block: '+p.name+' · View trade block'));
   const contract=el('small',money(p.salary)+' · '+(p.years??'—')+'Y · '+p.position,'de-roster-contract'),designation=el('span','','de-injury-text');
   const updateInjury=value=>{const q=root.DEPlayerSignals?.injury(value);if(!q)return;designation.textContent=q.text?' · '+q.text:'';designation.className='de-injury-text'+(q.alert?' de-injury-alert':'');designation.title=q.title};
   if(root.DEPlayerSignals)updateInjury(p.injury);else{const v=String(p.injury||'').toUpperCase();designation.textContent=!['','ACTIVE','HEALTHY'].includes(v)?' · '+v.replaceAll('_',' '):''}
   contract.append(designation);pc.append(line,contract);
   if(slot===21&&!eligible(p,21))pc.append(el('small','No longer IR eligible · move out','de-inline-warning'));tr.append(pc);
   const gc=el('td',null,'de-roster-game'),opp=el('strong','—'),time=el('small','Schedule unavailable'),rank=el('small','OPRK —');gc.append(opp,time,rank);gameNodes.push({id:p.id,position:p.position,name:p.name,line,nfl,opp,time,rank,updateInjury});tr.append(gc);
   for(const x of [money(p.salary),p.years??'—',p.injury||'—',p.tag||'—',stat(p.projection)])tr.append(el('td',x));
   const pts=el('td',null,'de-roster-points');pts.setAttribute('aria-label','Fantasy points '+stat(p.points)+'; projection '+stat(p.projection));pts.append(el('strong',stat(p.points)),el('small',stat(p.projection),'de-roster-projection'));tr.append(pts,el('td',p.relief>0?money(p.relief):'—'));
   const mc=el('td',null,'de-roster-action'),menu=el('div',null,'de-player-actions'),toggle=el('button','⋯','de-actions-toggle');toggle.type='button';toggle.setAttribute('aria-label','Actions for '+p.name);toggle.setAttribute('aria-expanded','false');const actionBody=el('div',null,'de-player-actions-body');actionBody.id='de-actions-'+p.id;toggle.setAttribute('aria-controls',actionBody.id);
   const close=()=>{menu.className='de-player-actions';toggle.setAttribute('aria-expanded','false');tr.className='';opened=null};
   toggle.onclick=()=>{const wasOpen=opened===close;if(opened)opened();if(!wasOpen){opened=close;menu.className='de-player-actions de-actions-open';tr.className='de-actions-row-open';toggle.setAttribute('aria-expanded','true')}};
   if(editable){menu.append(toggle,actionBody);mc.append(menu)}
   if(editable&&usable(data)){
    const s=el('select');s.setAttribute('aria-label','Move '+p.name);s.append(opt('','Move / swap'));
    for(const to of order){if(to===slot||!eligible(p,to))continue;
     if(move(data.players,data.slots,p.id,to))s.append(opt(to+':','Move to '+names[to]));
     for(const target of data.slots.filter(x=>x.slot===to)){
      const other=pmap.get(target.id);if(other&&move(data.players,data.slots,p.id,to,target.id))s.append(opt(to+':'+target.id,'Swap: '+other.name+' ('+names[to]+')'));
     }
    }
    s.disabled=busy||s.options.length===1;if(s.options.length===1)s.setAttribute('title','No legal moves available with the current roster');
    s.onchange=()=>{const value=s.value;s.value='';if(!value)return;const [to,swap]=value.split(':'),next=move(data.players,data.slots,p.id,Number(to),swap?Number(swap):null);if(!next)return;const label=swap?'Swap '+p.name+' and '+pmap.get(Number(swap)).name+'?':'Move '+p.name+' to '+names[to]+'?';mutate(data,'save',next,label)};
    actionBody.append(s);
   }else if(editable){const readOnly=el('span','Lineup read-only','muted de-action-unavailable');actionBody.append(readOnly)}
   tr.append(mc);
   if(editable){
    const b=button('',()=>mutate(data,'trade',p),busy);b.className+=' de-tb-action';b.append(el('span',p.tradeBlock?'Remove from trade block':'Add to trade block','de-action-long'),el('span',p.tradeBlock?'Remove from block':'Add to block','de-action-short'));b.setAttribute('aria-label',(p.tradeBlock?'Remove ':'Add ')+p.name+(p.tradeBlock?' from':' to')+' trade block');actionBody.append(b);
    const canDrop=!!root.DETransactionRequests&&p.years===1&&['NOT TAGGED','NOT_TAGGED','NO','NONE'].includes(String(p.tag||'').trim().toUpperCase());
    const drop=button('Drop',()=>{if(canDrop&&root.confirm('Are you sure you want to drop '+p.name+'? This opens a release request for review; no official roster change will occur yet.'))root.DETransactionRequests.openDrop(p.id)},busy||!canDrop);drop.className+=' de-drop-action';drop.setAttribute('aria-label','Request drop of '+p.name);if(!canDrop)drop.title='Drop unavailable: only eligible one-year, non-tagged players can be requested for release.';actionBody.append(drop);
   }
   body.append(tr);
  }
 }
 table.append(body);scroll.append(table);
 const details=el('details',null,'de-source-details');details.append(el('summary','Lineup source & IR details'),note,...(warning?[warning]:[]),...(irInfo?[irInfo]:[]));
 n.replaceChildren(bar,...(mismatch?[mismatch]:[]),...(compliance?[compliance]:[]),msg,scroll,details);
 if(root.DERosterGames)root.DERosterGames.get(data.season,data.week).then(context=>{
   for(const g of gameNodes){const x=context.get(g.id);if(!x)continue;g.nfl.textContent=x.nfl;g.opp.textContent=x.opponent||'—';g.time.textContent=[root.DERosterGames.kickoffText(x),x.status].filter(Boolean).join(' · ')||'—';const oprk=x.position===g.position?x.opponentRank:null;g.rank.textContent='OPRK '+root.DERosterGames.ordinal(oprk);g.rank.className='de-oprk '+root.DERosterGames.rankClass(oprk);g.rank.title=oprk==null?'Positional opponent rank unavailable':oprk<=11?'Difficult positional matchup':oprk>=22?'Favorable positional matchup':'Neutral positional matchup';if(root.DEPlayerSignals?.injury(x.injury).known)g.updateInjury(x.injury);const news=root.DEPlayerSignals?.button(x.news,g.name);if(news)g.line.append(news)}
 }).catch(()=>{});

};
function showBlock(n,data){
 if(!n)return;const title=el('h3','Standalone trade block'),note=el('p','Shared rehearsal preferences from current rosters. Official Google Sheet trade block flags are not changed.','muted'),r=el('div',null,'de-inline-actions');
 r.append(button('Refresh trade block',()=>mount(true),busy));
 if(!data.players.length){n.replaceChildren(title,note,r,el('p','No players currently listed.','empty'));return}
 const wrap=el('div',null,'scroll'),t=el('table'),head=el('thead'),hr=el('tr');
 for(const text of ['Player','Franchise','Pos','Salary','Years','Source']){let th=el('th',text);th.scope='col';hr.append(th)}head.append(hr);t.append(head);
 const body=el('tbody');for(const p of data.players){let tr=el('tr');for(const v of [p.name,p.franchise,p.position,money(p.salary),p.years??'—',p.tradeOverride?'Rehearsal preference':'Official sheet'])tr.append(el('td',v));body.append(tr)}t.append(body);wrap.append(t);n.replaceChildren(title,note,r,wrap);
}
function errorText(e){return e?.status===429||e?.code==='429'||root.DEAuthGuard?.remaining()>0?root.DEAuthGuard?.message()||'Rate limited. Wait before retrying.':String(e?.message||'Connection unavailable. Refresh before trying again.').slice(0,180)}
const okay=x=>{if(!x||!Array.isArray(x.players)||!Array.isArray(x.slots)||x.players.length!==x.slots.length||!Number.isInteger(x.team)||!Number.isInteger(x.revision))return false;const ids=new Set(x.players.map(p=>p.id)),seen=new Set(),use={};return ids.size===x.players.length&&x.slots.every(s=>{if(!ids.has(s.id)||seen.has(s.id)||!Object.hasOwn(counts,s.slot))return false;seen.add(s.id);use[s.slot]=(use[s.slot]||0)+1;return use[s.slot]<=counts[s.slot]})};
async function readTeam(fid,force=false){
 if(inflight.has(fid))return inflight.get(fid);
 const tick=epoch;const task=(async()=>{
  try{const result=await api.read(fid);if(tick!==epoch)return null;if(result.error)throw result.error;if(!okay(result.data))throw Error('Unexpected lineup response');cache.set(fid,{data:result.data,at:Date.now()});if(!busy)showTeam(teamNode(),result.data);return result.data}
  catch(e){if(tick===epoch){const n=teamNode();if(n&&Number(n.dataset.deInlineTeam)===fid){const err=el('p','Inline manager unavailable: '+errorText(e),'de-inline-warning');err.append(button('Retry',()=>mount(true)));n.prepend(err)}}return null}
  finally{if(tick===epoch)inflight.delete(fid)}
 })();inflight.set(fid,task);return task;
}
async function readBlock(){
 if(blockFlight)return blockFlight;const tick=epoch;
 blockFlight=(async()=>{try{const r=await api.blocks();if(tick!==epoch)return;if(r.error||!Array.isArray(r.data?.players))throw r.error||Error('Unexpected trade block response');blockCache={data:r.data,at:Date.now()};showBlock(blockNode(),r.data)}catch(e){if(tick===epoch&&blockNode())blockNode().prepend(el('p','Standalone trade block unavailable: '+errorText(e),'de-inline-warning'))}finally{if(tick===epoch)blockFlight=null}})();return blockFlight;
}
function mount(force=false){
 if(!api||!identity)return;const n=teamNode(),bn=blockNode();if(!n&&!bn)return;
 ensureSub();
 if(root.DEAuthGuard?.remaining()>0){if(n)n.prepend(el('p',root.DEAuthGuard.message(),'de-inline-warning'));return}
 if(n){const fid=Number(n.dataset.deInlineTeam),c=cache.get(fid);if(c)showTeam(n,c.data);if(!busy&&(force||!c||Date.now()-c.at>30000||(c.data.releaseId!==Number(n.dataset.deRelease)&&Date.now()-c.at>5000)))readTeam(fid,force)}
 if(bn){if(blockCache)showBlock(bn,blockCache.data);if(force||!blockCache||Date.now()-blockCache.at>30000)readBlock()}
}
async function mutate(data,action,arg,label){
 if(busy||!identity||identity.franchiseId!==data.team||!data.canEdit)return;
 if(root.DEAuthGuard?.remaining()>0){message(root.DEAuthGuard.message(),true);return}
 if(action==='save'&&!usable(data)){message('Refresh before editing the rehearsal lineup.',true);return}
 if(action==='save'&&!root.confirm(label+' Save rehearsal only? IR slots automatically optimize after the move (ESPN unchanged).'))return;
 if(action==='reset'&&!root.confirm('Reset the rehearsal lineup to the latest official ESPN snapshot?'))return;
 busy=true;const tick=++epoch;inflight.clear();blockFlight=null;notice='Saving…';bad=false;showTeam(teamNode(),data);
 try{
  const a={p_team:data.team,p_week:data.week,p_token:data.rosterToken};
  const result=action==='trade'?await api.trade({...a,p_player:arg.id,p_revision:arg.blockVersion,p_enabled:!arg.tradeBlock}):await api.save({...a,p_revision:data.revision,p_action:action,p_slots:action==='save'?arg:null});
  if(tick!==epoch)return;if(result.error)throw result.error;if(!okay(result.data))throw Error('Save response unavailable; refresh to verify');
  let next=result.data;
  if(action!=='trade'){const pmap=new Map(data.players.map(p=>[p.id,p]));next={...next,players:next.players.map(p=>({...pmap.get(p.id),...p}))}}
  cache.set(data.team,{data:next,at:Date.now()});blockCache=null;
  notice=action==='trade'?(arg.tradeBlock?'Removed from':'Added to')+' the standalone trade block.':'Rehearsal lineup saved. ESPN unchanged.'+(result.data.automaticMoves?.length?' Automatic IR: '+result.data.automaticMoves.map(x=>x.name+' → '+names[x.to]).join(', '):'');bad=false;
 }catch(e){if(tick===epoch){notice=errorText(e);bad=true;cache.delete(data.team)}}
 finally{if(tick===epoch){busy=false;const cur=cache.get(data.team);if(cur){showTeam(teamNode(),cur.data);if(action!=='trade')readTeam(data.team,true)}else{message(notice,bad);mount(true)}}}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)mount(false)});
setInterval(()=>{if(!document.hidden)mount(false)},60000);
root.DEInlineTeam={connect,mount};
})(typeof window==='undefined'?globalThis:window);
