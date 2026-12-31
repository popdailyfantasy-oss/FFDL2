(function(root){
'use strict';
const validId=x=>Number.isSafeInteger(x)&&x>0&&x<=999999999999;
const droppable=p=>p?.years===1&&['NOT TAGGED','NOT_TAGGED','NO','NONE'].includes(String(p.tag||'').trim().toUpperCase());
const money=x=>typeof x==='number'&&Number.isFinite(x)?'$'+x.toFixed(2):'—';
const date=x=>x&&Number.isFinite(Date.parse(x))?new Date(x).toLocaleString('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'})+' ET':'—';
function payload(release,form){
 const d=form.drop?Number(form.drop):null;
 if(!validId(release)||d!==null&&!validId(d))return null;
 if(form.kind==='drop')return d===null?null:{p_release:release,p_kind:'drop',p_target:null,p_name:null,p_pos:null,p_bid:null,p_drop:d};
 if(form.kind!=='waiver')return null;
 const target=Number(form.id),bid=Number(form.bid),name=String(form.name||'').trim();
 if(!validId(target)||!name||name.length>100||!['QB','RB','WR','TE'].includes(form.pos)||!Number.isInteger(bid)||bid<1||bid>350)return null;
 return {p_release:release,p_kind:'waiver',p_target:target,p_name:name,p_pos:form.pos,p_bid:bid,p_drop:d};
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
   for(const [l,val] of [['Current available cap',money(v.capBefore)],['Estimated cap after move',money(v.capAtBid)],['Roster size',v.rosterBefore+' → '+v.rosterAfter],['Salary removed',money(v.dropSalary)],['IR relief lost',money(v.dropRelief)]]){const item=el('div',null,'de-tx-metric');item.append(el('small',l),el('strong',val));metrics.append(item)}
   pv.append(metrics,el('p','Estimate assumes bid is the salary, with no additional IR relief. Game-time lock, veteran minimum, eligibility for the waiver period and other pending requests still require verification.','muted'));
   if(v.waiverWindowAt)pv.append(el('p','Requested waiver window: '+date(v.waiverWindowAt)));
   pv.append(btn('Submit rehearsal request',submit,pending));
  }
  box.append(pv);if(dropMode)parts.push(box);else{const detail=el('details',null,'card');detail.open=manualOpen||!!preview;detail.ontoggle=()=>{manualOpen=detail.open};detail.append(el('summary','Manual rehearsal tools (commissioner)'),box);parts.push(detail)}
 }
 const hist=el('section',null,'card');hist.append(el('h3',state.commissioner?'Commissioner request queue':'My requests'),el('p',state.commissioner?'Review or decline requests from all franchises. Reviewed does not mean approved, awarded or executed.':'Only your franchise and the commissioner can see your requests.','muted'));
 if(!state.requests.length)hist.append(el('p','No requests yet.','muted'));
 else for(const r of state.requests){
  const item=el('article',null,'de-tx-request'),row=el('div',null,'section-top'), title=el('strong',r.kind==='drop'?'Drop '+(r.preview?.dropName||'player'):'Waiver: '+r.target_name+' · '+money(r.bid));row.append(title,el('span',r.status==='reviewed'?'Reviewed · not executed':r.status,'de-tx-status'));item.append(row,el('p',r.franchise_name+' · #'+r.request_id+' · '+date(r.created_at),'muted'));
  if(r.waiver_window_at)item.append(el('p','Waiver window: '+date(r.waiver_window_at),'muted'));
  if(r.kind==='waiver'&&r.preview?.dropName)item.append(el('p','Conditional drop: '+r.preview.dropName));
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
 if(!preview||!root.confirm('Submit this rehearsal request? No official roster change or waiver award will occur.'))return;
 const a={...preview.args,p_window:preview.data.waiverWindowAt||null};
 void run(async tick=>{const r=await api.submit(a);if(tick!==epoch)return;if(r.error)throw r.error;preview=null;form={kind:'drop',drop:'',name:'',id:'',pos:'QB',bid:''};dropMode=false;last=0;notice='Request submitted. Refresh requests to see the latest queue.';error=false;const fresh=await centerRead();if(tick===epoch&&!fresh.error&&Array.isArray(fresh.data?.requests)){adopt(fresh.data)}});
}
function resolve(r,action){
 if(!root.confirm(action==='cancelled'?'Cancel this pending request?':action==='reviewed'?'Mark reviewed? This does not award or execute the transaction.':'Decline this rehearsal request?'))return;
 let note='';if(action!=='cancelled'){const n=root.prompt('Optional review note (500 characters max)','');if(n===null)return;note=n.slice(0,500)}
 void run(async tick=>{const v=await api.resolve({p_id:r.request_id,p_action:action,p_note:note});if(tick!==epoch)return;if(v.error)throw v.error;last=0;notice='Request '+action+'. No official roster change.';error=false;const fresh=await centerRead();if(tick===epoch&&!fresh.error&&Array.isArray(fresh.data?.requests)){adopt(fresh.data)}});
}
// One compact claim dialog. All validation still runs in the existing V17.7 RPCs.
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
 const previousBid=q.bid?.value||'',previousDrop=q.drop?.value||'';clearTimeout(q.timer);q.serial++;q.verified=null;
 q.content.replaceChildren(el('p','Checking your roster and waiver window…','muted'));
 if(root.DEAuthGuard?.remaining()>0){q.content.replaceChildren(el('p',root.DEAuthGuard.message(),'de-inline-error'),btn('Retry',()=>loadQuick(q)));return}
 try{
  const res=await centerRead();if(!activeQuick(q))return;if(res.error)throw res.error;
  adopt(res.data);
  if(state.franchiseId!==identity.franchiseId||!Array.isArray(state.roster?.players))throw Error('Your verified roster is unavailable.');
  q.release=state.releaseId;q.window=state.nextWaiverAt;q.roster=state.roster;
  const existing=ownRequest(q.p.id);
  if(existing){
   q.content.replaceChildren(el('p','You already have a pending claim for this player.','de-tx-window'),el('p','Bid: '+money(existing.bid)+' · '+date(existing.waiver_window_at)),...(existing.preview?.dropName?[el('p','Conditional drop: '+existing.preview.dropName)]:[]),btn('Cancel claim',()=>cancelQuick(q,existing)),btn('Close',()=>closeQuick()));
   return;
  }
  const formNode=el('form',null,'de-claim-form'),bid=el('input'),drop=el('select'),feedback=el('p',null,'de-claim-feedback'),summary=el('div',null,'de-claim-summary'),actions=el('div',null,'de-claim-actions');
  bid.type='number';bid.min='1';bid.max='350';bid.step='1';bid.inputMode='numeric';bid.placeholder='Enter bid';bid.required=true;bid.setAttribute('aria-label','Waiver bid in dollars');
  const players=q.roster.players;
  const used=new Set(state.requests.filter(r=>r.franchise_id===identity.franchiseId&&r.status==='pending'&&r.drop_player_id!=null).map(r=>String(r.drop_player_id)));
  const choices=players.filter(p=>droppable(p)&&!used.has(String(p.id))).sort((a,b)=>a.name.localeCompare(b.name));
  const full=players.length>=22;drop.append(option('',full?'Select player to drop':'No drop'));
  for(const p of choices)drop.append(option(p.id,p.name+' · '+money(p.salary)));
  drop.value=choices.some(p=>String(p.id)===previousDrop)?previousDrop:'';drop.required=full;bid.value=previousBid;
  feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
  const submitButton=el('button','Submit claim','de-claim-add');submitButton.type='submit';submitButton.disabled=true;
  q.bid=bid;q.drop=drop;q.feedback=feedback;q.summary=summary;q.submit=submitButton;q.full=full;q.form=formNode;q.refresh=btn('Recheck roster',()=>loadQuick(q));q.refresh.hidden=true;
  // The form itself is the confirmation; no second popup.
  formNode.onsubmit=e=>{e.preventDefault();void submitQuick(q)};
  bid.oninput=drop.onchange=()=>invalidateQuick(q);
  actions.append(btn('Cancel',()=>closeQuick()),submitButton);
  formNode.append(el('p','Processes '+date(q.window),'de-tx-window'),field('Your bid ($)',bid),field(full?'Drop player (required)':'Drop player (optional)',drop),summary,feedback,q.refresh,actions,el('small','Rehearsal only. Veteran minimum, game-time locks and player availability are not yet independently verified. No official roster change.','muted'));
  q.content.replaceChildren(formNode);summary.append(el('small','Roster: '+players.length+' / 22 · enter a bid for the cap estimate.','muted'));
  if(full&&!choices.length)feedback.textContent='Roster full; no eligible uncommitted drop is available.';
  bid.focus();if(previousBid)invalidateQuick(q);
 }catch(e){if(activeQuick(q))q.content.replaceChildren(el('p',err(e),'de-inline-error'),btn('Retry',()=>loadQuick(q)))}
}
function quickArgs(q){return payload(q.release,{kind:'waiver',id:q.p.id,name:q.p.name,pos:q.p.pos,bid:q.bid.value,drop:q.drop.value})}
function invalidateQuick(q){
 if(!activeQuick(q)||q.saving)return;
 q.serial++;q.verified=null;q.submit.disabled=true;q.refresh.hidden=true;clearTimeout(q.timer);
 q.summary.replaceChildren(el('small','Roster: '+q.roster.players.length+' / 22','muted'));
 if(q.full&&!q.drop.value){q.feedback.textContent='Choose a player to drop.';return}
 if(!quickArgs(q)){q.feedback.textContent=q.bid.value?'Enter a whole-dollar bid from $1 to $350.':'';return}
 q.feedback.textContent='Checking cap…';q.timer=setTimeout(()=>void previewQuick(q),400);
}
async function previewQuick(q){
 if(!activeQuick(q)||q.saving)return;
 if(q.checking){q.needs=true;return}
 const a=quickArgs(q);if(!a||q.full&&!q.drop.value)return;
 if(root.DEAuthGuard?.remaining()>0){q.feedback.textContent=root.DEAuthGuard.message();q.refresh.hidden=false;return}
 const serial=q.serial;q.checking=true;q.needs=false;
 try{
  const res=await api.preview(a);if(!activeQuick(q)||serial!==q.serial)return;if(res.error)throw res.error;
  const v=res.data;if(v?.releaseId!==a.p_release||!Number.isFinite(v.capAtBid)||!Number.isFinite(v.rosterAfter)||!v.waiverWindowAt)throw Error('Roster changed. Recheck roster.');
  q.verified={a,v};q.feedback.textContent='';q.submit.disabled=false;
  const metrics=el('div',null,'de-claim-metrics');
  for(const [label,value] of [['Cap after claim (estimate)',money(v.capAtBid)],['Roster after claim',v.rosterAfter+' / 22']]){const card=el('div',null,'de-tx-metric');card.append(el('small',label),el('strong',value));metrics.append(card)}
  q.summary.replaceChildren(metrics,el('small','At your bid; ignores any additional IR relief and other pending claims. Window: '+date(v.waiverWindowAt),'muted'));
 }catch(e){if(activeQuick(q)&&serial===q.serial){q.feedback.textContent=err(e);q.refresh.hidden=false}}
 finally{q.checking=false;if(activeQuick(q)&&q.needs){q.needs=false;void previewQuick(q)}}
}
async function submitQuick(q){
 if(!activeQuick(q)||q.saving||!q.verified||q.submit.disabled)return;
 if(root.DEAuthGuard?.remaining()>0){q.feedback.textContent=root.DEAuthGuard.message();return}
 const {a,v}=q.verified;if(JSON.stringify(a)!==JSON.stringify(quickArgs(q))){invalidateQuick(q);return}
 q.saving=true;q.bid.disabled=true;q.drop.disabled=true;q.submit.disabled=true;q.feedback.textContent='Submitting claim…';
 try{
  const res=await api.submit({...a,p_window:v.waiverWindowAt});if(!activeQuick(q))return;if(res.error)throw res.error;
  if(res.data?.status!=='pending'||!validId(res.data.id))throw Error('Claim outcome uncertain. Recheck roster before trying again.');
  if(state?.franchiseId===identity.franchiseId){
   state.requests=[{request_id:res.data.id,franchise_id:identity.franchiseId,kind:'waiver',status:'pending',target_player_id:a.p_target,target_name:q.p.name,target_position:q.p.pos,franchise_name:identity.franchiseName||'My team',created_at:new Date().toISOString(),drop_player_id:a.p_drop,bid:a.p_bid,waiver_window_at:v.waiverWindowAt,preview:v},...state.requests.filter(r=>r.request_id!==res.data.id)];last=0;
  }
  claimNotice='Claim submitted for '+q.p.name+' · '+money(a.p_bid)+' · '+date(v.waiverWindowAt)+' (rehearsal).';
  q.saving=false;closeQuick();changes();
 }catch(e){if(activeQuick(q)){q.saving=false;q.bid.disabled=false;q.drop.disabled=false;q.verified=null;q.feedback.textContent=err(e)+' Recheck roster before submitting again.';q.refresh.hidden=false}}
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
