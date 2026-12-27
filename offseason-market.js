/* FFDL II V15.3 — isolated demonstration. No live data, storage or network writes. */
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
 return {rfa,ufa,prospects,picks,teams,priority:[12,11,10,9,8,7,6,5,4,3,2,1],phase:{rfa:'initial',ufa:'initial'},queues:{rfa:[],ufa:[]},log:[],draftPhase:'draft',ufaStandalone:false};
}
let S=seed(),root,mode='rfa',team=1,selected={rfa:'r1',ufa:'u1'},filter='ALL',q='',round=1,prospect='p0',draftSelected=1,draftQ='',draftPos='ALL',message='',bad=false;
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
function bid(p,t,s,y,m){
 if(!p||p.result||p.owner===t)return 'RFA owners qualify for matching automatically; no outside bid required.';
 if(p.stage!=='initial'&&p.stage!=='live'&&p.stage!=='last')return 'This auction is not accepting bids.';
 if(p.stage!=='initial'&&(!p.eligible.includes(t)||active(m)!==p))return 'Only qualified participants in the active auction may bid.';
 const prior=p.bids.find(b=>b.team===t), leading=p.stage==='initial'?prior:best(p);
 const err=termsError(p,s,y,leading);if(err)return err;
 if(leading&&cmp({salary:s,years:y},leading)>=0)return 'New offer must improve salary first, years second.';
 const capacity=room(getTeam(t),s,y);if(capacity)return capacity;
 p.bids=p.bids.filter(b=>b.team!==t);p.bids.push({team:t,salary:s,years:y});p.stage=p.stage==='last'?'live':p.stage;
 S.log.unshift(teamName(t)+' offered '+money(s)+' / '+y+'y for '+p.name);return '';
}
function closeInitial(m){
 if(S.phase[m]!=='initial')return;S.phase[m]='live';
 const list=S[m].filter(p=>!p.result);list.sort((a,b)=>{const x=best(a),y=best(b);return x&&y?cmp(x,y):x?-1:y?1:price(b)-price(a)});
 list.forEach(p=>{p.eligible=p.bids.map(b=>b.team);p.stage='live'});
 S.queues[m]=list.map(p=>p.id);if(list.length)selected[m]=list[0].id;
}
function finalize(p,t,s,y){
 const e=room(getTeam(t),s,y);if(e)return e;
 const tm=getTeam(t);tm.salary+=s;tm.roster++;if(y>1)tm.counts[y]++;
 p.stage='done';p.result={team:t,salary:s,years:y};S.log.unshift(teamName(t)+' signed '+p.name+' · '+money(s)+' / '+y+'y');return '';
}
function awardOutside(p,acceptTie=false){
 const offers=top(p);if(!offers.length){p.stage='done';p.result={unsigned:true};return ''}
 if(offers.length>1&&!acceptTie){p.stage='last';return ''}
 const winner=offers.slice().sort((a,b)=>S.priority.indexOf(a.team)-S.priority.indexOf(b.team))[0];
 const err=finalize(p,winner.team,winner.salary,winner.years);
 if(!err&&offers.length>1)S.priority=S.priority.filter(x=>x!==winner.team).concat(winner.team);
 return err;
}
function release(p){
 if(p.bids.length)return awardOutside(p);
 p.result={released:true};p.stage='done';
 const moved=makePlayer('released-'+p.id,p.name,p.pos,p.points);
 // Released RFA is a fresh UFA player. Rights and old offers do not transfer.
 S.ufa.push(moved);if(S.phase.ufa!=='initial'){moved.stage='initial'}
 S.log.unshift(p.name+' released to UFA at '+money(price(moved)));return '';
}
function advanceIfDone(m){if(!active(m)&&S.phase[m]==='live')S.phase[m]='complete';const n=active(m);if(n)selected[m]=n.id}
const badge=(t,cls='')=>'<span class="om-badge '+cls+'">'+E(t)+'</span>';
const btn=(text,action,classes='',disabled=false)=>'<button type="button" data-action="'+action+'" class="'+classes+'" '+(disabled?'disabled':'')+'>'+E(text)+'</button>';
const heading=(t,desc)=>'<div class="om-title"><div><small>2027 OFFSEASON · DESIGN PREVIEW</small><h2>'+E(t)+'</h2><p>'+E(desc)+'</p></div>'+btn('Reset demo','reset','om-secondary')+'</div><div class="om-warning"><strong>DEMO ONLY</strong> · Fictional franchises, players, salaries and values. No bids, picks or contracts are sent to ESPN or Google Sheets. Closing or refreshing the page resets progress.</div>';
function summary(t){return '<div class="om-summary">'+[['Available cap',money(CAP-t.salary),'No IR relief'],['Roster',t.roster+' / '+MAX,'Minimum '+MIN+' at end of UFA'],['4-year deals',t.counts[4]+' / 2',''],['3-year deals',t.counts[3]+' / 3',''],['2-year deals',t.counts[2]+' / 5','']].map(([l,v,h])=>'<div><small>'+l+'</small><strong>'+v+'</strong><span>'+h+'</span></div>').join('')+'</div>'}
function teamPicker(){return '<label>Acting demo franchise <select id="om-team">'+S.teams.map(t=>'<option value="'+t.id+'" '+(t.id===team?'selected':'')+'>'+E(t.name)+'</option>').join('')+'</select></label>'}
const table=(h,body)=>'<div class="om-scroll"><table><thead><tr>'+h.map(c=>'<th>'+E(c)+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
function bandTable(){return '<details class="om-rules"><summary>Sample veteran minimums &amp; MYC bands</summary>'+table(['Position','Vet min','2yr+','3yr+','4yr+'],pos.map(p=>'<tr><td>'+p+'</td>'+bands[p].map(x=>'<td>'+money(x)+'</td>').join('')+'</tr>').join(''))+'<p class="muted">Band values are fictional. The minimum term is based on offered salary; longer terms are allowed. Actual 2027 thresholds will be supplied after final 2026 scoring.</p></details>'}
function stageText(p){return p.result?p.result.released?'Released to UFA':p.result.unsigned?'Unsigned':'Signed · '+teamName(p.result.team):p.stage==='match'?'RFA decision':p.stage==='last'?'Final call · tie':p.stage==='live'?'Qualified auction':'Initial bidding'}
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
 '<label>Annual salary <input id="om-salary" type="number" step="0.1" min="0" value="'+start.toFixed(1)+'"></label><label>Contract years <select id="om-years">'+[1,2,3,4].map(x=>'<option '+(x===y?'selected':'')+'>'+x+'</option>').join('')+'</select></label><div id="om-check" class="om-note om-full" aria-live="polite"></div>'+btn(isMatch?'Confirm demo signing':'Place demo bid',isMatch?'match':'bid','om-primary')+'</div>';
}
function playerDetail(p,m){
 if(!p)return '<p class="empty">Select a player to review bidding.</p>';
 const b=best(p),isActive=active(m)===p,rights=team===p.owner;
 let html='<div class="om-playerhead"><span class="om-pos">'+p.pos+'</span><div><h3>'+E(p.name)+'</h3><p>'+E(p.owner?'RFA rights · '+teamName(p.owner):'Unrestricted free agent')+'</p></div>'+badge(stageText(p))+'</div>'+
 '<div class="om-metrics"><div><small>Prior season FPTS</small><strong>'+p.points.toFixed(2)+'</strong></div><div><small>'+ (p.owner?'Asking price':'Veteran minimum')+'</small><strong>'+money(price(p))+'</strong></div><div><small>Minimum term</small><strong>'+minYears(p.pos,price(p))+' yr</strong></div></div>'+
 '<h4>Visible offers</h4>'+table(['Franchise','Salary','Years'],p.bids.slice().sort(cmp).map(o=>'<tr><td>'+E(teamName(o.team))+(same(o,b)?' '+badge('TOP','om-gold'):'')+'</td><td>'+money(o.salary)+'</td><td>'+o.years+'</td></tr>').join('')||'<tr><td colspan="3">No outside bids yet.</td></tr>');
 if(p.result)return html+'<p class="om-note om-good">'+E(p.result.released?'Released to UFA at the positional veteran minimum.':p.result.unsigned?'Unsigned in this demo.':teamName(p.result.team)+' signed '+money(p.result.salary)+' / '+p.result.years+' years.')+'</p>';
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
 if(p.stage==='last')html+=btn('Confirm final call · award by priority','priority','om-primary');
 else html+=btn('Close outside bidding','close-player','om-secondary');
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
 '<div class="om-toolbar"><div><strong>'+S[m].filter(x=>!x.result).length+' players available</strong><p class="muted">'+(S.phase[m]==='initial'?'Public qualifying offers are visible to all demo franchises.':current?'On the clock: '+E(current.name):'All demo auctions resolved.')+'</p></div>'+
 (S.phase[m]==='initial'?btn('Close initial bidding & build queue','close-initial','om-primary',warning):current?btn('Go to active auction','active','om-primary'):'')+'</div>'+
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
function notice(s,isBad=false){message=s;bad=isBad}
function draw(){
 if(!root?.isConnected)return;
 root.innerHTML=(mode==='draft'?draft():market())+'<div id="om-toast" class="om-toast '+(bad?'om-error':'om-good')+'" role="status" '+(!message?'hidden':'')+'>'+E(message)+'</div>';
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
 if(a==='reset'){if(!window.confirm('Reset all fictional bids, draft picks and contracts?'))return;S=seed();selected={rfa:'r1',ufa:'u1'};draftSelected=1;round=1;prospect='p0';msg='Demo reset.'}
 else if(a==='ufa-only'){if(!window.confirm('Start a fresh UFA-only rehearsal? This resets any sample bids, draft selections and RFA decisions.'))return;S=seed();S.ufaStandalone=true;selected={rfa:'r1',ufa:'u1'};draftSelected=1;round=1;prospect='p0';msg='UFA-only rehearsal ready.'}
 else if(a==='close-initial'){if(mode==='ufa'&&S.phase.rfa!=='complete'&&!S.ufaStandalone)return;closeInitial(mode);msg='Initial bidding closed. Auction queue set by highest offer, then contract length.'}
 else if(a==='active'){selected[mode]=active(mode)?.id}
 else if(a==='rights'){team=p.owner}
 else if(a==='bid'){const [s,y]=formValues();err=bid(p,team,s,y,mode);msg='Demo bid recorded.'}
 else if(a==='close-player'&&active(mode)===p&&p.stage==='live'){if(p.owner)p.stage='match';else err=awardOutside(p);msg='Outside bidding closed.'}
 else if(a==='match'&&active(mode)===p&&p.stage==='match'&&team===p.owner){const [s,y]=formValues(),method=root.querySelector('#om-method').value;err=matchError(p,s,y,method)||finalize(p,team,s,y);msg='Demo contract signed.'}
 else if(a==='decline'&&active(mode)===p&&p.stage==='match'&&team===p.owner){err=release(p);msg=b?'Matching declined. Outside result reviewed.':'Player moved to UFA.'}
 else if(a==='priority'&&active(mode)===p&&p.stage==='last'){if(!window.confirm('Confirm the final call has been made to tied owners and no higher offer was submitted?'))return;err=awardOutside(p,true);msg='Demo award confirmed; waiver priority updated.'}
 else if(a==='on-clock'){const pick=S.picks.find(x=>!x.player);if(pick){draftSelected=pick.number;round=pick.round}}
 else if(a==='draft'&&S.draftPhase==='draft'){const x=S.picks.find(x=>!x.player);if(!x||x.number!==draftSelected)return;const pl=S.prospects.find(z=>z.id===prospect&&!S.picks.some(k=>k.player===z.id))||S.prospects.find(z=>!S.picks.some(k=>k.player===z.id));if(!pl)return;err=room(getTeam(x.owner),x.salary,1);if(!err){x.player=pl.id;const t=getTeam(x.owner);t.salary+=x.salary;t.roster++;S.log.unshift(teamName(x.owner)+' drafted '+pl.name);msg='Demo selection recorded. Contract length pending.';const next=S.picks.find(z=>!z.player);if(next){draftSelected=next.number;round=next.round}prospect=S.prospects.find(z=>!S.picks.some(k=>k.player===z.id))?.id}}
 else if(a==='auto-draft'&&S.draftPhase==='draft'){if(!window.confirm('Fill remaining picks with the highest-ranked available fictional prospects?'))return;let count=0;for(const x of S.picks.filter(x=>!x.player)){const pl=S.prospects.find(z=>!S.picks.some(k=>k.player===z.id)),t=getTeam(x.owner);err=room(t,x.salary,1);if(err||!pl){draftSelected=x.number;round=x.round;err=err||'No prospects remain';break}x.player=pl.id;t.salary+=x.salary;t.roster++;count++}if(!err){draftSelected=S.picks.find(x=>!x.years)?.number||1;round=S.picks[draftSelected-1].round}msg=count+' fictional selections recorded. Contract lengths pending.';if(err)err=count+' selections recorded before stopping: '+err;}
 else if(a==='contract-phase'&&S.picks.every(x=>x.player)){S.draftPhase='contracts';draftSelected=S.picks.find(x=>!x.years)?.number||1;round=S.picks[draftSelected-1].round;msg='Draft complete. Assign rookie contracts in the separate contract period.'}
 else if(a==='assign'&&S.draftPhase==='contracts'){const x=S.picks[draftSelected-1],y=Number(root.querySelector('#om-dyears')?.value);if(!x.player||x.years||![1,2,3,4].includes(y))return;const t=getTeam(x.owner);err=room(t,0,y,true);if(!err){x.years=y;if(y>1)t.counts[y]++;msg='Demo rookie contract assigned.';const next=S.picks.find(z=>z.player&&!z.years);if(next){draftSelected=next.number;round=next.round}}}
 if(mode!=='draft'&&p?.result&&a!=='reset'&&a!=='ufa-only')advanceIfDone(mode);
 if(err||msg)notice(err||msg,!!err);draw();check();
}
function mount(el,m){
 if(root===el&&mode===m)return;
 if(root!==el){root=el;root.addEventListener('click',e=>{
  const x=e.target.closest('button');if(!x||x.disabled)return;
  if(x.dataset.select){selected[mode]=x.dataset.select;notice('');draw();check()}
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
