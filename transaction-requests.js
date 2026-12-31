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
function showMessage(s,bad=false){notice=s;error=bad;render()}
function resetPreview(){preview=null;notice=''}
function connect(bridge){api=bridge;mount()}
root.addEventListener('de-account-change',e=>{epoch++;identity=e.detail||null;state=null;preview=null;pending=false;last=0;notice='';form={kind:'drop',drop:'',name:'',id:'',pos:'QB',bid:''};mount()});
function openDrop(id){if(!canUse())return;form={kind:'drop',drop:String(id),name:'',id:'',pos:'QB',bid:''};resetPreview();root.location.hash='#transaction-requests';mount()}
function openClaim(p){if(!canUse()||!p?.available)return;form={kind:'waiver',drop:'',name:p.name,id:String(p.id),pos:p.pos,bid:''};resetPreview();root.location.hash='#transaction-requests';mount()}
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
 if(state.roster&&state.franchiseId===identity.franchiseId){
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
  box.append(pv);parts.push(box);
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
 try{const r=await api.center();if(tick!==epoch)return;if(r.error)throw r.error;if(!r.data||!Array.isArray(r.data.requests)||!validId(r.data.releaseId))throw Error('Unexpected request service response');if(state?.releaseId!==r.data.releaseId)preview=null;state=r.data;last=Date.now();notice='';error=false}
 catch(e){if(tick===epoch){notice=err(e);error=true}}
 finally{if(tick===epoch){pending=false;render()}}
}
function mount(){if(!node())return;render();void load()}
async function run(fn){if(pending||!api||!canUse())return;if(root.DEAuthGuard?.remaining()>0){showMessage(root.DEAuthGuard.message(),true);return}const tick=epoch;pending=true;render();try{await fn(tick)}catch(e){if(tick===epoch)showMessage(err(e),true)}finally{if(tick===epoch){pending=false;render()}}}
function getPreview(){
 const a=payload(state?.releaseId,form);if(!a){showMessage('Complete the required player and bid fields.',true);return}
 preview=null;void run(async tick=>{const r=await api.preview(a);if(tick!==epoch)return;if(r.error)throw r.error;if(r.data?.releaseId!==a.p_release)throw Error('Roster changed; refresh');preview={args:a,data:r.data};notice='Review this estimate before submitting.';error=false});
}
function submit(){
 if(!preview||!root.confirm('Submit this rehearsal request? No official roster change or waiver award will occur.'))return;
 const a={...preview.args,p_window:preview.data.waiverWindowAt||null};
 void run(async tick=>{const r=await api.submit(a);if(tick!==epoch)return;if(r.error)throw r.error;preview=null;form={kind:'drop',drop:'',name:'',id:'',pos:'QB',bid:''};last=0;notice='Request submitted. Refresh requests to see the latest queue.';error=false;const fresh=await api.center();if(tick===epoch&&!fresh.error&&Array.isArray(fresh.data?.requests)){state=fresh.data;last=Date.now()}});
}
function resolve(r,action){
 if(!root.confirm(action==='cancelled'?'Cancel this pending request?':action==='reviewed'?'Mark reviewed? This does not award or execute the transaction.':'Decline this rehearsal request?'))return;
 let note='';if(action!=='cancelled'){const n=root.prompt('Optional review note (500 characters max)','');if(n===null)return;note=n.slice(0,500)}
 void run(async tick=>{const v=await api.resolve({p_id:r.request_id,p_action:action,p_note:note});if(tick!==epoch)return;if(v.error)throw v.error;last=0;notice='Request '+action+'. No official roster change.';error=false;const fresh=await api.center();if(tick===epoch&&!fresh.error&&Array.isArray(fresh.data?.requests)){state=fresh.data;last=Date.now()}});
}
root.DETransactionRequests={connect,mount,openDrop,openClaim};
})(typeof window==='undefined'?globalThis:window);
