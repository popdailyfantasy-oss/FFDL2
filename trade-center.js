/* FFDL II Trade Center. Browser-local proposal exchange; no write endpoint. */
(() => {
'use strict';
const LEAGUE=25556, CAP=35000, MIN=18, MAX=22, STORE='ffdl135-proposal-journal';
const RELIEF=new Set(['OUT','O','IR','INJURY_RESERVE']);
const STAGES=new Set(['draft','offer','counter','agreement','declined']);
const E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const int=x=>Number.isInteger(x), teamId=x=>int(x)&&x>=1&&x<=12;
const cents=x=>typeof x==='number'&&Number.isFinite(x)?Math.round(x*100):null;
const dollars=x=>int(x)?(x<0?'−$':'$')+(Math.abs(x)/100).toFixed(2):'—';
const points=x=>int(x)?(x>0?'+':'')+x:'—';
const label=(v,max=150)=>typeof v==='string'?v.slice(0,max):'';
const validKey=x=>typeof x==='string'&&(/^p:[1-9]\d{0,12}$/.test(x)||/^d:20\d{2}:[1-4]:([1-9]|1[0-2])$/.test(x));
const num=(v)=>typeof v==='number'&&Number.isFinite(v)?v:null;
const assetKey=(y,r,o)=>'d:'+y+':'+r+':'+o;
function buildCatalog(data){
 const teamMap=new Map((data?.teams||[]).map(r=>[Number(r[0]),{id:Number(r[0]),name:label(r[1]),count:num(r[7])}]));
 const season=int(data?.season)?data.season:2026,assets=new Map(),rosters=new Map(),capMap=new Map(),duplicate=new Set();
 for(const r of data?.cap||[])capMap.set(Number(r[0]),r);
 for(const r of data?.players||[]){
  if(!Array.isArray(r)||r[9]!=='ACTIVE')continue;
  const owner=Number(r[1]),pid=Number(r[0]),key='p:'+pid;
  if(!teamId(owner)||!validKey(key))continue;
  const salary=cents(r[5]),years=Number(r[4]),tag=label(r[7],50),injury=label(r[6],50).toUpperCase(),actual=Number(r[10]);
  const a={key,kind:'player',owner,name:label(r[2])||'Player '+pid,pos:label(r[3],10),salary,years,tag,injury,block:r[8]==='YES',valid:true,reason:''};
  if(!int(salary)||salary<0||!int(years)||years<1||years>4||!tag||!injury||injury==='UNKNOWN'||(teamId(actual)&&actual!==owner)){a.valid=false;a.reason='Contract or roster assignment needs review'}
  if(assets.has(key)){duplicate.add(key);a.valid=false;a.reason='Duplicate player record'}
  else assets.set(key,a);
  if(!rosters.has(owner))rosters.set(owner,[]);
  rosters.get(owner).push(a);
 }
 for(const rows of rosters.values())for(const a of rows)if(duplicate.has(a.key)){a.valid=false;a.reason='Duplicate player record'}
 const allowedYears=new Set([season+1,season+2]);
 for(const p of (Array.isArray(data?.draftPicks?.picks)?data.draftPicks.picks:[])){
  const y=Number(p.year),r=Number(p.round),o=Number(p.originalId),owner=Number(p.ownerId),key=assetKey(y,r,o);
  if(!validKey(key)||!teamId(owner)||!allowedYears.has(y))continue;
  const a={key,kind:'pick',owner,name:y+' Round '+r+' · '+(teamMap.get(o)?.name||'Team '+o),year:y,round:r,original:o,valid:String(p.status).toLowerCase()==='verified',reason:'Draft ownership not verified'};
  if(assets.has(key)){assets.get(key).valid=false;assets.get(key).reason='Duplicate draft-pick record';continue}
  assets.set(key,a);
 }
 return {season,teamMap,capMap,assets,rosters,allowedYears};
}
function profileStart(data,mine,id){
 const cat=buildCatalog(data),key='p:'+String(id);
 if(!teamId(mine)||!cat.teamMap.has(mine)||!validKey(key))return null;
 const a=cat.assets.get(key);
 if(!a?.valid||!cat.teamMap.has(a.owner))return null;
 return {mine,owner:a.owner,key,name:a.name};
}
function totals(rows){
 if(rows.some(a=>a.kind!=='player'||!a.valid))return null;
 const gross=rows.reduce((n,a)=>n+a.salary,0);
 const relief=rows.filter(a=>RELIEF.has(a.injury)).map(a=>a.salary).sort((a,b)=>b-a).slice(0,2).reduce((a,b)=>a+b,0);
 return {gross,relief,adjusted:gross-relief,available:CAP-gross+relief,count:rows.length,myc:{2:rows.filter(a=>a.years===2).length,3:rows.filter(a=>a.years===3).length,4:rows.filter(a=>a.years===4).length}};
}
function snapshot(a){
 return a.kind==='player'?{key:a.key,name:a.name,salary:a.salary,years:a.years,tag:a.tag}:{key:a.key,name:a.name};
}
function sameTerms(s,a){return a&&s.key===a.key&&(a.kind!=='player'||s.salary===a.salary&&s.years===a.years&&s.tag===a.tag)}
function check(cat,teams,selected,source,imported=null){
 const structural=[],issues=[],results=[];
 if(cat.teamMap.size!==12)issues.push('League feed does not contain 12 unique franchises.');
 const [A,B]=teams;
 if(!teamId(A)||!teamId(B)||A===B||!cat.teamMap.has(A)||!cat.teamMap.has(B))structural.push('Select two different franchises.');
 const seen=new Set(),out=[[],[]];
 for(let i=0;i<2;i++){
  if(!selected[i].length)structural.push('Each franchise must send at least one asset.');
  for(const key of selected[i]){
   if(seen.has(key)){structural.push('Duplicate selected asset: '+key);continue}
   seen.add(key);const a=cat.assets.get(key);
   if(!a||a.owner!==teams[i]||!a.valid){structural.push((a?.name||key)+': '+(a?.reason||'not owned by this franchise or no longer available'));continue}
   out[i].push(a);
  }
 }
 if(imported){
  if(imported.season!==cat.season)structural.push('Proposal season no longer matches the league.');
  for(let i=0;i<2;i++)for(const s of imported.sides[i].assets){
   const current=cat.assets.get(s.key);
   if(!current||!sameTerms(s,current)||current.owner!==imported.sides[i].team||!current.valid)structural.push(s.name+': ownership or contract terms changed; create a revised offer.');
  }
 }
 const ts=Date.parse(source.updated||'');
 if(!source.live||!Number.isFinite(ts)||Date.now()-ts>48*3600000||ts>Date.now()+15*60000)issues.push('A fresh live league-sheet sync is required for an owner offer or agreement.');
 for(let i=0;i<2;i++){
  const t=teams[i],name=cat.teamMap.get(t)?.name||'Franchise '+t,base=cat.rosters.get(t)||[],current=totals(base),cap=cat.capMap.get(t);
  const removed=new Set(out[i].filter(a=>a.kind==='player').map(a=>a.key));
  const incoming=out[1-i].filter(a=>a.kind==='player');
  const after=totals(base.filter(a=>!removed.has(a.key)).concat(incoming));
  const reconciled=!!(current&&cap&&String(cap[7]).toUpperCase()==='CALCULATED'&&num(cap[6])===0&&cents(cap[2])===current.gross&&cents(cap[3])===current.relief&&cents(cap[4])===current.adjusted&&cents(cap[5])===current.available&&cat.teamMap.get(t)?.count===current.count);
  if(!reconciled)issues.push(name+': contract roster, cap, and sheet counts do not reconcile. Projection requires commissioner review.');
  if(after){
   if(after.adjusted>CAP)issues.push(name+': projected cap exceeds $350 by '+dollars(after.adjusted-CAP)+'.');
   if(after.count<MIN||after.count>MAX)issues.push(name+': projected total roster '+after.count+' is outside 18–22.');
  }else issues.push(name+': cannot calculate post-trade salary or IR relief.');
  results.push({team:t,name,current,after,reconciled});
 }
 return {structural:[...new Set(structural)],issues:[...new Set(issues)],results,out,ok:structural.length===0&&issues.length===0};
}
// Encoded proposals are editable by recipients; they are not signatures or authentication.
function encode(p){
 const bytes=new TextEncoder().encode(JSON.stringify(p));
 let s='';for(const b of bytes)s+=String.fromCharCode(b);
 return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function validate(p){
 if(!p||p.v!==1||p.league!==LEAGUE||!int(p.season)||p.season<2026||p.season>2100||typeof p.id!=='string'||!/^[a-f0-9-]{12,64}$/.test(p.id)||!STAGES.has(p.stage)||!int(p.revision)||p.revision<1||p.revision>100||!Array.isArray(p.sides)||p.sides.length!==2||!p.sides.every(s=>teamId(s.team)&&Array.isArray(s.assets)&&s.assets.length>=1&&s.assets.length<=48)||p.sides[0].team===p.sides[1].team||typeof p.created!=='string'||!Number.isFinite(Date.parse(p.created))||typeof p.note!=='string'||p.note.length>600||typeof p.source!=='string'||p.source.length>100)throw Error('Invalid trade proposal format.');
 const teams=p.sides.map(s=>s.team);
 if(p.stage==='draft'){if(p.sender!==null||p.recipient!==null)throw Error('Invalid draft sender.')}
 else if(!teams.includes(p.sender)||!teams.includes(p.recipient)||p.sender===p.recipient)throw Error('Invalid proposal participants.');
 if(p.parent!==null&&(typeof p.parent!=='string'||!/^[a-f0-9-]{12,64}$/.test(p.parent)))throw Error('Invalid prior offer reference.');
 if(['counter','agreement','declined'].includes(p.stage)&&!p.parent)throw Error('Response is missing its prior offer reference.');
 if(['draft','offer'].includes(p.stage)&&p.parent!==null)throw Error('Unexpected prior offer reference.');
 const seen=new Set();
 for(const s of p.sides)for(const a of s.assets){
  if(!a||!validKey(a.key)||seen.has(a.key)||typeof a.name!=='string'||a.name.length>150)throw Error('Invalid or repeated asset.');
  seen.add(a.key);
  if(a.key.startsWith('p:')&&(!int(a.salary)||a.salary<0||!int(a.years)||a.years<1||a.years>4||typeof a.tag!=='string'||a.tag.length>50))throw Error('Invalid player contract terms.');
 }
 return p;
}
function decode(input){
 let code=String(input||'').trim();
 if(code.includes('#trade-proposal/'))code=code.split('#trade-proposal/').pop();
 else if(code.startsWith('FFDL135:'))code=code.slice(8);
 if(!/^[A-Za-z0-9_-]{1,24000}$/.test(code))throw Error('Paste a valid FFDL II proposal link or code.');
 try{const bin=atob(code.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-code.length%4)%4));return validate(JSON.parse(new TextDecoder().decode(Uint8Array.from(bin,c=>c.charCodeAt(0)))))}catch(e){throw Error('Proposal code could not be read: '+e.message)}
}
function link(p){return location.origin+location.pathname+'#trade-proposal/'+encode(p)}
function journal(){
 try{const list=JSON.parse(localStorage.getItem(STORE)||'[]');return Array.isArray(list)?list.filter(x=>typeof x.code==='string').slice(0,25):[]}catch{return []}
}
function remember(p){
 try{const old=journal().filter(x=>x.id!==p.id);old.unshift({id:p.id,code:encode(p),stage:p.stage,revision:p.revision,created:p.created,teams:p.sides.map(s=>s.team)});localStorage.setItem(STORE,JSON.stringify(old.slice(0,25)))}catch{}
}
let pendingStart=null,awaitingPartner=false;
let root=null,ctx={},importText='',teams=[0,0],selected=[[],[]],search=['',''],filters=['all','all'],sorts=['name','name'],note='',imported=null,locked=false,counter=false,manualTeams=false,lastHash='',message='',shareValue='',shareText='';
const teamName=id=>ctx.catalog?.teamMap.get(id)?.name||(id===0?'Choose trade partner':'Team '+id);
const actor=()=>ctx.identity?(['owner','commissioner'].includes(ctx.identity.role)&&teamId(ctx.identity.franchiseId)?ctx.identity.franchiseId:null):teamId(ctx.session?.teamId)&&typeof ctx.session.observedAt==='number'&&Math.abs(Date.now()-ctx.session.observedAt)<=120000?ctx.session.teamId:null;
const source=()=>({live:!!ctx.live,updated:ctx.data?.sourceUpdated});
const $=id=>root?.querySelector('#'+id);
function defaultTeams(){
 const cat=ctx.catalog;if(!cat.teamMap.size)return;
 if(!imported&&!manualTeams&&actor()&&cat.teamMap.has(actor())&&teams[0]!==actor()){
  teams=[actor(),teams[1]!==actor()&&cat.teamMap.has(teams[1])?teams[1]:0];selected=[[],[]];
 }
 if(!cat.teamMap.has(teams[0]))teams[0]=cat.teamMap.keys().next().value;
 if(!awaitingPartner&&(!cat.teamMap.has(teams[1])||teams[0]===teams[1]))teams[1]=[...cat.teamMap.keys()].find(t=>t!==teams[0])||0;
}
function proposalSummary(p){
 const status={draft:'Planning draft',offer:'Offer',counter:'Counteroffer',agreement:'Agreement for commissioner review',declined:'Declined offer'}[p.stage];
 const lines=['FFDL II · '+status+' · '+p.id.slice(0,8)+' · Revision '+p.revision,''];
 for(const s of p.sides){lines.push(teamName(s.team)+' sends:');for(const a of s.assets)lines.push('• '+a.name+(a.key.startsWith('p:')?' — '+dollars(a.salary)+' / '+a.years+' yr · '+a.tag:''));lines.push('')}
 if(p.note)lines.push('Note: '+p.note);
 const review=check(ctx.catalog,p.sides.map(s=>s.team),p.sides.map(s=>s.assets.map(a=>a.key)),source(),p);
 lines.push('Current cap/roster review: '+(review.ok?'Projected checks pass (not authorization)':'Review required'));
 for(const r of review.results)lines.push(r.name+': available cap '+dollars(r.current?.available)+' → '+dollars(r.after?.available)+'; roster '+(r.current?.count??'—')+' → '+(r.after?.count??'—')+'; IR relief '+dollars(r.after?.relief));
 if(!review.ok)for(const issue of [...review.structural,...review.issues])lines.push('• '+issue);
 if(p.stage==='agreement')lines.push('Both owners must confirm directly with the commissioner. This link is not a signed acceptance or completed trade. Process official moves on ESPN and update draft-pick ownership in the league sheet.');
 else lines.push('Review current ownership, contracts and cap before responding. No transaction has been submitted.');
 lines.push('Review: '+link(p));return lines.join('\n');
}
function currentCheck(){return check(ctx.catalog,teams,selected,source(),locked?imported:null)}
function assetDetails(a){return a.kind==='pick'?'Draft pick':a.pos+' · '+dollars(a.salary)+' / '+a.years+' yr · '+a.tag+(a.block?' · Trade block':'')+' · '+a.injury}
function selectedHTML(i){
 const list=selected[i].map(key=>{
  const a=ctx.catalog.assets.get(key),saved=imported?.sides[i].assets.find(x=>x.key===key),title=a?.name||saved?.name||key;
  return '<li><span><strong>'+E(title)+'</strong><small>'+E(locked&&saved&&saved.salary!=null&&!sameTerms(saved,a)?dollars(saved.salary)+' / '+saved.years+' yr · Original proposal terms — '+(a?'current: '+assetDetails(a):'unavailable in current feed'):a?assetDetails(a):saved?.salary!=null?dollars(saved.salary)+' / '+saved.years+' yr · Original proposal terms':'Unavailable in current feed')+'</small></span>'+(!locked?'<button type="button" data-remove="'+E(key)+'" data-side="'+i+'" aria-label="Remove '+E(title)+'">Remove</button>':'')+'</li>'
 }).join('');
 return list?'<ul class="tc-selected">'+list+'</ul>':'<p class="tc-empty">Select players or draft picks below.</p>';
}
function getOptions(i){
 const q=search[i].trim().toLowerCase(),filter=filters[i],sort=sorts[i];
 return [...ctx.catalog.assets.values()].filter(a=>a.owner===teams[i]&&(a.name+' '+(a.pos||'')+' '+a.kind).toLowerCase().includes(q)&&(filter==='all'||filter==='players'&&a.kind==='player'||filter==='picks'&&a.kind==='pick'||filter==='block'&&a.block||filter===a.pos)).sort((a,b)=>a.kind!==b.kind?(a.kind==='player'?-1:1):a.kind==='pick'?a.year-b.year||a.round-b.round||a.original-b.original:sort==='salary'?((b.salary??-1)-(a.salary??-1)||a.name.localeCompare(b.name)):sort==='years'?((b.years??-1)-(a.years??-1)||a.name.localeCompare(b.name)):a.name.localeCompare(b.name));
}
function optionsHTML(i){
 const list=getOptions(i);
 if(!list.length)return '<p class="tc-empty">No matching available records.</p>';
 return list.map(a=>'<label class="tc-asset'+(!a.valid?' tc-disabled':'')+'"><input id="tc-asset-'+i+'-'+E(a.key.replace(/:/g,'-'))+'" type="checkbox" data-key="'+E(a.key)+'" data-side="'+i+'" '+(selected[i].includes(a.key)?'checked':'')+' '+(locked||!a.valid?'disabled':'')+'><span class="tc-asset-info"><strong>'+E(a.name)+'</strong><small>'+E(assetDetails(a))+'</small>'+(!a.valid?'<small class="tc-warn">'+E(a.reason)+'</small>':'')+'</span><span class="tc-asset-kind">'+E(a.kind==='pick'?'PICK':a.pos||'PLAYER')+'</span></label>').join('');
}
function teamPanel(i){
 const t=teams[i],options=(i===1&&awaitingPartner?'<option value="0" selected disabled>Choose trade partner</option>':'')+[...ctx.catalog.teamMap.values()].map(x=>'<option value="'+x.id+'" '+(x.id===t?'selected':'')+'>'+E(x.name)+'</option>').join('');
 const assets=selected[i].map(k=>ctx.catalog.assets.get(k)).filter(Boolean),players=assets.filter(a=>a.kind==='player'),picks=assets.filter(a=>a.kind==='pick');
 const opt=(values,current)=>values.map(([v,l])=>'<option value="'+E(v)+'" '+(v===current?'selected':'')+'>'+E(l)+'</option>').join('');
 return '<section class="card tc-side"><div class="tc-side-head"><label for="tc-team-'+i+'">Franchise '+(i===0?'A':'B')+' <select id="tc-team-'+i+'" '+(locked||counter?'disabled':'')+'>'+options+'</select></label><h3>'+E(teamName(t))+' sends</h3><span class="tc-count">'+players.length+' players · '+picks.length+' picks</span></div><div id="tc-selected-'+i+'" class="tc-package">'+selectedHTML(i)+'</div><div class="tc-picker"><label for="tc-search-'+i+'">Search assets <input id="tc-search-'+i+'" value="'+E(search[i])+'" placeholder="Find player or pick"></label><div class="tc-filters"><label>Asset type <select id="tc-filter-'+i+'">'+opt([['all','All assets'],['players','Players'],['QB','QB'],['RB','RB'],['WR','WR'],['TE','TE'],['picks','Draft picks'],['block','Trade block']],filters[i])+'</select></label><label>Sort players <select id="tc-sort-'+i+'">'+opt([['name','Name'],['salary','Salary'],['years','Contract length']],sorts[i])+'</select></label></div></div><div class="tc-assets" id="tc-assets-'+i+'">'+optionsHTML(i)+'</div></section>';
}
function capHTML(check){
 const body=check.results.map(r=>{
  const b=r.current,a=r.after;
  const keys={'Salary obligations':'gross','IR relief':'relief','Adjusted cap':'adjusted','Available cap':'available','Total roster':'count'};
  const compare=(k,fn=dollars)=>{const before=b?.[keys[k]],after=a?.[keys[k]],delta=int(before)&&int(after)?after-before:null,change=delta===null?'—':(delta>0?'+':'')+fn(delta);return '<tr><th scope="row">'+E(k)+'</th><td>'+E(fn(before))+'</td><td>'+E(fn(after))+'</td><td>'+E(change)+'</td></tr>'};
  const metric=(label,old,next,fn)=>'<div><small>'+E(label)+'</small><strong>'+E(fn(next))+'</strong><span class="tc-muted">Before '+E(fn(old))+'</span></div>';
  return '<section class="card tc-impact"><h3>'+E(r.name)+'</h3><div class="tc-metrics">'+metric('Cap room after trade',b?.available,a?.available,dollars)+metric('Roster after trade',b?.count,a?.count,v=>int(v)?v+' / 22':'—')+'</div><p class="'+(r.reconciled?'tc-good':'tc-warn')+'">'+(r.reconciled?'Current sheet totals reconcile':'Cap baseline needs review')+'</p><details id="tc-impact-'+E(r.team)+'"><summary>Full cap and contract breakdown</summary><div class="tc-cap-scroll"><table class="tc-cap"><thead><tr><th>Impact</th><th>Before</th><th>After</th><th>Change</th></tr></thead><tbody>'+compare('Salary obligations')+compare('IR relief')+compare('Adjusted cap')+compare('Available cap')+compare('Total roster',v=>int(v)?String(v):'—')+'</tbody></table></div><p class="tc-muted">MYCs after: '+(a?'4yr '+a.myc[4]+' / 3yr '+a.myc[3]+' / 2yr '+a.myc[2]:'—')+' · in-season overages permitted.</p></details></section>';
 }).join('');
 const list=[...check.structural,...check.issues];
 return '<div class="tc-grid">'+body+'</div><div class="tc-validation '+(check.ok?'tc-pass':'tc-review')+'" role="status"><strong>'+E(check.ok?'Projected cap and total roster checks pass':'Review required')+'</strong>'+(list.length?'<ul>'+list.map(x=>'<li>'+E(x)+'</li>').join('')+'</ul>':'')+'<p>In-season model: $350 cap, two highest eligible OUT/IR salaries, 18–22 total players including IR. ESPN roster slots, locks, pending transactions and all commissioner requirements still need confirmation.</p></div>';
}
function reviewLabel(){
 if(!imported)return '';
 const stage={draft:'Planning draft',offer:'Offer',counter:'Counteroffer',agreement:'Agreement for commissioner review',declined:'Declined offer'}[imported.stage];
 return '<div class="card tc-review-banner"><h3>'+E(stage)+' · Revision '+imported.revision+'</h3><p>'+E(imported.sender?teamName(imported.sender)+' → '+teamName(imported.recipient):'Unattributed planning draft')+' · '+E(imported.id.slice(0,8))+'</p><p class="tc-muted">Imported link is not independently authenticated. Confirm the sender through your usual league communication.</p>'+(counter?'<p class="tc-good">Editing a counteroffer. The original offer remains unchanged.</p>':'')+'</div>';
}
function actionsHTML(v){
 const me=actor(),participant=teams.includes(me),respond=locked&&imported&&['offer','counter'].includes(imported.stage)&&me===imported.recipient,stage=imported?.stage;
 const shareDraft=!locked&&v.structural.length===0;
 const offer=!locked&&participant&&v.ok&&(!counter||me===imported.recipient);
 const createResponse=respond&&v.ok&&ctx.catalog.season===imported.season;
 const disabled=x=>x?'':' disabled';
 let h='<div class="tc-actions">';
 if(!locked){
  h+='<button type="button" id="tc-draft"'+disabled(shareDraft)+'>Create planning draft</button><button type="button" class="tc-primary" id="tc-offer"'+disabled(offer)+'>'+(counter?'Create counteroffer':'Create owner offer')+'</button>';
 }else{
  if(stage==='offer'||stage==='counter')h+='<button type="button" id="tc-counter"'+disabled(respond)+'>Counteroffer</button><button type="button" class="tc-primary" id="tc-agree"'+disabled(createResponse)+'>Create agreement for commissioner</button><button type="button" id="tc-decline"'+disabled(respond)+'>Decline</button>';
  if(stage==='draft')h+='<button type="button" id="tc-edit-draft">Edit this draft</button>';
  h+='<button type="button" id="tc-reshare">Copy this proposal</button>';
  if(stage==='agreement')h+='<button type="button" class="tc-primary" id="tc-summary">Copy commissioner summary</button>';
 }
 h+='<button type="button" id="tc-refresh">Refresh league data</button></div>';
 if(!participant)h+='<p class="tc-muted">Sign in to Dynasty Elite (or connect ESPN My Team) to create an owner offer or respond as one of the two franchises. Public visitors can prepare and share planning drafts.</p>';
 else if(locked&&['offer','counter'].includes(stage)&&!respond)h+='<p class="tc-muted">The indicated recipient must open this link with their Dynasty Elite account or ESPN franchise detected to respond. The proposal link itself is not a signed acceptance.</p>';
 return h;
}
function journalHTML(){
 const entries=journal();
 if(!entries.length)return '<p class="tc-muted">No proposals saved on this browser.</p>';
 return '<div class="tc-journal">'+entries.map((x,i)=>'<div><span>'+E(x.stage)+' · '+E((x.teams||[]).map(teamName).join(' / '))+' · R'+E(x.revision)+'</span><button type="button" data-journal="'+i+'">Open</button></div>').join('')+'</div>';
}
function draw(){
 if(!root?.isConnected)return;
 defaultTeams();
 if(!ctx.catalog.teamMap.size){root.innerHTML='<p class="empty">League data is loading or unavailable. Trade proposals require roster and salary records.</p>';return}
 const v=currentCheck(),me=actor();
 const openDetails=new Set([...root.querySelectorAll('details[open][id]')].map(x=>x.id));
 const scrolls=[0,1].map(i=>$('tc-assets-'+i)?.scrollTop||0);
 const focus=document.activeElement?.id,selection=focus&&root.contains(document.activeElement)&&typeof document.activeElement.selectionStart==='number'?[document.activeElement.selectionStart,document.activeElement.selectionEnd]:null;
 root.innerHTML='<div class="tc-top"><div><h2>Trade proposals</h2><p class="tc-muted">Build a package, review its impact, then share with the other owner. Official trades stay with ESPN and the commissioner.</p></div><div class="tc-actions"><a class="tc-link" href="#trade-calculator">Trade calculator</a><button type="button" id="tc-new">New trade</button></div></div>'
 +'<details id="tc-import-panel" class="card tc-disclosure"'+(openDetails.has('tc-import-panel')?' open':'')+'><summary>Open a received proposal</summary><div class="tc-import"><label for="tc-import">Proposal link or code</label><textarea id="tc-import" rows="2" placeholder="Paste a link or FFDL135 code">'+E(importText)+'</textarea><button id="tc-open" type="button">Open proposal</button></div><p id="tc-import-error" role="status" class="tc-warn"></p></details>'
 +'<p class="tc-identity">'+E(me?(ctx.identity?'Dynasty Elite franchise: ':'Detected ESPN franchise: ')+teamName(me):'Public planning mode')+' · '+E(ctx.live?'Live sheet connected':'Snapshot / no live sheet')+'</p>'
 +reviewLabel()+'<div class="tc-stage-head"><h3>Trade package</h3><span class="tc-muted">Assets each team sends</span></div><div class="tc-grid tc-package-grid">'+teamPanel(0)+teamPanel(1)+'</div>'
 +'<label class="tc-note" for="tc-note">Offer note (optional)<textarea id="tc-note" maxlength="600" rows="2" '+(locked?'readonly':'')+'>'+E(note)+'</textarea></label>'
 +'<div class="tc-stage-head"><h3>Projected trade impact</h3><span class="tc-muted">After exchange</span></div>'+capHTML(v)+'<section class="card tc-action-panel"><h3>'+(locked?'Proposal response':'Create proposal')+'</h3>'+actionsHTML(v)+'</section>'
 +'<p id="tc-message" role="status" class="tc-message">'+E(message)+'</p>'
 +(shareValue?'<section class="card"><label for="tc-copy-output">Shareable proposal link</label><textarea id="tc-copy-output" rows="3" readonly>'+E(shareValue)+'</textarea><button type="button" id="tc-copy">Copy link</button><details><summary>Proposal code</summary><textarea id="tc-code-output" rows="3" readonly>'+E('FFDL135:'+shareValue.split('#trade-proposal/')[1])+'</textarea><button type="button" id="tc-copy-code">Copy code</button></details>'+(shareText?'<label for="tc-summary-output">Shareable trade summary</label><textarea id="tc-summary-output" rows="6" readonly>'+E(shareText)+'</textarea><button type="button" id="tc-copy-summary">Copy summary</button>':'')+'</section>':'')
 +'<details id="tc-local-panel" class="card tc-local"'+(openDetails.has('tc-local-panel')?' open':'')+'><summary>Proposals saved on this browser</summary><p class="tc-muted">No shared inbox. Opening or copying a proposal does not notify the other owner.</p>'+journalHTML()+'</details>';
 bind(v);
 for(const id of openDetails)if($(id))$(id).open=true;
 for(let i=0;i<2;i++)if($('tc-assets-'+i))$('tc-assets-'+i).scrollTop=scrolls[i];
 if(focus&&$(focus)){ $(focus).focus({preventScroll:true});if(selection)try{$(focus).setSelectionRange(...selection)}catch{}}
}
function publishStatus(s){message=s;if($('tc-message'))$('tc-message').textContent=s}
async function copyText(value,field){
 try{await navigator.clipboard.writeText(value);publishStatus('Copied. Send it to the intended owner or commissioner through your normal league messaging.')}
 catch{const el=$(field);if(el){el.focus();el.select()}publishStatus('Clipboard unavailable. Select and copy the displayed text manually.')}
}
function reset(){
 awaitingPartner=false;pendingStart=null;
 imported=null;locked=false;counter=false;manualTeams=false;importText='';selected=[[],[]];search=['',''];filters=['all','all'];sorts=['name','name'];note='';message='';shareValue='';shareText='';teams=[0,0];
 if(location.hash!=='#trade-center')history.replaceState(null,'','#trade-center');lastHash=location.hash;draw()
}
function openProposal(p,changeHash=true){
 awaitingPartner=false;pendingStart=null;
 validate(p);if(ctx.catalog.teamMap.size&&p.season!==ctx.catalog.season)throw Error('This proposal belongs to a different season.');imported=p;
 importText='';teams=p.sides.map(s=>s.team);selected=p.sides.map(s=>s.assets.map(a=>a.key));note=p.note;search=['',''];filters=['all','all'];sorts=['name','name'];locked=true;counter=false;manualTeams=true;message='';shareValue='';shareText='';
 if(changeHash)history.replaceState(null,'','#trade-proposal/'+encode(p));
 lastHash=location.hash;remember(p);draw()
}
function make(stage){
 const v=currentCheck(),me=actor(),respond=locked&&imported&&['offer','counter'].includes(imported.stage)&&me===imported.recipient;
 if(stage==='agreement'&&(!respond||!v.ok||imported.season!==ctx.catalog.season))return publishStatus('Agreement requires the indicated recipient and current compliance checks.');
 if(stage==='declined'&&!respond)return publishStatus('Only the indicated recipient can create a decline response.');
 if(stage==='offer'&&(!v.ok||!teams.includes(me)||locked||(counter&&me!==imported.recipient)))return publishStatus('Resolve validation issues and connect a participating franchise first.');
 if(stage==='draft'&&(locked||v.structural.length))return publishStatus('Select currently owned, valid assets on both sides.');
 const finalStage=stage==='offer'&&counter?'counter':stage;
 const prior=((stage==='offer'&&counter)||stage==='agreement'||stage==='declined')?imported:null;
 const sides=(stage==='agreement'||stage==='declined')?imported.sides:teams.map((t,i)=>({team:t,assets:v.out[i].map(snapshot)}));
 const p={v:1,league:LEAGUE,season:ctx.catalog.season,id:crypto.randomUUID(),stage:finalStage,revision:prior?prior.revision+(finalStage==='counter'?1:0):1,parent:prior?.id||null,sender:stage==='draft'?null:me,recipient:stage==='draft'?null:teams.find(t=>t!==me),created:new Date().toISOString(),source:String(ctx.data?.sourceUpdated||'').slice(0,100),sides,note};
 try{validate(p);if(encode(p).length>24000)throw Error('The proposal is too large to share. Reduce the number of assets or note length.');remember(p);shareValue=link(p);shareText=proposalSummary(p);
  if(stage!=='draft'){imported=p;locked=true;counter=false;manualTeams=true;history.replaceState(null,'','#trade-proposal/'+encode(p));lastHash=location.hash}
  message=stage==='agreement'?'Agreement prepared for commissioner review. Send the summary; both owners must confirm independently.':stage==='declined'?'Decline prepared. Send the link to the offer sender.':'Proposal prepared. Send the link to the other owner; it has not been sent automatically.';
  draw();
 }catch(e){publishStatus(e.message)}
}
function bind(v){
 for(let i=0;i<2;i++){
  $('tc-team-'+i).onchange=e=>{const value=Number(e.target.value);if(value===teams[1-i]){publishStatus('Select two different franchises.');draw();return}teams[i]=value;selected[i]=[];if(i===1)awaitingPartner=false;manualTeams=true;shareValue='';shareText='';draw()};
  const updateOptions=()=>{$('tc-assets-'+i).innerHTML=optionsHTML(i);$('tc-assets-'+i).scrollTop=0;bindAssets()};
  $('tc-search-'+i).oninput=e=>{search[i]=e.target.value;updateOptions()};
  $('tc-filter-'+i).onchange=e=>{filters[i]=e.target.value;updateOptions()};
  $('tc-sort-'+i).onchange=e=>{sorts[i]=e.target.value;updateOptions()};
 }
 bindAssets();
 $('tc-note').oninput=e=>{note=e.target.value;if(shareValue){shareValue='';shareText='';draw()}};
 $('tc-import').oninput=e=>{importText=e.target.value};
 $('tc-new').onclick=reset;
 $('tc-open').onclick=()=>{try{openProposal(decode($('tc-import').value))}catch(e){publishStatus(e.message);if($('tc-import-error'))$('tc-import-error').textContent=e.message}};
 if($('tc-draft'))$('tc-draft').onclick=()=>make('draft');
 if($('tc-offer'))$('tc-offer').onclick=()=>make('offer');
 if($('tc-counter'))$('tc-counter').onclick=()=>{locked=false;counter=true;message='';shareValue='';shareText='';draw()};
 if($('tc-agree'))$('tc-agree').onclick=()=>make('agreement');
 if($('tc-decline'))$('tc-decline').onclick=()=>make('declined');
 if($('tc-edit-draft'))$('tc-edit-draft').onclick=()=>{imported=null;locked=false;counter=false;manualTeams=true;draw()};
 if($('tc-reshare'))$('tc-reshare').onclick=()=>{shareValue=link(imported);shareText=proposalSummary(imported);draw();void copyText(shareValue,'tc-copy-output')};
 if($('tc-summary'))$('tc-summary').onclick=()=>{shareValue=link(imported);shareText=proposalSummary(imported);draw();void copyText(shareText,'tc-summary-output')};
 if($('tc-copy'))$('tc-copy').onclick=()=>copyText(shareValue,'tc-copy-output');
 if($('tc-copy-code'))$('tc-copy-code').onclick=()=>copyText('FFDL135:'+shareValue.split('#trade-proposal/')[1],'tc-code-output');
 if($('tc-copy-summary'))$('tc-copy-summary').onclick=()=>copyText(shareText,'tc-summary-output');
 $('tc-refresh').onclick=()=>{publishStatus('Refreshing league data…');Promise.resolve(ctx.refresh?.()).then(()=>publishStatus('League data refresh completed. Review current validation above.')).catch(()=>publishStatus('Refresh failed. Recheck the league connection.'));ctx.recheck?.()};
 const entries=journal();for(const b of root.querySelectorAll('[data-journal]'))b.onclick=()=>{try{openProposal(decode(entries[Number(b.dataset.journal)].code))}catch(e){publishStatus(e.message)}};
}
function bindAssets(){
 for(const b of root.querySelectorAll('[data-key]'))b.onchange=()=>{if(locked)return;const i=Number(b.dataset.side),key=b.dataset.key;if(b.checked&&!selected[i].includes(key)){if(selected[i].length>=48){publishStatus('Maximum 48 assets per franchise.');draw();return}selected[i].push(key);manualTeams=true}else selected[i]=selected[i].filter(k=>k!==key);shareValue='';shareText='';draw()};
 for(const b of root.querySelectorAll('[data-remove]'))b.onclick=()=>{if(locked)return;const i=Number(b.dataset.side);selected[i]=selected[i].filter(k=>k!==b.dataset.remove);shareValue='';shareText='';draw()};
}
function queuePlayer(data,mine,id){
 const a=profileStart(data,mine,id);if(!a)return false;
 if((selected.some(x=>x.length)||imported||note)&&!window.confirm('Start a new trade for '+a.name+'? This replaces the current open trade draft; saved proposals are kept.'))return false;
 pendingStart={...a,id:String(id)};return true;
}
function applyPlayerStart(context){
 if(!pendingStart)return;
 const p=pendingStart;pendingStart=null;
 const a=profileStart(context.data,context.myFranchise,p.id);
 if(!a||a.mine!==p.mine||a.owner!==p.owner){message='Player ownership changed; select the player again from research.';return}
 imported=null;locked=false;counter=false;manualTeams=true;importText='';search=['',''];filters=['all','all'];sorts=['name','name'];note='';shareValue='';shareText='';
 awaitingPartner=a.owner===a.mine;
 teams=[a.mine,awaitingPartner?0:a.owner];
 selected=awaitingPartner?[[a.key],[]]:[[],[a.key]];
 message=awaitingPartner?'Selected '+a.name+'. Choose the franchise you want to trade with.':'Selected '+a.name+' on the opposing franchise. Add assets from your team.';
}
function mount(el,context){
 root=el;ctx={...context,catalog:buildCatalog(context.data)};
 const hash=location.hash;
 if(hash==='#trade-center'&&pendingStart){applyPlayerStart(context);lastHash=hash;draw();return}
 if(hash.startsWith('#trade-proposal/')&&hash!==lastHash){
  try{const p=decode(hash);if(!ctx.catalog.teamMap.size){draw();return}openProposal(p,false);return}catch(e){message=e.message;lastHash=hash}
 }
 lastHash=hash;draw();
}
window.FFDLTrade={mount,profileStart,queuePlayer,tests:{buildCatalog,totals,check,encode,decode,validate,snapshot}};
})();
