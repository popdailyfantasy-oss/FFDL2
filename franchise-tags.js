(function(root){
'use strict';
const normalize=x=>String(x??'').trim().toUpperCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ');
const tagged=x=>['TAGGED','FRANCHISE TAG','FRANCHISE TAGGED'].includes(normalize(x));
const negative=x=>['NOT TAGGED','NO','NONE'].includes(normalize(x));
const eventAward=x=>['FRANCHISE TAG','FRANCHISE TAG AWARD','FRANCHISE TAG AWARDED','APPROVED FRANCHISE TAG','FRANCHISE TAG SIGNING','FRANCHISE TAGGED'].includes(normalize(x));
function yearOf(x){
 const s=String(x??'').trim(),iso=s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/),us=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:$|[T ])/);
 if(!iso&&!us)return null;
 const [y,m,d]=(iso?iso.slice(1):[us[3],us[1],us[2]]).map(Number),t=new Date(Date.UTC(y,m-1,d));
 return y>=1900&&y<=2099&&t.getUTCFullYear()===y&&t.getUTCMonth()===m-1&&t.getUTCDate()===d?y:null;
}
// Commissioner-supplied archive; 2023 contract terms were not provided.
const archive={
 2023:[['Justin Jefferson'],['Derrick Henry'],['Jalen Hurts'],['Josh Jacobs'],['George Kittle']],
 2024:[['David Njoku',1,23.3],['Sam LaPorta',1,23.3],['CeeDee Lamb',1,43.6],['Trey McBride',1,23.3],['Justin Herbert',1,43.4]],
 2025:[["Ja'Marr Chase",1,45.6],['Lamar Jackson',1,42]],
 2026:[['Lamar Jackson',1,38],['AJ Brown',1,46],['James Cook',1,41.6]]
};
function collect(feed,stored){
 let current=[],unknown=0,source=null;
 if(stored?.available===true&&stored.teams?.length===12&&stored.teams.every(t=>Array.isArray(t.players))&&stored.teams.every(t=>t.players.every(p=>tagged(p.tag)||negative(p.tag)))){
  source='Published independent roster · release '+stored.releaseId;
  for(const t of stored.teams)for(const p of t.players)if(tagged(p.tag))current.push({name:p.name,franchise:t.name,position:p.position,salary:p.salary,years:p.years});
 }else if(Array.isArray(feed?.players)&&feed?.teams?.length===12){
  source='Contract feed · '+(feed.sourceUpdated||'source time unavailable');
  for(const r of feed.players)if(r[9]==='ACTIVE'){
   if(tagged(r[7]))current.push({name:r[2],franchise:feed.teams.find(t=>Number(t[0])===Number(r[1]))?.[1]||'Unknown franchise',position:r[3],salary:r[5],years:r[4]});
   else if(!negative(r[7]))unknown++;
  }
 }
 current.sort((a,b)=>String(a.franchise).localeCompare(String(b.franchise))||String(a.name).localeCompare(String(b.name)));
 const history=Object.entries(archive).flatMap(([year,rows])=>rows.map(([name,years,salary])=>({year:Number(year),name,years:years??null,salary:salary??null,date:null,source:"commissioner"}))),seen=new Set();
 for(const r of Array.isArray(feed?.events)?feed.events:[]){
  if(!Array.isArray(r)||!eventAward(r[3])||!r[2])continue;
  const year=yearOf(r[0]);if(year==null||Object.hasOwn(archive,year))continue;
  // The recorded destination is the recipient for an award; never infer the
  // historical franchise from the player's current roster.
  const fid=Number(r[5]),franchise=Number.isInteger(fid)&&fid>=1&&fid<=12?'Franchise '+fid:'Not recorded';
  const key=JSON.stringify([year,r[0],r[2],fid,r[6]]);if(seen.has(key))continue;seen.add(key);
  history.push({year,date:String(r[0]),name:r[2],franchise,salary:r[6],years:null,source:"event"});
 }
 history.sort((a,b)=>b.year-a.year);
 return {current,unknown,source,history,historyAvailable:Array.isArray(feed?.events)};
}
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=String(txt);if(cls)n.className=cls;return n};
function table(headers,rows){
 const wrap=el('div',null,'scroll');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',headers.join(', '));const t=el('table'),head=el('thead'),hr=el('tr'),body=el('tbody');
 for(const h of headers){const th=el('th',h);th.scope='col';hr.append(th)}head.append(hr);t.append(head);
 for(const row of rows){const tr=el('tr');for(const val of row)tr.append(el('td',val??'—'));body.append(tr)}t.append(body);wrap.append(t);return wrap;
}
const salary=x=>x!==null&&x!==''&&x!==undefined&&Number.isFinite(Number(x))?'$'+Number(x).toFixed(2):'—';
let selected=null;
function render(n,feed,stored){
 const x=collect(feed,stored),cur=el('section',null,'card de-tag-section'),hist=el('section',null,'card de-tag-section');
 cur.append(el('h3','Current franchise tags'),el('p',x.source||'Contract data unavailable.','muted'));
 if(x.unknown)cur.append(el('p',x.unknown+' active contracts have unrecognized tag status; list may be incomplete.','warn'));
 if(x.current.length)cur.append(table(['Player','Franchise','Pos','Salary','Years remaining'],x.current.map(p=>[p.name,p.franchise,p.position,salary(p.salary),p.years])));
 else cur.append(el('p',!x.source?'Current tags cannot be verified.':x.unknown?'No confirmed tags in the available records.':'No active franchise tags reported by this source.','muted'));
 hist.append(el('h3','Franchise tag history'),el('p','2023–2026 commissioner-supplied history. Other years appear when explicit, dated tag awards are recorded. Unreported contract terms are not inferred.','muted'));
 const years=[...new Set(x.history.map(r=>r.year))],results=el('div');
 if(years.length){
  const label=el('label','Award year '),select=el('select');select.setAttribute('aria-label','Franchise tag award year');
  for(const y of years){const o=el('option',y);o.value=String(y);select.append(o)}
  if(!years.includes(selected))selected=years[0];select.value=String(selected);label.append(select);hist.append(label);
  const show=()=>{const rows=x.history.filter(r=>r.year===selected);results.replaceChildren(selected===2023?table(['Player'],rows.map(r=>[r.name])):table(['Player','Contract length','Value'],rows.map(r=>[r.name,r.years==null?'—':r.years+' yr',salary(r.salary)])))};
  select.onchange=()=>{selected=Number(select.value);show()};show();hist.append(results);
 }else hist.append(el('p',x.historyAvailable?'No dated franchise-tag awards are present in the available event feed. Historical years need verified records before they can be displayed.':'Historical contract events unavailable.','muted'));
 n.replaceChildren(el('h2','Franchise Tags'),cur,hist);
}
const api={tagged,collect,yearOf,render};if(typeof module==='object'&&module.exports)module.exports=api;else root.DEFranchiseTags=api;
})(typeof window==='undefined'?globalThis:window);
