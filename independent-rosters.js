(function(root){
'use strict';
const counts={0:1,2:2,4:3,6:1,23:1,20:12,21:2};
const order=[0,2,4,6,23,20,21],names={0:'QB',2:'RB',4:'WR',6:'TE',23:'FLEX',20:'Bench',21:'IR'};
const isID=x=>Number.isInteger(x)&&x>=1&&x<=12;
const num=x=>typeof x==='number'&&Number.isFinite(x);
const valid=(s)=>{
 if(!s||s.available!==true||!Number.isInteger(s.releaseId)||s.releaseId<1||!Number.isInteger(s.snapshotId)||s.season!==2026||!Number.isInteger(s.week)||s.week<1||s.week>25||!Number.isFinite(Date.parse(s.preparedAt))||!Number.isFinite(Date.parse(s.publishedAt))||typeof s.sourceUpdated!=='string'||s.teams?.length!==12||Object.keys(counts).some(k=>s.counts?.[k]!==counts[k])||Object.keys(s.counts||{}).length!==7)return null;
 const seen=new Set(),ids=new Set(),picks=new Set();
 for(const t of s.teams){
  if(!isID(t.id)||ids.has(t.id)||typeof t.name!=='string'||!Array.isArray(t.players)||t.players.length>22||!Array.isArray(t.picks)||!['obligations','relief','adjusted','available'].every(k=>num(t.cap?.[k])))return null;
  ids.add(t.id);
  const usage={};
  for(const p of t.players){
   if(!Number.isSafeInteger(p.id)||p.id<=0||seen.has(p.id)||!Number.isInteger(p.slot)||!Object.hasOwn(counts,p.slot)||typeof p.name!=='string'||!['QB','RB','WR','TE'].includes(p.position)||!num(p.salary)||p.salary<0||!Number.isInteger(p.years)||p.years<0||p.years>4)return null;
   seen.add(p.id);usage[p.slot]=(usage[p.slot]||0)+1;if(usage[p.slot]>counts[p.slot])return null;
  }
  for(const p of t.picks){
   const k=[p.year,p.round,p.originalId].join('/');
   if(![2027,2028].includes(p.year)||!Number.isInteger(p.round)||p.round<1||p.round>4||!isID(p.originalId)||p.ownerId!==t.id||picks.has(k))return null;picks.add(k);
  }
 }
 return ids.size===12&&picks.size===96?s:null;
};
const esc=x=>String(x??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=x=>num(x)?'$'+x.toFixed(2):'—';
const stat=x=>num(x)?x.toFixed(2):'—';
const date=x=>{try{return new Date(x).toLocaleString('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'})+' ET'}catch{return esc(x)}};
function render(s,teamId){
 const t=s.teams.find(x=>x.id===Number(teamId));if(!t)return '<p class="empty">Stored franchise unavailable.</p>';
 const teamName=id=>s.teams.find(x=>x.id===id)?.name||'Unknown franchise';
 const metric=(label,value)=>'<div class="card"><small>'+esc(label)+'</small><div class="big">'+esc(value)+'</div></div>';
 const metrics=[['Rostered players',t.players.length+' / 22'],['Empty slots',22-t.players.length],['Salary obligations',money(t.cap.obligations)],['IR relief',money(t.cap.relief)],['Adjusted salary',money(t.cap.adjusted)],['Available cap',money(t.cap.available)]];
 function row(slot,p){const fields=[names[slot],p?.name??'Empty',p?.position??'—',p?money(p.salary):'—',p?.years??'—',p?.injury??'—',p?.tag??'—',p?stat(p.projection):'—',p?stat(p.points):'—',p&&p.relief>0?money(p.relief):'—'];
 return '<tr'+(!p?' class="empty-lineup"':'')+'>'+fields.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>'}
 let rows='';
 for(const slot of order){
  if(slot===0||slot===20||slot===21){const label=slot===0?'Starting lineup':slot===20?'Bench':'Injured reserve';const populated=t.players.filter(p=>slot===0?![20,21].includes(p.slot):p.slot===slot).length;const total=slot===0?8:counts[slot];rows+='<tr class="lineup-group"><th scope="rowgroup" colspan="10">'+label+' · '+populated+' / '+total+'</th></tr>'}
  const ps=t.players.filter(p=>p.slot===slot);for(const p of ps)rows+=row(slot,p);for(let i=ps.length;i<counts[slot];i++)rows+=row(slot,null);
 }
 const head=['Slot','Player','Pos','Salary','Years','Injury','Tag','Captured proj.','Captured pts.','IR relief'];
 const pickRows=t.picks.slice().sort((a,b)=>a.year-b.year||a.round-b.round||a.originalId-b.originalId).map(p=>'<tr>'+[p.year,p.round,teamName(p.originalId),p.status||'—'].map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('');
 return '<div class="card de-stored-banner"><h3>Dynasty Elite roster snapshot · Week '+esc(s.week)+'</h3><p>Published '+esc(date(s.publishedAt))+' · Release '+esc(s.releaseId)+'</p><small>ESPN slots prepared '+esc(date(s.preparedAt))+' · Sheet sync '+esc(s.sourceUpdated)+'. Read-only snapshot. ESPN remains the authority for moves until standalone transactions launch.</small><p><button id="de-refresh-roster" type="button">Check for newer snapshot</button></p></div>'
 +'<div class="cards">'+metrics.map(([k,v])=>metric(k,v)).join('')+'</div><h3>Roster & lineup</h3><p class="muted">Slot placement follows the imported ESPN lineup. IR cap relief follows the sheet and does not move players between slots. Dashes indicate unavailable captured scoring. Live scoring is not part of this release.</p><div class="scroll" role="region" aria-label="Stored roster and lineup" tabindex="0"><table><thead><tr>'+head.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>'
 +'<h3>Draft picks owned</h3>'+(pickRows?'<div class="scroll" tabindex="0" role="region" aria-label="Stored draft picks"><table><thead><tr><th>Year</th><th>Round</th><th>Original franchise</th><th>Status</th></tr></thead><tbody>'+pickRows+'</tbody></table></div>':'<p class="empty">No picks owned in this snapshot.</p>');
}
const api={valid,render};
if(typeof module==='object'&&module.exports)module.exports=api;else root.DEIndependentRosters=api;
})(typeof window==='undefined'?globalThis:window);
