(function(){
'use strict';
const $=id=>document.getElementById(id);
const button=$('de-account-toggle'), menu=$('de-account-menu'), status=$('de-account-status');
let alertTeam=null;
function showInbox(data,identity){
 const link=$('de-alert-link'),banner=$('de-compliance-banner');if(!link||!banner)return;
 const allowed=identity&&['owner','commissioner'].includes(identity.role)&&identity.franchiseId!=null;
 link.hidden=!allowed;banner.hidden=true;banner.replaceChildren();
 if(!allowed){alertTeam=null;return;}
 link.textContent='Notifications'+(data?.unread>0?' ('+data.unread+')':'');
 if(!data||data.team!==identity.franchiseId)return;
 const stale=data.active?.some(x=>data.checks?.[x.kind]?.state!=='violation')||!data.enabled||data.state!=='ready'||!['published','unchanged'].includes(data.syncResult)||!Number.isFinite(Date.parse(data.checkedAt))||Date.now()-Date.parse(data.checkedAt)>45*60000;
 if(data.active?.length){const label=document.createElement('strong');label.textContent=(stale?'Last known compliance issues':'NON-COMPLIANT')+' · '+identity.franchiseName;const details=document.createElement('span');details.textContent=data.active.map(x=>x.detail).join(' · ');const a=document.createElement('a');a.href='compliance.html';a.textContent='View violations';banner.append(label,details,a);banner.hidden=false;}
 alertTeam=identity.franchiseId;
}
let client=null, version=0, checking=false, scheduled=false, signingOut=false, signature='',rosterSignature='',lastCheck=0,backoff=0;
function publishRoster(data,state){
 const next=JSON.stringify([data?.releaseId??null,state,data?.sync?.lastAttemptAt??null,data?.sync?.lastResult??null]);
 if(next!==rosterSignature){rosterSignature=next;window.dispatchEvent(new CustomEvent('de-roster-change',{detail:{data,state}}))}
}
const publish=(identity,state)=>{
 button.textContent=identity?(identity.franchiseName||'My Account')+' ▾':state==='blocked'?'Account ▾':'Sign in ▾';
 const signedIn=!!identity||state==='blocked';
 $('de-sign-in').hidden=signedIn;
 $('de-account-link').hidden=!signedIn;
 $('de-password-link').hidden=!identity;
 if($('de-notifications-link'))$('de-notifications-link').hidden=!identity;
 $('de-my-franchise').hidden=!identity?.franchiseId;
 if($('de-lineup-link'))$('de-lineup-link').hidden=!identity;
 $('de-commissioner-link').hidden=identity?.role!=='commissioner';
 if($('de-settlement-link'))$('de-settlement-link').hidden=identity?.role!=='commissioner';
 $('de-sign-out').hidden=!signedIn;
 status.textContent=identity?(identity.role==='commissioner'?'Commissioner':identity.role==='owner'?'Owner':'Viewer')+' · '+(identity.franchiseName||'League account'):state==='blocked'?'Account access could not be verified.':state==='unavailable'?'Account connection unavailable.':'Sign in with your Dynasty Elite account.';
 if(!identity)publishRoster(null,'signedout');
 if(!identity||alertTeam!==identity.franchiseId)showInbox(null,identity);
 const next=JSON.stringify(identity);
 if(next!==signature){signature=next;window.dispatchEvent(new CustomEvent('de-account-change',{detail:identity}));}
};
function toggle(open){menu.hidden=!open;button.setAttribute('aria-expanded',String(open))}
button.onclick=()=>{toggle(menu.hidden)};
document.addEventListener('click',e=>{if(!$('de-account-control').contains(e.target))toggle(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden){toggle(false);button.focus()}});
$('de-my-franchise').onclick=()=>{toggle(false);window.dispatchEvent(new Event('de-open-my-franchise'))};
function validConfig(c){
 try{const u=new URL(c.url);return u.protocol==='https:'&&/^[a-z0-9-]+\.supabase\.co$/.test(u.hostname)&&u.pathname==='/'&&!u.search&&!u.hash&&!u.port&&!u.username&&!u.password&&/^sb_publishable_[A-Za-z0-9_-]{12,}$/.test(c.publishableKey)?{url:u.origin,key:c.publishableKey}:null}catch{return null}
}
function identityFor(x){
 if(!x||x.authorized!==true||x.league_id!==1||!['commissioner','owner','viewer'].includes(x.role))return null;
 if(x.franchise_id!==null&&(!Number.isInteger(x.franchise_id)||x.franchise_id<1||x.franchise_id>12))return null;
 if(x.role==='owner'&&x.franchise_id===null)return null;
 if(x.franchise_name!==null&&typeof x.franchise_name!=='string')return null;
 return {role:x.role,franchiseId:x.franchise_id,franchiseName:x.franchise_name};
}
const isRate=e=>e?.status===429||['over_request_rate_limit','over_email_send_rate_limit','429'].includes(e?.code)||/rate limit|error 1015|too many requests/i.test(String(e?.message||''));
function ratePause(){backoff=Date.now()+120000;publish(null,'unavailable');status.textContent='Temporary rate limit. Automatic account checks paused for two minutes.'}
async function refresh(force=false){
 if(window.DEAuthGuard?.remaining()>0){status.textContent=window.DEAuthGuard.message();return}
 if(signingOut||Date.now()<backoff||(!force&&Date.now()-lastCheck<15000))return;
 if(checking){scheduled=true;return}
 checking=true;lastCheck=Date.now();
 const tick=++version;
 // Abort stale identity after signout. An unverified response never sets a role.
 try{
  const {data:{session}={},error}=await client.auth.getSession();
  if(tick!==version)return;
  if(error){if(isRate(error))ratePause();else publish(null,'unavailable');return}
  if(!session){publish(null,'signedout');return}
  // The identity RPC validates the JWT and membership on the server.
  const {data,error:rpcError}=await client.rpc('de_v171_identity');
  if(tick!==version)return;
  if(isRate(rpcError)){ratePause();return}
  const identity=rpcError?null:identityFor(data);publish(identity,identity?'verified':'blocked');
  if(identity){
   try{
    let {data:dashboard,error:re}=await client.rpc('de_v174_dashboard');
    if(tick!==version)return;
    let raw=dashboard?.roster;
    // Safe staged rollout: the old membership-gated read remains supported.
    if(re?.code==='PGRST202'||re?.code==='42883'){
     const result=await client.rpc('de_v173_rosters');raw=result.data;re=result.error;dashboard=null;
    }
    if(tick!==version)return;
    if(isRate(re)){backoff=Date.now()+120000;status.textContent='Temporary rate limit. Automatic roster checks paused for two minutes.';return}
    const roster=!re&&window.DEIndependentRosters?.valid(raw);
    const data=roster?{...roster,sync:dashboard?.sync||null,scoreboard:window.DEIndependentRosters?.validScoreboard(dashboard?.scoreboard)||null}:null;
    publishRoster(data,data?'ready':!re&&raw?.available===false?'unpublished':'unavailable');
    if(identity.franchiseId!=null&&['owner','commissioner'].includes(identity.role)){
     const alerts=await client.rpc('de_v183_inbox');if(tick!==version)return;
     if(isRate(alerts.error)){backoff=Date.now()+120000;return;}
     showInbox(alerts.error?null:alerts.data,identity);
    }
   }catch{if(tick===version)publishRoster(null,'unavailable')}
  }
 }catch(e){if(tick===version){if(isRate(e))ratePause();else publish(null,'blocked')}}
 finally{checking=false;if(scheduled){scheduled=false;setTimeout(()=>refresh(false),0)}}
}
const c=validConfig(window.DYNASTY_AUTH_CONFIG);
if(!c||!window.supabase?.createClient||location.protocol!=='https:'){publish(null,'unavailable');return}
try{
 const storage=window.sessionStorage;
 storage.setItem('de172-probe','1');storage.removeItem('de172-probe');
 client=window.supabase.createClient(c.url,c.key,{auth:{storage,storageKey:'dynasty-elite-v171-auth',persistSession:true,autoRefreshToken:false,detectSessionInUrl:false,flowType:'implicit'},global:{...(window.DEAuthGuard?{fetch:window.DEAuthGuard.fetch}:{}),headers:{'X-Client-Info':'dynasty-elite-v183-site'}}});
}catch{publish(null,'unavailable');return}
if(window.DEInlineTeam){window.DEInlineTeam.connect({
 read:team=>client.rpc('de_v1762_team',{p_team:team}),
 save:args=>client.rpc('de_v176_save_lineup',args),
 trade:args=>client.rpc('de_v1762_set_trade_block',args),
 blocks:()=>client.rpc('de_v1762_trade_block'),
 subscribe:cb=>{if(!client.channel)return ()=>{};const channel=client.channel('de-v1762-inline-signals').on('postgres_changes',{event:'*',schema:'public',table:'de_v176_lineup_signals'},e=>cb(e.new?.franchise_id)).subscribe();return ()=>client.removeChannel(channel)}
})}
if(window.DETransactionRequests){window.DETransactionRequests.connect({
 center:()=>client.rpc('de_v179_center'),
 preview:args=>client.rpc('de_v179_preview',args),
 submit:args=>client.rpc('de_v179_submit',args),
 resolve:args=>client.rpc('de_v179_resolve',args),
 reorder:args=>client.rpc('de_v179_reorder',args)
})}
client.auth.onAuthStateChange((event,session)=>{
 setTimeout(()=>{
  if(event==='SIGNED_OUT'){version++;scheduled=false;lastCheck=0;publish(null,'signedout');return}
  if(event==='INITIAL_SESSION'||event==='SIGNED_IN'||event==='TOKEN_REFRESHED'||event==='USER_UPDATED')void refresh();
 },0)
});
$('de-sign-out').onclick=async()=>{
 const b=$('de-sign-out');b.disabled=true;signingOut=true;version++;scheduled=false;publish(null,'blocked');
 try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;version++;publish(null,'signedout');toggle(false)}
 catch{status.textContent='Sign-out could not be confirmed. Retry or close this tab.'}
 finally{signingOut=false;b.disabled=false}
};
window.addEventListener('de-refresh-roster',()=>void refresh(true));
window.addEventListener('pageshow',()=>void refresh());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh()});
setInterval(()=>{if(!document.hidden)void refresh()},120000);
void refresh();
})();
