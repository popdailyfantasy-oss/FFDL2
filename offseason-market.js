/* FFDL II V15.4 — isolated demonstration. No live data, storage or network writes. */
(()=>{'use strict';
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>'$'+Number(n).toFixed(1), pos=['QB','RB','WR','TE'], LIMIT={2:5,3:3,4:2}, CAP=350, MAX=22, MIN=18;
const bands={QB:[12,26,35,45],RB:[11,24,35,46],WR:[12,25,37,48],TE:[10,21,31,41]};
const names=['Foundry','Atlas','Harbor','Summit','Ironclad','Storm','Outpost','Canyon','Frontier','Crown','Timber','Ridge'];
const teamName=i=>names[i-1]||'—', cmp=(a,b)=>b.salary-a.salary||b.years-a.years, same=(a,b)=>!!a&&!!b&&cmp(a,b)===0;
const minYears=(p,s)=>s>=bands[p][3]?4:s>=bands[p][2]?3:s>=bands[p][1]?2:1;
const nextDollar=x=>Math.floor(x+1e-7)+1;
const ask=(p,pts)=>Math.max(bands[p][0],Math.round(pts)/10);
const validMoney=x=>Number.isFinite(x)&&x>=0&&Math.abs(x*10-Math.round(x*10))<1e-7;
const makePlayer=(id,name,p,points,owner=null)=>({id,name,pos:p,points,owner,bids:[],eligible:[],stage:'initial',result:null});
const firstNames=['Evan','Marcus','Ty','Jaylen','Darius','Noah','Cameron','Devin','Spencer','Isaiah','Malik','Cole'];
const lastNames=['Mercer','Hale','Caldwell','Bennett','Foster','Vance','Morrow','Holland','Wells','Maddox','Sutton','Rhodes'];
function seed(){
 const rfa=[makePlayer('r1','Jordan Vale','WR',487,2),makePlayer('r2','Kellan Brooks','QB',271.92,1),makePlayer('r3','Miles Archer','RB',366,4),makePlayer('r4','Dante Cross','WR',294,5),makePlayer('r5','Logan Pierce','TE',187,7),makePlayer('r6','Theo Grant','RB',94,1),makePlayer('r7','Ronan Chase','QB',249,8)];
 const ufa=[makePlayer('u1','Andre Rivers','WR',204),makePlayer('u2','Mason Fields','RB',178),makePlayer('u3','Nolan West','QB',214),makePlayer('u4','Eli Knox','TE',131),makePlayer('u5','Trey Dawson','WR',96),makePlayer('u6','Zane Bell','RB',112)];
 for(const [id,bids] of Object.entries({r1:[[1,49,4],[3,49,4]],r2:[[3,28,2],[4,29,2]],r3:[[2,37,3],[6,37,3]],r4:[[1,30,2],[3,31,3]],r5:[[2,19,1]],u1:[[1,13,1],[2,13,1]],u2:[[3,12,1]]})){
  const p=[...rfa,...ufa].find(x=>x.id===id);p.bids=bids.map(([team,salary,years])=>({team,salary,years}));
 }
 const prospects=Array.from({length:60},(_,i)=>({id:'p'+i,name:firstNames[i%12]+' '+lastNames[(i+Math.floor(i/12)*2)%12],pos:['WR','RB','QB','TE','WR','RB'][i%6],rank:i+1,value:Math.max(900,9950-i*147)}));
 const picks=Array.from({length:48},(_,i)=>({number:i+1,round:Math.floor(i/12)+1,slot:i%12+1,original:i%12+1,owner:i===8?4:i===16?1:i%12+1,salary:Math.round((7+24*Math.pow(1-i/47,1.55))*10)/10,player:null,years:null}));
 const teams=names.map((name,i)=>({id:i+1,name,salary:215+(i*7)%55,roster:13+i%4,counts:{2:2+i%2,3:1+i%2,4:i%2}}));
 return {rfa,ufa,prospects,picks,teams,priority:[12,11,10,9,8,7,6,5,4,3,2,1],phase:{rfa:'initial',ufa:'initial'},queues:{rfa:[],ufa:[]},log:[],draftPhase:'draft',ufaStandalone:false,admin:{rfa:{open:false,paused:false},ufa:{open:false,paused:false},deadlines:{},audit:[],ufaCertified:false}};
}
let S=seed(),root,mode='rfa',adminMode='rfa',team=1,selected={rfa:'r1',ufa:'u1'},filter='ALL',q='',round=1,prospect='p0',draftSelected=1,draftQ='',draftPos='ALL',message='',bad=false;
const getTeam=i=>S.teams.find(t=>t.id===i), player=id=>[...S.rfa,...S.ufa].find(p=>p.id===id), price=p=>p.owner?ask(p.pos,p.points):bands[p.pos][0];
const best=p=>[...p.bids].sort(cmp)[0], top=p=>p.bids.filter(b=>same(b,best(p)));
const queue=m=>S.queues[m].map(player).filter(Boolean), active=m=>queue(m).find(p=>!p.result);
function room(t,s,y,existing=false){if(!t||!Number.isFinite(s))return 'Invalid contract';if(t.salary+s>CAP+1e-7)return 'Salary cap exceeded';if(!existing&&t.roster>=MAX)return 'Roster maximum reached';if(y>=2&&t.counts[y]>=LIMIT[y])return y+'-year contract limit reached';return ''}
function termsError(p,s,y,base,rule='normal'){
 if(!validMoney(s)||!Number.isInteger(y)||y<1||y>4)return 'Enter a valid salary and contract length.';
 if(s<price(p))return 'Below opening salary.';
 if(rule!=='discount'&&y<minYears(p.pos,s))return 'Salary requires at least '+minYears(p.pos,s)+' years.';
 if(base&&s>base.salary&&(s!==Math.floor(s)||s<nextDollar(base.salary)))return 'A higher salary must be at least '+money(nextDollar(base.salary))+' in whole dollars.';
 if(!base&&s>price(p)&&(s!==Math.floor(s)||s<nextDollar(price(p))))return 'A higher opening bid must use whole dollars.';
 return '';
}
function matchError(p,s,y,method){
 const b=best(p);if(!b)return method==='exact'&&s===price(p)&&y>=minYears(p.pos,s)?termsError(p,s,y,null):'Sign at asking price (or longer), or release to UFA.';
 if(method==='discount'){
  if(minYears(p.pos,b.salary)<3||b.years<=1||s!==b.salary||y!==b.years-1)return 'Hometown Discount: same winning salary, exactly one year less, only in the 3- or 4-year band.';
  return termsError(p,s,y,b,'discount');
 }
 if(method==='cousins'){
  if(s<=b.salary||y>=b.years)return 'Kirk Cousins Rule: higher whole-dollar salary and fewer years, with the band still satisfied.';
  return termsError(p,s,y,b);
 }
 if(s!==b.salary||y<b.years)return 'Match at the winning salary and the same or longer term.';
 return termsError(p,s,y,b);
}
const marketAllowed=m=>m==='rfa'?!S.ufaStandalone:S.ufaStandalone||S.phase.rfa==='complete';
const biddingOpen=m=>marketAllowed(m)&&S.admin[m].open&&!S.admin[m].paused&&S.phase[m]!=='complete';
const audit=(text)=>S.admin.audit.unshift({at:new Date().toISOString(),text});
function bid(p,t,s,y,m){
 if(!biddingOpen(m))return 'Commissioner has not opened bidding, or the market is paused.';
 if(!p||p.result||p.owner===t)return 'RFA owners qualify for matching automatically; no outside bid required.';
 if(p.stage!=='initial'&&p.stage!=='live'&&p.stage!=='last')return 'This auction is not accepting bids.';
 if(p.stage!=='initial'&&(!p.eligible.includes(t)||active(m)!==p))return 'Only qualified participants in the active auction may bid.';
 const prior=p.bids.find(b=>b.team===t), leading=p.stage==='initial'?prior:best(p);
 const err=termsError(p,s,y,leading);if(err)return err;
 if(leading&&cmp({salary:s,years:y},leading)>=0)return 'New offer must improve salary first, years second.';
 const capacity=room(getTeam(t),s,y);if(capacity)return capacity;
 p.bids=p.bids.filter(b=>b.team!==t);p.bids.push({team:t,salary:s,years:y});p.stage=p.stage==='last'?'live':p.stage;
 S.log.unshift(teamName(t)+' offered '+money(s)+' / '+y+'y for '+p.name);audit(teamName(t)+' · '+p.name+' offer '+money(s)+' / '+y+'yr');return '';
}
function closeInitial(m){
 if(S.phase[m]!=='initial'||!biddingOpen(m))return;S.phase[m]='live';
 const list=S[m].filter(p=>!p.result);list.sort((a,b)=>{const x=best(a),y=best(b);return x&&y?cmp(x,y):x?-1:y?1:price(b)-price(a)});
 list.forEach(p=>{p.eligible=p.bids.map(b=>b.team);p.stage='live'});
 S.queues[m]=list.map(p=>p.id);if(list.length)selected[m]=list[0].id;else S.phase[m]='complete';audit(m.toUpperCase()+' qualifying period closed; '+list.length+' auctions queued.');
}
function finalize(p,t,s,y){
 const e=room(getTeam(t),s,y);if(e)return e;
 const tm=getTeam(t);tm.salary+=s;tm.roster++;if(y>1)tm.counts[y]++;
 p.stage='done';p.result={team:t,salary:s,years:y};S.log.unshift(teamName(t)+' signed '+p.name+' · '+money(s)+' / '+y+'y');return '';
}
function propose(p,outcome,prior=p.stage){
 if(p.pending||p.result)return 'Result already submitted.';
 p.pending={...outcome,prior};p.stage='review';
 audit(p.name+' · '+outcome.kind+' submitted for commissioner review.');return '';
}
function awardOutside(p,acceptTie=false){
 const offers=top(p);if(!offers.length)return propose(p,{kind:'unsigned'});
 if(offers.length>1&&!acceptTie){p.stage='last';audit(p.name+' · tie final call required.');return ''}
 const winner=offers.slice().sort((a,b)=>S.priority.indexOf(a.team)-S.priority.indexOf(b.team))[0];
 return propose(p,{kind:'sign',team:winner.team,salary:winner.salary,years:winner.years,method:offers.length>1?'Waiver priority':'Winning outside offer',rotate:offers.length>1});
}
function release(p){
 if(p.bids.length)return awardOutside(p);
 return propose(p,{kind:'release'});
}
function verifyProposal(p){
 const r=p?.pending;if(!r||p.stage!=='review'||p.result)return 'No pending result.';
 if(r.kind==='sign'){
  if(r.team===p.owner){const e=matchError(p,r.salary,r.years,r.matchMethod||'exact');if(e)return e}
  else {const tied=top(p),winning=tied.slice().sort((a,b)=>S.priority.indexOf(a.team)-S.priority.indexOf(b.team))[0];if(!winning||winning.team!==r.team||winning.salary!==r.salary||winning.years!==r.years||r.rotate!==(tied.length>1))return 'Winning offer changed; return for review.'}
  return room(getTeam(r.team),r.salary,r.years);
 }
 if(r.kind==='release')return p.owner&&!p.bids.length?'':'Release no longer valid.';
 if(r.kind==='unsigned')return !p.owner&&!p.bids.length?'':'Unsigned outcome no longer valid.';
 return 'Unknown result.';
}
function approve(m,p){
 if(!p||!marketAllowed(m)||S.admin[m].paused||active(m)!==p)return 'Auction is not active or is paused.';
 const err=verifyProposal(p);if(err)return err;const r=p.pending;
 if(r.kind==='sign'){const e=finalize(p,r.team,r.salary,r.years);if(e)return e;if(r.rotate)S.priority=S.priority.filter(x=>x!==r.team).concat(r.team)}
 else if(r.kind==='release'){p.result={released:true};p.stage='done';S.ufa.push(makePlayer('released-'+p.id,p.name,p.pos,p.points));S.log.unshift(p.name+' released to UFA at '+money(bands[p.pos][0]))}
 else {p.stage='done';p.result={unsigned:true}}
 delete p.pending;audit(p.name+' · approved '+r.kind+(r.team?' to '+teamName(r.team)+' at '+money(r.salary)+' / '+r.years+'yr':''));advanceIfDone(m);return '';
}
function reject(m,p,reason){
 if(!p||active(m)!==p||!p.pending||!reason.trim())return 'Enter a reason for returning the pending result.';
 p.stage=p.pending.prior;delete p.pending;audit(p.name+' · returned for review: '+reason.trim().slice(0,240));return '';
}
function closeOutside(m,p){
 if(!p||!biddingOpen(m)||active(m)!==p||p.stage!=='live')return 'No active open auction.';
 audit(p.name+' · outside bidding closed.');
 if(p.owner){p.stage='match';return ''}return awardOutside(p)
}
function advanceIfDone(m){if(!active(m)&&S.phase[m]==='live'){S.phase[m]='complete';S.admin[m].open=false;audit(m.toUpperCase()+' auction queue complete.');}const n=active(m);if(n)selected[m]=n.id}
const badge=(t,cls='')=>'<span class="om-badge '+cls+'">'+E(t)+'</span>';
const btn=(text,action,classes='',disabled=false)=>'<button type="button" data-action="'+action+'" class="'+classes+'" '+(disabled?'disabled':'')+'>'+E(text)+'</button>';
const heading=(t,desc)=>'<div class="om-title"><div><small>2027 OFFSEASON · DESIGN PREVIEW</small><h2>'+E(t)+'</h2><p>'+E(desc)+'</p></div>'+btn('Reset demo','reset','om-secondary')+'</div><div class="om-warning"><strong>DEMO ONLY</strong> · Fictional franchises, players, salaries and values. No bids, picks or contracts are sent to ESPN or Google Sheets. Closing or refreshing the page resets progress.</div>';
function summary(t){return '<div class="om-summary">'+[['Available cap',money(CAP-t.salary),'No IR relief'],['Roster',t.roster+' / '+MAX,'Minimum '+MIN+' at end of UFA'],['4-year deals',t.counts[4]+' / 2',''],['3-year deals',t.counts[3]+' / 3',''],['2-year deals',t.counts[2]+' / 5','']].map(([l,v,h])=>'<div><small>'+l+'</small><strong>'+v+'</strong><span>'+h+'</span></div>').join('')+'</div>'}
function teamPicker(){return '<label>Acting demo franchise <select id="om-team">'+S.teams.map(t=>'<option value="'+t.id+'" '+(t.id===team?'selected':'')+'>'+E(t.name)+'</option>').join('')+'</select></label>'}
const table=(h,body)=>'<div class="om-scroll"><table><thead><tr>'+h.map(c=>'<th>'+E(c)+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
function bandTable(){return '<details class="om-rules"><summary>Sample veteran minimums &amp; MYC bands</summary>'+table(['Position','Vet min','2yr+','3yr+','4yr+'],pos.map(p=>'<tr><td>'+p+'</td>'+bands[p].map(x=>'<td>'+money(x)+'</td>').join('')+'</tr>').join(''))+'<p class="muted">Band values are fictional. The minimum term is based on offered salary; longer terms are allowed. Actual 2027 thresholds will be supplied after final 2026 scoring.</p></details>'}
function stageText(p){return p.result?p.result.released?'Released to UFA':p.result.unsigned?'Unsigned':'Signed · '+teamName(p.result.team):p.stage==='review'?'Commissioner review':p.stage==='match'?'RFA decision':p.stage==='last'?'Final call · tie':p.stage==='live'?'Qualified auction':'Initial bidding'}
function marketList(m){
 let items=S[m].filter(p=>(filter==='ALL'||p.pos===filter)&&(!q||p.name.toLowerCase().includes(q.toLowerCase())));
 const idx=new Map(S.queues[m].map((id,i)=>[id,i]));
 items.sort((a,b)=>S.phase[m]==='initial'?price(b)-price(a):(idx.get(a.id)??999)-(idx.get(b.id)??999));
 return '<div class="om-filters"><label>Search <input id="om-search" type="search" value="'+E(q)+'" placeholder="Player name"></label><label>Position <select id="om-pos">'+['ALL',...pos].map(x=>'<option '+(filter===x?'selected':'')+'>'+x+'</option>').join('')+'</select></label></div>'+
 table(['Player','Opening','Top offer','Status'],items.map(p=>{const b=best(p);return '<tr class="'+(selected[m]===p.id?'om-selected':'')+'"><td><button class="om-player-link" data-select="'+p.id+'">'+E(p.name)+'</button><small>'+p.pos+' · '+(p.owner?'Rights: '+teamName(p.owner):'Unrestricted')+'</small></td><td>'+money(price(p))+'<small>'+minYears(p.pos,price(p))+'yr min</small></td><td>'+(b?money(b.salary)+' / '+b.years+'y':'—')+'<small>'+p.bids.length+' outside offer'+(p.bids.length===1?'':'s')+'</small></td><td>'+E(stageText(p))+'</td></tr>'}).join('')||'<tr><td colspan="4">No matching demo players.</td></tr>');
}
function offerForm(p,isMatch=false){
 const b=best(p),start=isMatch?(b?.salary??price(p)):p.stage==='initial'?(p.bids.find(o=>o.team===team)?nextDollar(p.bids.find(o=>o.team===team).salary):price(p)):b?nextDollar(b.salary):price(p);
 const y=isMatch?(b?.years??minYears(p.pos,start)):minYears(p.pos,start);
 return '<div class="om-form">'+(isMatch?'<label class="om-full">Matching method <select id="om-method"><option value="exact">Match / longer term</option><option value="discount" '+(!b||minYears(p.pos,b.salary)<3?'disabled':'')+'>Hometown Discount</option><option value="cousins" '+(!b?'disabled':'')+'>Kirk Cousins Rule</option></select></label>':'')+
 '<label>Annual salary <input id="om-salary" type="number" step="0.1" min="0" value="'+start.toFixed(1)+'"></label><label>Contract years <select id="om-years">'+[1,2,3,4].map(x=>'<option '+(x===y?'selected':'')+'>'+x+'</option>').join('')+'</select></label><div id="om-check" class="om-note om-full" aria-live="polite"></div>'+btn(isMatch?'Submit matching decision':'Place demo bid',isMatch?'match':'bid','om-primary')+'</div>';
}
function playerDetail(p,m){
 if(!p)return '<p class="empty">Select a player to review bidding.</p>';
 const b=best(p),isActive=active(m)===p,rights=team===p.owner;
 let html='<div class="om-playerhead"><span class="om-pos">'+p.pos+'</span><div><h3>'+E(p.name)+'</h3><p>'+E(p.owner?'RFA rights · '+teamName(p.owner):'Unrestricted free agent')+'</p></div>'+badge(stageText(p))+'</div>'+
 '<div class="om-metrics"><div><small>Prior season FPTS</small><strong>'+p.points.toFixed(2)+'</strong></div><div><small>'+ (p.owner?'Asking price':'Veteran minimum')+'</small><strong>'+money(price(p))+'</strong></div><div><small>Minimum term</small><strong>'+minYears(p.pos,price(p))+' yr</strong></div></div>'+
 '<h4>Visible offers</h4>'+table(['Franchise','Salary','Years'],p.bids.slice().sort(cmp).map(o=>'<tr><td>'+E(teamName(o.team))+(same(o,b)?' '+badge('TOP','om-gold'):'')+'</td><td>'+money(o.salary)+'</td><td>'+o.years+'</td></tr>').join('')||'<tr><td colspan="3">No outside bids yet.</td></tr>');
 if(p.result)return html+'<p class="om-note om-good">'+E(p.result.released?'Released to UFA at the positional veteran minimum.':p.result.unsigned?'Unsigned in this demo.':teamName(p.result.team)+' signed '+money(p.result.salary)+' / '+p.result.years+' years.')+'</p>';
 if(p.stage==='review')return html+'<p class="om-note om-attention">Result submitted. Awaiting commissioner approval; no cap or roster change yet.</p><a href="#offseason-commissioner">Open commissioner rehearsal →</a>';
 if(!biddingOpen(m))return html+'<p class="om-note">Market is not open or is paused. <a href="#offseason-commissioner">Commissioner controls →</a></p>';
 if(p.stage==='initial'){return html+(rights?'<p class="om-note">You hold matching rights automatically; no qualifying bid is required.</p>':offerForm(p))}
 if(!isActive)return html+'<p class="om-note">Waiting in auction queue. The active auction is '+E(active(m)?.name||'—')+'.</p>';
 if(p.stage==='match'){
  return html+'<div class="om-note">RFA owner decision · '+E(teamName(p.owner))+'</div>'+(rights?offerForm(p,true)+btn(b?'Decline match':'Release to UFA','decline','om-secondary'):'<p class="muted">Switch to the rights holder to try matching.</p>'+btn('Act as rights holder','rights','om-secondary'))+'<p class="muted">Match at the same salary with the same or longer term, use eligible Hometown Discount, or the Kirk Cousins Rule. The two special methods cannot be combined.</p>';
 }
 if(p.stage==='last'){
  const tied=top(p),winner=tied.slice().sort((a,b)=>S.priority.indexOf(a.team)-S.priority.indexOf(b.team))[0];
  html+='<div class="om-note om-attention"><strong>Last chance to increase an offer.</strong> If no new offer is made, '+E(teamName(winner?.team))+' wins by waiver priority and moves to the bottom.</div>';
 }
 if(!rights&&p.eligible.includes(team))html+=offerForm(p);
 else html+='<p class="muted">'+(rights?'Matching rights are reserved until outside bidding closes.':'This simulated franchise did not qualify during initial bidding.')+'</p>';
 html+='<p class="muted"><a href="#offseason-commissioner">Commissioner controls →</a> · Auction closure and final-call confirmation are handled there.</p>';
 return html;
}
function market(){
 const m=mode,p=player(selected[m])||S[m][0],current=active(m);
 const warning=m==='ufa'&&S.phase.rfa!=='complete'&&!S.ufaStandalone;
 const title=m==='rfa'?'Restricted Free Agency':'Unrestricted Free Agency';
 if(m==='rfa'&&S.ufaStandalone)return heading(title,'RFA and UFA rehearsal scenarios are separate.')+'<p class="om-note">UFA-only rehearsal is active. Reset the demo to return to the RFA workflow.</p>';
 return heading(title,m==='rfa'?'Qualify for players, conduct live auctions, then let the original franchise exercise matching rights.':'Open-market bidding from the positional veteran minimum. Highest valid offer wins; no matching rights.')+
 '<div class="om-toolbar">'+teamPicker()+'<span>'+badge(S.phase[m]==='initial'?'Initial bidding':S.phase[m]==='live'?'Player-by-player auctions':'Demo market complete','om-gold')+'</span></div>'+summary(getTeam(team))+
 '<div class="om-steps">'+(m==='rfa'?['Initial offers','Live auctions','RFA decisions']:['Initial offers','Live auctions','Final signings']).map((x,i)=>'<span class="'+(S.phase[m]==='initial'&&i===0||S.phase[m]==='live'&&i===1||S.phase[m]==='complete'&&i===2?'om-current':'')+'">'+(i+1)+'. '+x+'</span>').join('')+'</div>'+
 (S.ufaStandalone&&m==='ufa'?'<p class="om-note">Independent UFA-only rehearsal; RFA is not simulated in this scenario.</p>':'')+(warning?'<p class="om-note om-attention">Complete the RFA demonstration before opening UFA auctions, or load a separate UFA-only rehearsal. '+btn('Start UFA-only rehearsal','ufa-only','om-secondary')+'</p>':'')+
 '<div class="om-toolbar"><div><strong>'+S[m].filter(x=>!x.result).length+' players available</strong><p class="muted">'+(S.phase[m]==='initial'?'Public qualifying offers are visible to all demo franchises. '+(biddingOpen(m)?'Bidding open.':'Bidding not open or paused.')+'':current?'On the clock: '+E(current.name):'All demo auctions resolved.')+'</p></div>'+
 ('<a class="om-admin-link" href="#offseason-commissioner">Commissioner controls →</a>'+ (current?btn('Go to active auction','active','om-secondary'):'') )+'</div>'+
 '<div class="om-market-grid"><section class="om-panel"><h3>Player marketplace</h3>'+marketList(m)+'</section><section class="om-panel">'+playerDetail(p,m)+'</section></div>'+
 '<div class="om-bottom"><section class="om-panel"><h3>Waiver priority</h3><p class="muted">Carries from RFA to UFA. Priority changes only after a confirmed tie award.</p><ol class="om-priority">'+S.priority.map((id,i)=>'<li><span>'+String(i+1).padStart(2,'0')+'</span>'+E(teamName(id))+'</li>').join('')+'</ol></section><section class="om-panel"><h3>Demo activity</h3><ul class="om-log">'+(S.log.length?S.log.slice(0,8).map(x=>'<li>'+E(x)+'</li>').join(''):'<li>No actions yet. Try submitting a bid.</li>')+'</ul>'+bandTable()+'</section></div>'+
 (S.phase.ufa==='complete'&&m==='ufa'?'<p class="om-note">End-of-UFA roster check: '+E(S.teams.filter(t=>t.roster<MIN).map(t=>t.name+' ('+t.roster+')').join(', ')||'All franchises meet the minimum')+'.</p>':'');
}
function draft(){
 const on=S.picks.find(p=>!p.player),p=S.picks[draftSelected-1]||on||S.picks[0], t=getTeam(p.owner),avail=S.prospects.filter(x=>!S.picks.some(y=>y.player===x.id)),pr=avail.find(x=>x.id===prospect)||avail[0],picked=S.picks.filter(p=>p.player),unassigned=picked.filter(p=>!p.years);
 const prospectTable=table(['Rank','Prospect','Pos','Demo value'],avail.filter(x=>(draftPos==='ALL'||x.pos===draftPos)&&(!draftQ||x.name.toLowerCase().includes(draftQ.toLowerCase()))).map(x=>'<tr class="'+(pr?.id===x.id?'om-selected':'')+'"><td>'+x.rank+'</td><td><button class="om-player-link" data-prospect="'+x.id+'">'+E(x.name)+'</button></td><td>'+x.pos+'</td><td>'+x.value.toLocaleString()+'</td></tr>').join('')||'<tr><td colspan="4">No matching prospects.</td></tr>');
 return heading('Rookie Draft Center','Four rounds, 12 selections per round. Run the draft now in rehearsal mode and assign rookie contracts afterward.')+
 '<div class="om-toolbar"><span>'+badge(S.draftPhase==='draft'?'Draft rehearsal':'Contract assignment rehearsal','om-gold')+'</span><div>'+btn('Go to on-the-clock pick','on-clock','om-secondary',!on)+btn('Simulate remaining picks','auto-draft','om-secondary',!on)+btn('Open contract assignment','contract-phase','om-primary',!!on||S.draftPhase==='contracts')+'</div></div>'+
 '<div class="om-summary om-draft-stats"><div><small>On the clock</small><strong>'+ (on?on.round+'.'+String(on.slot).padStart(2,'0'):'Complete')+'</strong><span>'+E(on?teamName(on.owner):'48 selections made')+'</span></div><div><small>Selections made</small><strong>'+picked.length+' / 48</strong><span>4 rounds · 12 teams</span></div><div><small>Contracts pending</small><strong>'+unassigned.length+'</strong><span>Assigned after draft</span></div></div>'+
 '<section class="om-panel om-draft-board"><div class="om-toolbar"><h3>Draft board</h3><div role="group" aria-label="Draft round">'+[1,2,3,4].map(r=>'<button data-round="'+r+'" class="'+(r===round?'active':'')+'">Round '+r+'</button>').join('')+'</div></div><div class="om-pick-grid">'+S.picks.filter(x=>x.round===round).map(x=>{const pl=S.prospects.find(z=>z.id===x.player);return '<button class="om-pick '+(x.number===draftSelected?'om-selected':'')+' '+(x===on?'om-onclock':'')+'" data-pick="'+x.number+'"><span><strong>'+x.round+'.'+String(x.slot).padStart(2,'0')+'</strong><small>'+money(x.salary)+'</small></span><b>'+E(teamName(x.owner))+'</b><small>'+E(x.original!==x.owner?'Via '+teamName(x.original):'Original pick')+'</small><div>'+E(pl?pl.name:x===on?'On the clock':'Awaiting selection')+'</div><small>'+E(pl?(x.years?x.years+'yr · '+pl.pos:'Contract pending · '+pl.pos):'')+'</small></button>'}).join('')+'</div></section>'+
 '<div class="om-market-grid"><section class="om-panel"><h3>Prospect rankings</h3><p class="muted">Fictional prospect values for design testing; future live rankings can be integrated separately.</p><div class="om-filters"><label>Search <input type="search" id="om-dq" value="'+E(draftQ)+'" placeholder="Prospect"></label><label>Position <select id="om-dpos">'+['ALL',...pos].map(x=>'<option '+(draftPos===x?'selected':'')+'>'+x+'</option>').join('')+'</select></label></div><div class="om-prospectlist">'+prospectTable+'</div></section>'+
 '<section class="om-panel"><h3>Pick '+p.round+'.'+String(p.slot).padStart(2,'0')+' · '+E(teamName(p.owner))+'</h3><div class="om-metrics"><div><small>Fixed salary</small><strong>'+money(p.salary)+'</strong></div><div><small>Available cap</small><strong>'+money(CAP-t.salary)+'</strong></div><div><small>Roster slots</small><strong>'+t.roster+'/'+MAX+'</strong></div></div>'+summary(t)+
 (p.player?'<p class="om-note">'+E(S.prospects.find(x=>x.id===p.player).name)+' · '+(p.years?p.years+' year contract':'Contract pending')+'</p>'+(S.draftPhase==='contracts'&&!p.years?'<label>Assign contract <select id="om-dyears">'+[1,2,3,4].map(y=>'<option>'+y+'</option>').join('')+'</select></label>'+btn('Assign demo contract','assign','om-primary'):''):
 p===on&&pr&&S.draftPhase==='draft'?'<div class="om-selection"><small>Selected prospect</small><strong>'+E(pr.name)+'</strong><span>'+pr.pos+' · Rank '+pr.rank+' · '+pr.value.toLocaleString()+' demo value</span></div>'+btn('Confirm demo selection','draft','om-primary')+'<p class="muted">Salary is reserved now. Contract length is not required until the separate contract assignment period.</p>':'<p class="empty">This pick is not on the clock.</p>')+
 '<p class="muted">Sample salaries are fixed by overall pick and deliberately descending. The real top-48 five-class average calculation will replace this schedule after the season.</p></section></div>'+
 '<section class="om-panel"><h3>Selections &amp; contract status</h3>'+table(['Pick','Franchise','Rookie','Salary','Length'],picked.map(x=>'<tr><td><button class="om-player-link" data-pick="'+x.number+'">'+x.round+'.'+String(x.slot).padStart(2,'0')+'</button></td><td>'+E(teamName(x.owner))+'</td><td>'+E(S.prospects.find(z=>z.id===x.player).name)+'</td><td>'+money(x.salary)+'</td><td>'+E(x.years?x.years+'yr':'Pending')+'</td></tr>').join('')||'<tr><td colspan="5">No selections made.</td></tr>')+'</section>';
}
const deadlineFields=[['grace','Contract compliance grace period'],['draft','Rookie draft begins'],['rookie','Rookie contract deadline'],['rfa','RFA initial offers close'],['rfaEnd','RFA target completion'],['ufa','UFA initial offers close'],['ufaEnd','UFA roster compliance deadline']];
const marketState=m=>!marketAllowed(m)?'Locked':S.phase[m]==='complete'?'Queue complete':S.admin[m].paused?'Paused':!S.admin[m].open?'Not opened':S.phase[m]==='initial'?'Initial offers open':'Live auctions';
const blockers=()=>S.teams.flatMap(t=>{
 const issues=[];if(t.roster<MIN)issues.push((MIN-t.roster)+' short of roster minimum');if(t.roster>MAX)issues.push('Above roster maximum');if(t.salary>CAP+1e-7)issues.push('Over salary cap');for(const y of [2,3,4])if(t.counts[y]>LIMIT[y])issues.push(y+'yr limit exceeded');return issues.length?[{team:t.name,issues}]:[];
});
function adminAction(a){
 const m=adminMode,p=active(m),ad=S.admin[m];
 let error='',message='';
 if(a==='admin-save-dates'){
  const next={};for(const [k] of deadlineFields){const value=root.querySelector('#om-deadline-'+k)?.value||'';if(value&&!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return {error:'Enter a valid date and time.'};next[k]=value}
  // Deadlines are planning references, not time-triggered gates during rehearsal.
  if(next.draft&&next.rookie&&next.rookie<next.draft)return {error:'Rookie contract deadline must follow the draft.'};
  if(next.grace&&next.draft&&next.grace>next.draft)return {error:'Contract compliance grace period should end before the rookie draft.'};
  if(next.rfa&&next.rfaEnd&&next.rfaEnd<next.rfa)return {error:'RFA completion must follow the initial bidding deadline.'};
  if(next.ufa&&next.ufaEnd&&next.ufaEnd<next.ufa)return {error:'UFA compliance deadline must follow its initial bidding deadline.'};
  if(next.rfaEnd&&next.ufa&&next.ufa<next.rfaEnd)return {error:'UFA bidding deadline must follow RFA completion.'};
  S.admin.deadlines=next;audit('Commissioner saved rehearsal deadlines (Eastern time).');return {message:'Demo deadlines saved.'};
 }
 if(a==='admin-certify'){
  if(S.phase.ufa!=='complete')return {error:'Finish the UFA auction queue first.'};
  if(blockers().length)return {error:'Cannot certify: '+blockers().length+' franchises are not offseason compliant.'};
  if(S.picks.some(p=>p.player&&!p.years))return {error:'Complete pending rookie contract assignments before certification.'};
  S.admin.ufaCertified=true;audit('Commissioner certified end-of-UFA demo compliance.');return {message:'Demo end-of-UFA compliance certified.'};
 }
 if(!marketAllowed(m))return {error:'This market is locked. Complete RFA first or start the separate UFA-only rehearsal.'};
 if(a==='admin-open'){
  if(S.phase[m]!=='initial'||ad.open)return {error:'Initial bidding is already opened or closed.'};
  ad.open=true;ad.paused=false;audit('Commissioner opened '+m.toUpperCase()+' initial bidding.');message='Initial bidding is open.';
 }else if(a==='admin-pause'){
  if(!ad.open||ad.paused||S.phase[m]==='complete')return {error:'Market is not open.'};
  ad.paused=true;audit('Commissioner paused '+m.toUpperCase()+'.');message='Market paused. No bids or matching decisions can be submitted.';
 }else if(a==='admin-resume'){
  if(!ad.paused)return {error:'Market is not paused.'};
  ad.paused=false;audit('Commissioner resumed '+m.toUpperCase()+'.');message='Market resumed.';
 }else if(a==='admin-close-initial'){
  if(S.phase[m]!=='initial'||!biddingOpen(m))return {error:'Open initial bidding before closing it.'};
  if(!window.confirm('Close qualifying bids and lock the auction order by highest initial salary, then years?'))return {};
  closeInitial(m);message='Initial bidding closed. Auction queue is ready.';
 }else if(a==='admin-close-player'){
  if(!window.confirm('Close outside bidding for the active player?'))return {};error=closeOutside(m,p);message='Outside bidding closed. Review the next step.';
 }else if(a==='admin-final-call'){
  if(!biddingOpen(m)||p?.stage!=='last')return {error:'No active tie requiring a final call.'};
  if(!root.querySelector('#om-last-confirm')?.checked)return {error:'Confirm the tied owners received a final opportunity to increase their offers.'};
  error=awardOutside(p,true);message='Priority-based outcome submitted for review; order unchanged until approval.';
 }else if(a==='admin-approve'){
  if(!p?.pending)return {error:'No pending result.'};
  if(!window.confirm('Approve this fictional result and update demo cap, roster and waiver priority as applicable?'))return {};
  error=approve(m,p);message='Result approved. Demo ledger updated.';
 }else if(a==='admin-return'){
  error=reject(m,p,root.querySelector('#om-return-reason')?.value||'');message='Result returned without changing the roster or waiver order.';
 }
 return {error,message};
}
function adminUI(){
 const m=adminMode,p=active(m),ad=S.admin[m],locked=!marketAllowed(m),result=p?.pending,reviews=[...S.rfa,...S.ufa].filter(x=>x.pending).length;
 const marketCard=k=>'<button class="om-control-card '+(m===k?'om-selected':'')+'" data-admin-market="'+k+'" aria-pressed="'+(m===k)+'"><span>'+k.toUpperCase()+' Marketplace</span><strong>'+E(marketState(k))+'</strong><small>'+S[k].filter(x=>x.result).length+' / '+S[k].length+' resolved</small></button>';
 let controls='';
 if(locked)controls='<p class="om-note">Market locked. '+(m==='ufa'?'Complete RFA first, or use the UFA-only rehearsal on the owner page.':'UFA-only rehearsal is active; reset to return to RFA.')+'</p>';
 else if(S.phase[m]==='complete')controls='<p class="om-note om-good">All auctions reviewed and resolved. '+(m==='rfa'?'UFA is now eligible to open.':'Review end-of-UFA compliance below.')+'</p>';
 else if(!ad.open)controls=btn('Open initial bidding','admin-open','om-primary');
 else if(ad.paused)controls=btn('Resume market','admin-resume','om-primary');
 else controls=btn('Pause market','admin-pause','om-secondary')+(S.phase[m]==='initial'?btn('Close initial bidding & set queue','admin-close-initial','om-primary'):'');
 const pendingText=result?(result.kind==='sign'?teamName(result.team)+' · '+money(result.salary)+' / '+result.years+'yr · '+result.method:result.kind==='release'?'Release to UFA at '+money(bands[p.pos][0])+'; matching rights revoked':'Remain unsigned'):'';
 let detail='';
 if(p){
 const b=best(p),tied=top(p),win=tied.slice().sort((a,b)=>S.priority.indexOf(a.team)-S.priority.indexOf(b.team))[0];
 detail='<div class="om-playerhead"><span class="om-pos">'+p.pos+'</span><div><h3>'+E(p.name)+'</h3><p>'+E(p.owner?'Rights: '+teamName(p.owner):'Unrestricted')+'</p></div>'+badge(stageText(p),'om-gold')+'</div>'+
 '<div class="om-metrics"><div><small>Leading offer</small><strong>'+E(b?money(b.salary):'—')+'</strong></div><div><small>Term</small><strong>'+E(b?b.years+' yr':'—')+'</strong></div><div><small>Qualified owners</small><strong>'+p.eligible.length+'</strong></div></div>'+
 '<div class="om-offers">'+table(['Qualified franchise','Salary','Years'],p.bids.slice().sort(cmp).map(x=>'<tr><td>'+E(teamName(x.team))+'</td><td>'+money(x.salary)+'</td><td>'+x.years+'</td></tr>').join('')||'<tr><td colspan="3">No qualifying outside bids.</td></tr>')+'</div>';
 if(p.stage==='live')detail+=btn('Close outside bidding','admin-close-player','om-primary',!biddingOpen(m));
 if(p.stage==='match')detail+='<div class="om-note">Awaiting the RFA rights holder’s decision. <a href="#rfa">Open owner marketplace →</a></div>';
 if(p.stage==='last')detail+='<div class="om-note om-attention"><strong>Final call required.</strong> '+E(tied.map(x=>teamName(x.team)).join(', '))+' tied. If unchanged, '+E(teamName(win?.team))+' is next by waiver priority.</div><label class="om-confirm"><input type="checkbox" id="om-last-confirm"> I notified the tied owners and gave them a final opportunity to raise their offers.</label>'+btn('Submit priority outcome','admin-final-call','om-primary',!biddingOpen(m));
 if(result){const e=verifyProposal(p);detail+='<div class="om-note"><strong>Pending result</strong><p>'+E(pendingText)+'</p><p class="'+(e?'om-attention':'om-good')+'">'+E(e||'Passes demo rule and capacity recheck.')+'</p></div><div class="om-action-row">'+btn('Approve result','admin-approve','om-primary',!!e||ad.paused)+'</div><label class="om-return">Return reason <input id="om-return-reason" placeholder="Explain why the result needs review" maxlength="240"></label>'+btn('Return for review','admin-return','om-secondary');}
 }else detail='<p class="empty">'+(S.phase[m]==='initial'?'Close initial bidding to build the player-by-player queue.':'No unresolved auctions in this market.')+'</p>';
 const qRows=(S.phase[m]==='initial'?[...S[m]].sort((a,b)=>{const x=best(a),y=best(b);return x&&y?cmp(x,y):x?-1:y?1:price(b)-price(a)}):queue(m)).map((x,i)=>{
 const b=best(x);return '<tr class="'+(x===p?'om-selected':'')+'"><td>'+String(i+1).padStart(2,'0')+'</td><td><strong>'+E(x.name)+'</strong><small>'+x.pos+'</small></td><td>'+E(b?money(b.salary)+' / '+b.years+'yr':'No bid')+'</td><td>'+E(x===p?'ACTIVE · '+stageText(x):stageText(x))+'</td></tr>';
 }).join('');
 const assigned=S.picks.filter(x=>x.player).length,pendingContracts=S.picks.filter(x=>x.player&&!x.years).length,issues=blockers();
 return heading('Offseason Commissioner Center','Control the sample offseason from one place: open markets, review auctions, approve results, and establish deadlines.')+
 '<p class="om-note om-attention"><strong>Rehearsal role only.</strong> Anyone viewing this preview can test commissioner controls. Production authentication and shared state are not enabled.</p>'+
 '<div class="om-summary om-admin-stats"><div><small>RFA resolved</small><strong>'+S.rfa.filter(x=>x.result).length+' / '+S.rfa.length+'</strong><span>'+E(marketState('rfa'))+'</span></div><div><small>UFA resolved</small><strong>'+S.ufa.filter(x=>x.result).length+' / '+S.ufa.length+'</strong><span>'+E(marketState('ufa'))+'</span></div><div><small>Pending approvals</small><strong>'+reviews+'</strong><span>Cap changes only on approval</span></div><div><small>Rookie selections</small><strong>'+assigned+' / 48</strong><span>'+pendingContracts+' contracts pending</span></div></div>'+
 '<section class="om-panel"><div class="om-toolbar"><h3>Free agency controls</h3><a href="#'+m+'">View owner marketplace →</a></div><div class="om-control-grid">'+marketCard('rfa')+marketCard('ufa')+'</div><div class="om-toolbar"><strong>'+m.toUpperCase()+' · '+E(marketState(m))+'</strong><div class="om-action-row">'+controls+'</div></div><div class="om-market-grid"><section class="om-inner"><h4>'+(S.phase[m]==='initial'?'Projected auction order':'Locked auction queue')+'</h4><p class="muted">Highest initial salary first; contract length breaks equal salary. No manual reordering.</p>'+table(['Order','Player','Top offer','Status'],qRows||'<tr><td colspan="4">No players.</td></tr>')+'</section><section class="om-inner"><h4>Active auction &amp; result</h4>'+detail+'</section></div></section>'+
 '<div class="om-bottom"><section class="om-panel"><h3>Offseason calendar</h3><p class="muted">Enter planned deadlines in Eastern time. In this preview they are advisory; the commissioner opens and closes activities manually.</p><div class="om-calendar">'+deadlineFields.map(([k,l])=>'<label>'+E(l)+'<input id="om-deadline-'+k+'" type="datetime-local" value="'+E(S.admin.deadlines[k]||'')+'"></label>').join('')+'</div>'+btn('Save demo deadlines','admin-save-dates','om-primary')+'<p class="muted">No alerts or automatic closings are scheduled.</p></section>'+
 '<section class="om-panel"><h3>Rookie draft &amp; contract assignments</h3><p class="muted">Separate drafting and contract assignment deadlines. Draft controls are still in the V15.3 rehearsal; commissioner-only draft permissions will be implemented later.</p><div class="om-metrics"><div><small>Picks made</small><strong>'+assigned+'/48</strong></div><div><small>Pending terms</small><strong>'+pendingContracts+'</strong></div><div><small>Phase</small><strong>'+E(S.draftPhase==='draft'?'Draft':'Terms')+'</strong></div></div><a class="om-admin-link" href="#rookie-draft">Open rookie draft rehearsal →</a><h3>Waiver priority</h3><ol class="om-priority">'+S.priority.map((id,i)=>'<li><span>'+String(i+1).padStart(2,'0')+'</span>'+E(teamName(id))+'</li>').join('')+'</ol></section></div>'+
 '<section class="om-panel"><div class="om-toolbar"><h3>End-of-UFA compliance</h3>'+badge(S.admin.ufaCertified?'Certified':issues.length?issues.length+' franchises need review':'Ready for review',S.admin.ufaCertified?'om-gold':'')+'</div><p class="muted">No offseason IR relief. Final UFA roster minimum 18, maximum 22, $350 cap; 2 four-year, 3 three-year and 5 two-year contracts.</p>'+table(['Franchise','Roster','Cap room','4yr','3yr','2yr','Status'],S.teams.map(t=>'<tr><td>'+E(t.name)+'</td><td>'+t.roster+'/22</td><td>'+money(CAP-t.salary)+'</td><td>'+t.counts[4]+'/2</td><td>'+t.counts[3]+'/3</td><td>'+t.counts[2]+'/5</td><td>'+E(issues.find(x=>x.team===t.name)?.issues.join('; ')||'Compliant')+'</td></tr>').join(''))+'<div class="om-action-row">'+btn('Certify end-of-UFA compliance','admin-certify','om-primary',S.admin.ufaCertified||S.phase.ufa!=='complete'||issues.length>0||pendingContracts>0)+'</div></section>'+
 '<section class="om-panel"><h3>Commissioner activity log</h3><p class="muted">Rehearsal audit trail · latest first · resets with the demo.</p>'+table(['Time (ET)','Event'],S.admin.audit.map(x=>'<tr><td>'+E(new Date(x.at).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))+'</td><td>'+E(x.text)+'</td></tr>').join('')||'<tr><td colspan="2">No actions yet. Open an initial bidding period to begin.</td></tr>')+'</section>';
}

function notice(s,isBad=false){message=s;bad=isBad}
function draw(){
 if(!root?.isConnected)return;
 root.innerHTML=(mode==='admin'?adminUI():mode==='draft'?draft():market())+'<div id="om-toast" class="om-toast '+(bad?'om-error':'om-good')+'" role="status" '+(!message?'hidden':'')+'>'+E(message)+'</div>';
}
function formValues(){return [Number(root.querySelector('#om-salary')?.value),Number(root.querySelector('#om-years')?.value)]}
function check(){
 const el=root.querySelector('#om-check');if(!el)return;
 const p=player(selected[mode]),[s,y]=formValues(),method=root.querySelector('#om-method')?.value;
 const prior=p.bids.find(b=>b.team===team),base=p.stage==='initial'?prior:best(p);
 let error=method?matchError(p,s,y,method):termsError(p,s,y,base);
 if(!method&&!error&&base&&cmp({salary:s,years:y},base)>=0)error='Offer must improve the previous offer.';
 if(!error)error=room(getTeam(team),s,y);
 el.className='om-note om-full '+(error?'om-attention':'om-good');el.textContent=error||'Terms pass demo cap, roster and length checks.';
}
function action(a){
 let err='',msg='',p=player(selected[mode]),b=best(p||{bids:[]});
 if(a==='reset'){if(!window.confirm('Reset all fictional bids, draft picks and contracts?'))return;S=seed();adminMode='rfa';selected={rfa:'r1',ufa:'u1'};draftSelected=1;round=1;prospect='p0';msg='Demo reset.'}
 else if(a==='ufa-only'){if(!window.confirm('Start a fresh UFA-only rehearsal? This resets any sample bids, draft selections and RFA decisions.'))return;S=seed();S.ufaStandalone=true;adminMode='ufa';selected={rfa:'r1',ufa:'u1'};draftSelected=1;round=1;prospect='p0';msg='UFA-only rehearsal ready.'}
 
 else if(a.startsWith('admin-')&&mode==='admin'){const r=adminAction(a);if(r){err=r.error||'';msg=r.message||''}}
 else if(a==='active'){selected[mode]=active(mode)?.id}
 else if(a==='rights'){team=p.owner}
 else if(a==='bid'){const [s,y]=formValues();err=bid(p,team,s,y,mode);msg='Demo bid recorded.'}
 
 else if(a==='match'&&biddingOpen(mode)&&active(mode)===p&&p.stage==='match'&&team===p.owner){const [s,y]=formValues(),method=root.querySelector('#om-method').value;err=matchError(p,s,y,method)||room(getTeam(team),s,y)||propose(p,{kind:'sign',team,salary:s,years:y,method:method==='exact'?'Match / longer term':method==='discount'?'Hometown Discount':'Kirk Cousins Rule',matchMethod:method,rotate:false});msg='Matching decision sent for commissioner review.'}
 else if(a==='decline'&&biddingOpen(mode)&&active(mode)===p&&p.stage==='match'&&team===p.owner){err=release(p);msg=b?'Matching declined; outside result awaits review or final call.':'Release requested; commissioner approval required.'}
 
 else if(a==='on-clock'){const pick=S.picks.find(x=>!x.player);if(pick){draftSelected=pick.number;round=pick.round}}
 else if(a==='draft'&&S.draftPhase==='draft'){const x=S.picks.find(x=>!x.player);if(!x||x.number!==draftSelected)return;const pl=S.prospects.find(z=>z.id===prospect&&!S.picks.some(k=>k.player===z.id))||S.prospects.find(z=>!S.picks.some(k=>k.player===z.id));if(!pl)return;err=room(getTeam(x.owner),x.salary,1);if(!err){x.player=pl.id;S.admin.ufaCertified=false;const t=getTeam(x.owner);t.salary+=x.salary;t.roster++;S.log.unshift(teamName(x.owner)+' drafted '+pl.name);audit(teamName(x.owner)+' selected '+pl.name+' at pick '+x.number+'.');msg='Demo selection recorded. Contract length pending.';const next=S.picks.find(z=>!z.player);if(next){draftSelected=next.number;round=next.round}prospect=S.prospects.find(z=>!S.picks.some(k=>k.player===z.id))?.id}}
 else if(a==='auto-draft'&&S.draftPhase==='draft'){if(!window.confirm('Fill remaining picks with the highest-ranked available fictional prospects?'))return;let count=0;for(const x of S.picks.filter(x=>!x.player)){const pl=S.prospects.find(z=>!S.picks.some(k=>k.player===z.id)),t=getTeam(x.owner);err=room(t,x.salary,1);if(err||!pl){draftSelected=x.number;round=x.round;err=err||'No prospects remain';break}x.player=pl.id;S.admin.ufaCertified=false;t.salary+=x.salary;t.roster++;count++}audit('Simulated '+count+' remaining rookie selections.');if(!err){draftSelected=S.picks.find(x=>!x.years)?.number||1;round=S.picks[draftSelected-1].round}msg=count+' fictional selections recorded. Contract lengths pending.';if(err)err=count+' selections recorded before stopping: '+err;}
 else if(a==='contract-phase'&&S.picks.every(x=>x.player)){S.draftPhase='contracts';draftSelected=S.picks.find(x=>!x.years)?.number||1;round=S.picks[draftSelected-1].round;audit('Rookie contract assignment rehearsal opened.');msg='Draft complete. Assign rookie contracts in the separate contract period.'}
 else if(a==='assign'&&S.draftPhase==='contracts'){const x=S.picks[draftSelected-1],y=Number(root.querySelector('#om-dyears')?.value);if(!x.player||x.years||![1,2,3,4].includes(y))return;const t=getTeam(x.owner);err=room(t,0,y,true);if(!err){x.years=y;S.admin.ufaCertified=false;if(y>1)t.counts[y]++;audit('Pick '+x.number+' · rookie contract assigned '+y+'yr.');msg='Demo rookie contract assigned.';const next=S.picks.find(z=>z.player&&!z.years);if(next){draftSelected=next.number;round=next.round}}}
 if(['rfa','ufa'].includes(mode)&&p?.result&&a!=='reset'&&a!=='ufa-only')advanceIfDone(mode);
 if(err||msg)notice(err||msg,!!err);draw();check();
}
function mount(el,m){
 if(root===el&&mode===m)return;
 if(root!==el){root=el;root.addEventListener('click',e=>{
  const x=e.target.closest('button');if(!x||x.disabled)return;
  if(x.dataset.adminMarket){adminMode=x.dataset.adminMarket;notice('');draw()}
  else if(x.dataset.select){selected[mode]=x.dataset.select;notice('');draw();check()}
  else if(x.dataset.round){round=Number(x.dataset.round);draw()}
  else if(x.dataset.pick){draftSelected=Number(x.dataset.pick);round=S.picks[draftSelected-1].round;draw()}
  else if(x.dataset.prospect){prospect=x.dataset.prospect;draw()}
  else if(x.dataset.action)action(x.dataset.action);
 });root.addEventListener('change',e=>{const id=e.target.id,v=e.target.value;
  if(id==='om-team'){team=Number(v);draw();check()}else if(id==='om-pos'){filter=v;draw();check()}else if(id==='om-dpos'){draftPos=v;draw()}else if(id==='om-method'){
   const p=player(selected[mode]),b=best(p);if(b){root.querySelector('#om-salary').value=v==='cousins'?nextDollar(b.salary):b.salary;root.querySelector('#om-years').value=v==='exact'?b.years:Math.max(1,b.years-1)}check();
  }else if(id==='om-salary'||id==='om-years')check();
 });root.addEventListener('input',e=>{const id=e.target.id;if(id==='om-salary')check();if(id==='om-search'||id==='om-dq'){const at=e.target.selectionStart;if(id==='om-search')q=e.target.value;else draftQ=e.target.value;draw();const f=root.querySelector('#'+id);f.focus();if(at!==null)f.setSelectionRange(at,at);check()}})}
 if(mode!==m){mode=m;notice('');q='';filter='ALL'}draw();check();
}
window.FFDLMarket={mount,tests:{seed,minYears,ask,termsError,matchError,room,cmp,nextDollar}};
})();
