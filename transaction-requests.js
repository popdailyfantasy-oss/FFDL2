(function(root){
'use strict';
const validId=x=>Number.isSafeInteger(x)&&x>0&&x<=999999999999;
const droppable=p=>p?.years===1&&['NOT TAGGED','NOT_TAGGED','NO','NONE'].includes(String(p.tag||'').trim().toUpperCase());
const money=x=>typeof x==='number'&&Number.isFinite(x)?'$'+x.toFixed(2):'—';
const capLabel=x=>!Number.isFinite(x)?'Unavailable':x<0?money(-x)+' over cap':money(x)+' available';
const acceptable=(v,kind)=>v?.rosterCompliant===true&&(kind==='drop'||v?.capCompliant===true)&&Number.isFinite(v.capAtBid)&&(kind==='drop'||v.capAtBid>=0);
const date=x=>x&&Number.isFinite(Date.parse(x))?new Date(x).toLocaleString('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'})+' ET':'—';
function payload(release,form){
 const ds=Array.isArray(form.drops)?form.drops.map(Number):form.drop?[Number(form.drop)]:[];
 if(!validId(release)||ds.length>22||ds.some(x=>!validId(x))||new Set(ds).size!==ds.length)return null;
 if(form.kind==='drop')return ds.length!==1?null:{p_release:release,p_kind:'drop',p_target:null,p_name:null,p_pos:null,p_bid:null,p_drops:ds};
 if(form.kind!=='waiver')return null;
 const target=Number(form.id),bid=Number(form.bid),name=String(form.name||'').trim();
 if(!validId(target)||!name||name.length>100||!['QB','RB','WR','TE'].includes(form.pos)||!Number.isInteger(bid)||bid<1||bid>350)return null;
 return {p_release:release,p_kind:'waiver',p_target:target,p_name:name,p_pos:form.pos,p_bid:bid,p_drops:ds};
}
if(typeof module==='object'&&module.exports){module.exports={droppable,payload,date};return}
const $=id=>document.getElementById(id),el=(tag,t,cls)=>{const n=document.createElement(tag);if(t!=null)n.textContent=String(t);if(cls)n.className=cls;return n};
const option=(v,t)=>{let n=el('option',t);n.value=String(v);return n};
const btn=(t,fn,disabled=false)=>{const n=el('button',t);n.type='button';n.onclick=fn;n.disabled=disabled;return n};
let api=null,identity=null,state=null,pending=false,epoch=0,form={kind:'drop',drop:'',name:'',id:'',pos:'QB',bid:''},preview=null,notice='',error=false,last=0;
const canUse=()=>identity&&['owner','commissioner'].includes(identity.role);
const node=()=>$('de-transaction-requests');
let quick=null,claimNotice='',centerFlight=null,playerCheckedAt=0,dropMode=false,manualOpen=false;
const ownRequest=p=>state?.requests?.find(r=>r.kind==='waiver'&&r.status==='pending'&&r.franchise_id===identity?.franchiseId&&String(r.target_player_id)===String(p));
const isPending=id=>!!ownRequest(id);
const dropNames=r=>Array.isArray(r.preview?.dropNames)?r.preview.dropNames.join(', '):r.preview?.dropName||'';
const rankGroups=(requests,fid)=>{const m=new Map();for(const r of requests||[])if(r.kind==='waiver'&&r.status==='pending'&&r.franchise_id===fid&&r.waiver_window_at){if(!m.has(r.waiver_window_at))m.set(r.waiver_window_at,[]);m.get(r.waiver_window_at).push(r)}return [...m].sort((a,b)=>Date.parse(a[0])-Date.parse(b[0])).map(([w,rs])=>[w,rs.sort((a,b)=>(a.claim_priority??Infinity)-(b.claim_priority??Infinity)||a.request_id-b.request_id)])};
const claimStatus=()=>claimNotice;
function changes(){if(root.dispatchEvent)root.dispatchEvent(new Event('de-claims-changed'))}
function centerRead(){if(centerFlight?.epoch===epoch)return centerFlight.promise;const item={epoch,promise:null};item.promise=Promise.resolve().then(()=>api.center()).finally(()=>{if(centerFlight===item)centerFlight=null});centerFlight=item;return item.promise}
function adopt(x){if(!x||!Array.isArray(x.requests)||!validId(x.releaseId))throw Error('Unexpected request service response');if(state?.releaseId!==x.releaseId)preview=null;state=x;last=Date.now();changes()}
function showMessage(s,bad=false){notice=s;error=bad;render()}
function resetPreview(){preview=null;notice=''}
function connect(bridge){api=bridge;mount()}
root.addEventListener('de-account-change',e=>{epoch++;closeQuick(true);claimNotice='';centerFlight=null;playerCheckedAt=0;dropMode=false;manualOpen=false;identity=e.detail||null;state=null;preview=null;pending=false;last=0;notice='';form={kind:'drop',drop:'',name:'',id:'',pos:'QB',bid:''};changes();mount()});
function openDrop(id){if(!canUse())return;dropMode=true;form={kind:'drop',drop:String(id),name:'',id:'',pos:'QB',bid:''};resetPreview();root.location.hash='#transaction-requests';mount()}

function field(label,node){let x=el('label',label,'de-tx-field');x.append(node);return x}
function input(key,type,other={}){const n=el('input');n.type=type;n.value=form[key]||'';Object.assign(n,other);n.disabled=pending;n.oninput=()=>{form[key]=n.value;resetPreview();const p=$('de-tx-preview');if(p)p.replaceChildren();const m=$('de-tx-message');if(m)m.textContent=''};return n}
function select(key,options){let n=el('select');for(const [v,t] of options)n.append(option(v,t));n.value=form[key]||'';n.disabled=pending;n.onchange=()=>{form[key]=n.value;resetPreview();render()};return n}
function render(){
 const n=node();if(!n)return;
 if(!canUse()||!api){n.replaceChildren(el('p','Sign in with an active Dynasty Elite owner or commissioner account to use transaction requests.','muted'));return}
 const head=el('section',null,'card'),top=el('div',null,'section-top');top.append(el('h3','Transaction rehearsal'),btn('Refresh requests',()=>load(true),pending));head.append(top,el('p','Prepare and review roster requests here. Nothing is submitted to ESPN or changes official rosters, contracts or waiver priority.','muted'));
 if(state?.nextWaiverAt)head.append(el('p','Next waiver window: '+date(state.nextWaiverAt)+' · daily at 11 AM ET, except Tuesday.','de-tx-window'));
 const msg=el('p',notice,error?'de-inline-error':'de-inline-success');msg.id='de-tx-message';msg.setAttribute('role','status');head.append(msg);
 if(!state){n.replaceChildren(head,el('p',pending?'Loading verified roster and requests…':'Transaction service unavailable. Refresh requests to retry.','muted'));return}
 const parts=[head];
 const groups=rankGroups(state.requests,identity.franchiseId);
 if(groups.length){
  const priorities=el('section',null,'card');priorities.append(el('h3','My waiver priorities'),el('p','Move claims up or down to set the order you prefer. New claims are added to the bottom of their waiver window. This is your own claim order. League-wide rolling priority is separate.','muted'));
  for(const [window,rs] of groups){
   const group=el('div',null,'de-priority-group');const closed=Date.parse(window)<=Date.now();group.append(el('h4',date(window)+(closed?' · window passed':'')));
   rs.forEach((r,i)=>{
    const row=el('div',null,'de-priority-row'),rank=el('strong',String(i+1),'de-priority-rank'),body=el('div',null,'de-priority-player'),actions=el('div',null,'de-priority-actions');
    body.append(el('strong',r.target_name+' · '+money(r.bid)));if(dropNames(r))body.append(el('small','Drop: '+dropNames(r),'muted'));
    if(r.preview?.capAtBid!=null)body.append(el('small','Estimated cap: '+money(r.preview.capAtBid),'muted'));
    const up=btn('↑',()=>reorder(window,rs,i,i-1),pending||closed||i===0),down=btn('↓',()=>reorder(window,rs,i,i+1),pending||closed||i===rs.length-1);
    up.setAttribute('aria-label','Move '+r.target_name+' up');down.setAttribute('aria-label','Move '+r.target_name+' down');actions.append(up,down,btn('Cancel',()=>resolve(r,'cancelled'),pending));
    if(state.commissioner)actions.append(btn('Mark reviewed',()=>resolve(r,'reviewed'),pending),btn('Decline',()=>resolve(r,'declined'),pending));
    row.append(rank,body,actions);group.append(row);
   });priorities.append(group);
  }parts.push(priorities);
 }
 if(state.roster&&state.franchiseId===identity.franchiseId&&(state.commissioner||dropMode)){
  const box=el('section',null,'card'),f=el('div',null,'de-tx-form');box.append(el('h3','New request'),el('p','Single-request estimate from release #'+state.releaseId+'. Other pending bids do not reserve cap or roster spots.','muted'));
  f.append(field('Request type',select('kind',[['drop','Drop player'],['waiver','Waiver claim']])));
  if(form.kind==='waiver'){
   f.append(field('Player name',input('name','text',{maxLength:100})),field('ESPN player ID',input('id','number',{min:1,step:1,max:999999999999})),field('Position',select('pos',['QB','RB','WR','TE'].map(x=>[x,x]))),field('Bid ($)',input('bid','number',{min:1,max:350,step:1})));
   box.append(el('p','Choose a player from Players for prefilled details, or enter a test player manually. Availability and positional veteran minimum are not verified here.','muted'));
  }
  const choices=(state.roster.players||[]).filter(droppable).map(p=>[String(p.id),p.name+' · '+money(p.salary)]);
  if(form.drop&&!choices.some(x=>x[0]===form.drop))form.drop='';
  f.append(field(form.kind==='drop'?'Player to drop':'Conditional drop (only if claim succeeds)',select('drop',[['',form.kind==='drop'?'Select player':'None'],...choices])));
  box.append(f,btn('Preview request',getPreview,pending));
  const pv=el('div');pv.id='de-tx-preview';
  if(preview){
   const v=preview.data,metrics=el('div',null,'de-tx-metrics');
   for(const [l,val] of [['Current available cap',capLabel(v.capBefore)],['Estimated cap after move',capLabel(v.capAtBid)],['Roster size',v.rosterBefore+' → '+v.rosterAfter],['Salary removed',money(v.dropSalary)],['IR relief lost',money(v.dropRelief)]]){const item=el('div',null,'de-tx-metric');item.append(el('small',l),el('strong',val));metrics.append(item)}
   pv.append(metrics,el('p','Estimate assumes bid is the salary, with no additional IR relief. Game-time lock, veteran minimum, eligibility for the waiver period and other pending requests still require verification.','muted'));
   if(v.waiverWindowAt)pv.append(el('p','Requested waiver window: '+date(v.waiverWindowAt)));
   if(!acceptable(v,form.kind))pv.append(el('p',v.rosterCompliant!==true?'Roster size is outside the permitted range. Correct the selected drops.':'Claim is '+capLabel(v.capAtBid)+'. Lower the bid or select eligible drops.','de-inline-error'));
   pv.append(btn('Submit rehearsal request',submit,pending||!acceptable(v,form.kind)));
  }
  box.append(pv);if(dropMode)parts.push(box);else{const detail=el('details',null,'card');detail.open=manualOpen||!!preview;detail.ontoggle=()=>{manualOpen=detail.open};detail.append(el('summary','Manual rehearsal tools (commissioner)'),box);parts.push(detail)}
 }
 const hist=el('section',null,'card');hist.append(el('h3',state.commissioner?'Commissioner request queue':'My requests'),el('p',state.commissioner?'Review or decline requests from all franchises. Review is optional and does not award or execute claims. Automated settlement is not active yet.':'Only your franchise and the commissioner can see your requests.','muted'));
 const history=state.requests.filter(r=>!(r.kind==='waiver'&&r.status==='pending'&&r.franchise_id===identity.franchiseId));
 if(!history.length)hist.append(el('p','No requests yet.','muted'));
 else for(const r of history){
  const item=el('article',null,'de-tx-request'),row=el('div',null,'section-top'), title=el('strong',r.kind==='drop'?'Drop '+(r.preview?.dropName||'player'):'Waiver: '+r.target_name+' · '+money(r.bid));row.append(title,el('span',r.status==='reviewed'?'Reviewed · not executed':r.status,'de-tx-status'));item.append(row,el('p',r.franchise_name+' · #'+r.request_id+' · Submitted '+date(r.created_at),'muted'));
  if(r.status!=='pending'&&!r.resolved_at)item.append(el('p','Resolution time unavailable; refresh requests for the recorded time.','muted'));
  if(r.resolved_at)item.append(el('p',(r.status==='cancelled'?'Cancelled':r.status==='declined'?'Declined':'Resolved')+' '+date(r.resolved_at),'muted'));
  if(r.status==='pending'&&r.waiver_window_at&&Date.parse(r.waiver_window_at)<=Date.now())item.append(el('p','Waiver window passed · awaiting rehearsal settlement (not awarded automatically).','muted'));
  if(r.waiver_window_at)item.append(el('p','Waiver window: '+date(r.waiver_window_at),'muted'));
  if(r.kind==='waiver'&&dropNames(r))item.append(el('p','Conditional drops: '+dropNames(r)));
  if(r.kind==='waiver'&&r.status==='pending'&&r.claim_priority!=null)item.append(el('p','Owner priority: '+r.claim_priority,'muted'));
  if(r.review_note)item.append(el('p',r.review_note));
  const actions=el('div',null,'de-inline-actions');
  if(r.status==='pending'){
   if(r.franchise_id===identity.franchiseId)actions.append(btn('Cancel request',()=>resolve(r,'cancelled'),pending));
   if(state.commissioner)actions.append(btn('Mark reviewed',()=>resolve(r,'reviewed'),pending),btn('Decline',()=>resolve(r,'declined'),pending));
  }
  item.append(actions);hist.append(item);
 }
 parts.push(hist);n.replaceChildren(...parts);
}
const err=e=>String(e?.message||'Request unavailable; refresh to retry.').slice(0,220);
async function load(force=false){
 if(!node()||!api||!canUse()||pending)return;
 if(!force&&state&&Date.now()-last<30000){render();return}
 if(root.DEAuthGuard?.remaining()>0){showMessage(root.DEAuthGuard.message(),true);return}
 pending=true;const tick=epoch;render();
 try{const r=await centerRead();if(tick!==epoch)return;if(r.error)throw r.error;adopt(r.data);notice='';error=false}
 catch(e){if(tick===epoch){notice=err(e);error=true}}
 finally{if(tick===epoch){pending=false;render()}}
}
function mount(){if(!node()){void syncPlayerClaims();return}render();void load()}
async function syncPlayerClaims(){if(!$('de-quick-claim-status')||!api||!canUse()||root.DEAuthGuard?.remaining()>0||Date.now()-playerCheckedAt<60000||state&&Date.now()-last<60000)return;playerCheckedAt=Date.now();const tick=epoch;try{const r=await centerRead();if(tick===epoch&&!r.error)adopt(r.data)}catch{}}
async function run(fn){if(pending||!api||!canUse())return;if(root.DEAuthGuard?.remaining()>0){showMessage(root.DEAuthGuard.message(),true);return}const tick=epoch;pending=true;render();try{await fn(tick)}catch(e){if(tick===epoch)showMessage(err(e),true)}finally{if(tick===epoch){pending=false;render()}}}
function getPreview(){
 const a=payload(state?.releaseId,form);if(!a){showMessage('Complete the required player and bid fields.',true);return}
 preview=null;void run(async tick=>{const r=await api.preview(a);if(tick!==epoch)return;if(r.error)throw r.error;if(r.data?.releaseId!==a.p_release)throw Error('Roster changed; refresh');preview={args:a,data:r.data};notice='Review this estimate before submitting.';error=false});
}
function submit(){
 if(!preview||!acceptable(preview.data,preview.args.p_kind)||!root.confirm('Submit this rehearsal request? No official roster change or waiver award will occur.'))return;
 const a={...preview.args,p_window:preview.data.waiverWindowAt||null};
 void run(async tick=>{const r=await api.submit(a);if(tick!==epoch)return;if(r.error)throw r.error;preview=null;form={kind:'drop',drop:'',name:'',id:'',pos:'QB',bid:''};dropMode=false;last=0;notice='Request submitted. Refresh requests to see the latest queue.';error=false;const fresh=await centerRead();if(tick===epoch&&!fresh.error&&Array.isArray(fresh.data?.requests)){adopt(fresh.data)}});
}
function reorder(window,rs,from,to){
 if(to<0||to>=rs.length||from===to||Date.parse(window)<=Date.now())return;
 const expected=rs.map(r=>r.request_id),order=[...expected];[order[from],order[to]]=[order[to],order[from]];
 void run(async tick=>{const r=await api.reorder({p_window:window,p_expected:expected,p_order:order});if(tick!==epoch)return;if(r.error)throw r.error;if(JSON.stringify(r.data?.order)!==JSON.stringify(order))throw Error('Order outcome uncertain. Refresh requests.');state.requests=state.requests.map(x=>order.includes(x.request_id)?{...x,claim_priority:order.indexOf(x.request_id)+1}:x);last=0;notice='Waiver priorities saved.';error=false;changes()});
}
function resolve(r,action){
 if(!root.confirm(action==='cancelled'?'Cancel this pending request?':action==='reviewed'?'Mark reviewed? This does not award or execute the transaction.':'Decline this rehearsal request?'))return;
 let note='';if(action!=='cancelled'){const n=root.prompt('Optional review note (500 characters max)','');if(n===null)return;note=n.slice(0,500)}
 void run(async tick=>{const v=await api.resolve({p_id:r.request_id,p_action:action,p_note:note});if(tick!==epoch)return;if(v.error)throw v.error;last=0;notice='Request '+action+'. No official roster change.';error=false;const fresh=await centerRead();if(tick===epoch&&!fresh.error&&Array.isArray(fresh.data?.requests)){adopt(fresh.data)}});
}
// One compact claim dialog. All validation runs in the new V17.9 RPCs.
function closeQuick(force=false){
 const q=quick;if(!q||q.saving&&!force)return;
 quick=null;clearTimeout(q.timer);if(q.dialog.open)q.dialog.close();q.dialog.remove();
 if(!force){if(q.trigger?.isConnected)q.trigger.focus();else document.querySelector?.('[data-claim-id="'+Number(q.p.id)+'"]')?.focus()}
}
const activeQuick=q=>quick===q&&q.accountEpoch===epoch&&canUse();
function openClaim(p,trigger){
 if(!api||!canUse()||!identity.franchiseId||!p?.available||!validId(Number(p.id))||!['QB','RB','WR','TE'].includes(p.pos)||typeof p.name!=='string')return;
 if(quick)return;
 const dialog=el('dialog',null,'de-claim-dialog'),head=el('div',null,'de-claim-head'),heading=el('h2','Add '+p.name),close=btn('×',()=>closeQuick());heading.id='de-claim-title';close.setAttribute('aria-label','Close add player');
 dialog.setAttribute('aria-labelledby','de-claim-title');head.append(heading,close);
 const content=el('div',null,'de-claim-content');dialog.append(head,el('p',p.pos+' · Waiver claim','muted'),content);document.body.append(dialog);
 const q={dialog,content,trigger,p,accountEpoch:epoch,serial:0,checking:false,needs:false,saving:false,timer:null,verified:null,release:null};
 quick=q;dialog.addEventListener('cancel',e=>{e.preventDefault();closeQuick()});dialog.addEventListener('close',()=>{if(quick===q)closeQuick(true)});
 dialog.showModal();void loadQuick(q);
}
async function loadQuick(q){
 if(!activeQuick(q)||q.saving)return;
 const previousBid=q.bid?.value||'',previousDrops=selectedDrops(q);clearTimeout(q.timer);q.serial++;q.verified=null;
 q.content.replaceChildren(el('p','Checking your roster and waiver window…','muted'));
 if(root.DEAuthGuard?.remaining()>0){q.content.replaceChildren(el('p',root.DEAuthGuard.message(),'de-inline-error'),btn('Retry',()=>loadQuick(q)));return}
 try{
  const res=await centerRead();if(!activeQuick(q))return;if(res.error)throw res.error;
  adopt(res.data);
  if(state.franchiseId!==identity.franchiseId||!Array.isArray(state.roster?.players))throw Error('Your verified roster is unavailable.');
  q.release=state.releaseId;q.window=state.nextWaiverAt;q.roster=state.roster;q.capAvailable=state.capAvailable;
  const existing=ownRequest(q.p.id);
  if(existing){
   q.content.replaceChildren(el('p','You already have a pending claim for this player.','de-tx-window'),el('p','Bid: '+money(existing.bid)+' · '+date(existing.waiver_window_at)),...(dropNames(existing)?[el('p','Conditional drops: '+dropNames(existing))]:[]),btn('Cancel claim',()=>cancelQuick(q,existing)),btn('Close',()=>closeQuick()));
   return;
  }
  const formNode=el('form',null,'de-claim-form'),bid=el('input'),drop=el('details',null,'de-drop-picker'),feedback=el('p',null,'de-claim-feedback'),summary=el('div',null,'de-claim-summary'),actions=el('div',null,'de-claim-actions');
  bid.type='number';bid.min='1';bid.max='350';bid.step='1';bid.inputMode='numeric';bid.placeholder='Enter bid';bid.required=true;bid.setAttribute('aria-label','Waiver bid in dollars');
  const players=q.roster.players;
  const used=new Set(state.requests.filter(r=>r.franchise_id===identity.franchiseId&&r.status==='pending'&&r.kind==='drop').flatMap(r=>r.drop_player_ids||[r.drop_player_id]).map(String));
  const choices=players.filter(p=>droppable(p)&&!used.has(String(p.id))).sort((a,b)=>a.name.localeCompare(b.name));
  const full=players.length>=22,dropLabel=el('summary',full?'Select drops (required)':'Select drops (optional)'),list=el('div',null,'de-drop-list');
  drop.open=full||previousDrops.length>0;drop.append(dropLabel,list);q.dropInputs=[];
  for(const p of choices){const check=el('input');check.type='checkbox';check.value=String(p.id);check.checked=previousDrops.includes(String(p.id));check.onchange=()=>invalidateQuick(q);const label=el('label',null,'de-drop-choice');label.append(check,el('span',p.name),el('small',money(p.salary)));list.append(label);q.dropInputs.push(check)}
  if(!choices.length)list.append(el('p','No eligible drops.','muted'));bid.value=previousBid;q.dropLabel=dropLabel;
  feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
  const submitButton=el('button','Submit claim','de-claim-add');submitButton.type='submit';submitButton.disabled=true;
  q.bid=bid;q.drop=drop;q.feedback=feedback;q.summary=summary;q.submit=submitButton;q.full=full;q.form=formNode;q.refresh=btn('Recheck roster',()=>loadQuick(q));q.refresh.hidden=true;
  // The form itself is the confirmation; no second popup.
  formNode.onsubmit=e=>{e.preventDefault();void submitQuick(q)};
  bid.oninput=()=>invalidateQuick(q);
  actions.append(btn('Cancel',()=>closeQuick()),submitButton);
  formNode.append(el('p','Processes '+date(q.window),'de-tx-window'),el('div','Current cap: '+capLabel(q.capAvailable),'de-claim-current-cap'),field('Your bid ($)',bid),drop,summary,feedback,q.refresh,actions,el('small','Rehearsal only. Veteran minimum, game-time locks and player availability are not yet independently verified. No official roster change.','muted'));
  q.content.replaceChildren(formNode);summary.append(el('small','Roster: '+players.length+' / 22 · enter a bid for the cap estimate.','muted'));
  if(full&&!choices.length)feedback.textContent='Roster full; no eligible drop is available.';
  bid.focus();if(previousBid||previousDrops.length)invalidateQuick(q);
 }catch(e){if(activeQuick(q))q.content.replaceChildren(el('p',err(e),'de-inline-error'),btn('Retry',()=>loadQuick(q)))}
}
function selectedDrops(q){return (q.dropInputs||[]).filter(x=>x.checked).map(x=>x.value)}
function quickArgs(q){return payload(q.release,{kind:'waiver',id:q.p.id,name:q.p.name,pos:q.p.pos,bid:q.bid.value,drops:selectedDrops(q)})}
function invalidateQuick(q){
 if(!activeQuick(q)||q.saving)return;
 q.serial++;q.verified=null;q.submit.disabled=true;q.refresh.hidden=true;clearTimeout(q.timer);
 const count=selectedDrops(q).length;q.dropLabel.textContent=count?count+' selected drop'+(count===1?'':'s'):q.full?'Select drops (required)':'Select drops (optional)';
 q.summary.replaceChildren(el('small','Roster: '+q.roster.players.length+' / 22','muted'));
 if(!quickArgs(q)){q.feedback.textContent=q.bid.value?'Enter a whole-dollar bid from $1 to $350.':q.full&&!count?'Choose at least one player to drop.':'';return}
 q.feedback.textContent='Checking cap…';q.timer=setTimeout(()=>void previewQuick(q),400);
}
async function previewQuick(q){
 if(!activeQuick(q)||q.saving)return;
 if(q.checking){q.needs=true;return}
 const a=quickArgs(q);if(!a)return;
 if(root.DEAuthGuard?.remaining()>0){q.feedback.textContent=root.DEAuthGuard.message();q.refresh.hidden=false;return}
 const serial=q.serial;q.checking=true;q.needs=false;
 try{
  const res=await api.preview(a);if(!activeQuick(q)||serial!==q.serial)return;if(res.error)throw res.error;
  const v=res.data;if(v?.releaseId!==a.p_release||!Number.isFinite(v.capAtBid)||!Number.isFinite(v.rosterAfter)||!v.waiverWindowAt)throw Error('Roster changed. Recheck roster.');
  const ok=acceptable(v,'waiver');
  q.verified=ok?{a,v}:null;q.submit.disabled=!ok;
  const issues=[];
  if(v.capAtBid<0)issues.push('You are '+capLabel(v.capAtBid)+'. Lower your bid or select more eligible drops.');
  if(v.rosterCompliant!==true)issues.push(v.rosterAfter>22?'Select a drop to stay within 22 players.':'Select fewer drops to stay at 18 or more players.');
  if(!ok&&!issues.length)issues.push('Cap or roster validation unavailable. Recheck roster.');
  q.feedback.textContent=issues.join(' ');q.feedback.className='de-claim-feedback'+(ok?'':' de-inline-error');
  const metrics=el('div',null,'de-claim-metrics');
  for(const [label,value] of [['Cap after claim (at bid)',capLabel(v.capAtBid)],['Roster after claim',v.rosterAfter+' / 22'],['Net cap savings from drops',money((v.dropSalary??0)-(v.dropRelief??0))]]){const card=el('div',null,'de-tx-metric');card.append(el('small',label),el('strong',value,label.startsWith('Cap after')&&v.capAtBid<0?'de-inline-error':''));metrics.append(card)}
  q.summary.replaceChildren(metrics,el('small','At your bid; other pending claims are not counted. '+(v.irReliefRecomputed?'IR relief is recalculated from the remaining eligible roster. ':'IR relief estimate uses existing sheet credits only. ')+'Window: '+date(v.waiverWindowAt),'muted'));
 }catch(e){if(activeQuick(q)&&serial===q.serial){q.feedback.textContent=err(e);q.refresh.hidden=false}}
 finally{q.checking=false;if(activeQuick(q)&&q.needs){q.needs=false;void previewQuick(q)}}
}
async function submitQuick(q){
 if(!activeQuick(q)||q.saving||!q.verified||q.submit.disabled)return;
 if(root.DEAuthGuard?.remaining()>0){q.feedback.textContent=root.DEAuthGuard.message();return}
 const {a,v}=q.verified;if(JSON.stringify(a)!==JSON.stringify(quickArgs(q))){invalidateQuick(q);return}
 q.saving=true;q.bid.disabled=true;q.dropInputs.forEach(x=>x.disabled=true);q.submit.disabled=true;q.feedback.textContent='Submitting claim…';
 try{
  const res=await api.submit({...a,p_window:v.waiverWindowAt});if(!activeQuick(q))return;if(res.error)throw res.error;
  if(res.data?.status!=='pending'||!validId(res.data.id))throw Error('Claim outcome uncertain. Recheck roster before trying again.');
  if(state?.franchiseId===identity.franchiseId){
   state.requests=[{request_id:res.data.id,franchise_id:identity.franchiseId,kind:'waiver',status:'pending',target_player_id:a.p_target,target_name:q.p.name,target_position:q.p.pos,franchise_name:identity.franchiseName||'My team',created_at:new Date().toISOString(),drop_player_id:a.p_drops[0]||null,drop_player_ids:a.p_drops,claim_priority:res.data.priority,bid:a.p_bid,waiver_window_at:v.waiverWindowAt,preview:v},...state.requests.filter(r=>r.request_id!==res.data.id)];last=0;
  }
  claimNotice='Claim submitted for '+q.p.name+' · '+money(a.p_bid)+' · '+date(v.waiverWindowAt)+' (rehearsal). Set your order in Pending moves.';
  q.saving=false;closeQuick();changes();
 }catch(e){if(activeQuick(q)){q.saving=false;q.bid.disabled=false;q.dropInputs.forEach(x=>x.disabled=false);q.verified=null;q.feedback.textContent=err(e)+' Recheck roster before submitting again.';q.refresh.hidden=false}}
}
async function cancelQuick(q,r){
 if(!activeQuick(q)||q.saving||!root.confirm('Cancel this pending waiver claim?'))return;
 q.saving=true;q.content.replaceChildren(el('p','Cancelling claim…'));
 try{
  const x=await api.resolve({p_id:r.request_id,p_action:'cancelled',p_note:''});if(!activeQuick(q))return;if(x.error)throw x.error;
  if(x.data?.status!=='cancelled')throw Error('Cancellation outcome uncertain. Recheck pending moves.');
  state.requests=state.requests.map(t=>t.request_id===r.request_id?{...t,status:'cancelled'}:t);last=0;claimNotice='Claim cancelled for '+q.p.name+'.';q.saving=false;closeQuick();changes();
 }catch(e){if(activeQuick(q)){q.saving=false;q.content.replaceChildren(el('p',err(e),'de-inline-error'),btn('Recheck claim',()=>loadQuick(q)))}}
}
root.addEventListener('hashchange',()=>{if(quick&&root.location.hash!=='#players')closeQuick(true)});
root.DETransactionRequests={connect,mount,openDrop,openClaim,isPending,claimStatus};
})(typeof window==='undefined'?globalThis:window);
