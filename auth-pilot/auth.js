(function(root){
'use strict';
function validateConfig(c){
 if(!c||typeof c.url!=='string'||typeof c.publishableKey!=='string')return null;
 let u;try{u=new URL(c.url)}catch(e){return null}
 if(u.protocol!=='https:'||!/^([a-z0-9-]+)\.supabase\.co$/.test(u.hostname)||u.pathname!=='/'||u.search||u.hash||u.port||u.username||u.password)return null;
 if(!/^sb_publishable_[A-Za-z0-9_-]{12,}$/.test(c.publishableKey))return null;
 return {url:u.origin,key:c.publishableKey};
}
function validateIdentity(x){
 if(!x||x.authorized!==true||x.league_id!==1||!['commissioner','owner','viewer'].includes(x.role))return null;
 if(x.franchise_id!==null&&(!Number.isInteger(x.franchise_id)||x.franchise_id<1||x.franchise_id>12))return null;
 if(x.role==='owner'&&x.franchise_id===null)return null;
 if(x.franchise_name!==null&&typeof x.franchise_name!=='string')return null;
 return {role:x.role,franchiseId:x.franchise_id,franchiseName:x.franchise_name};
}
if(typeof module==='object'&&module.exports){module.exports={validateConfig,validateIdentity};return}
const $=id=>document.getElementById(id), ids=['loading','setup','login','reset','new-password','account','blocked'];
const rateError=e=>e?.status===429||['over_request_rate_limit','over_email_send_rate_limit','429'].includes(e?.code)||/rate limit|error 1015|too many requests/i.test(String(e?.message||''));
const msg=(text='',kind='')=>{$('message').textContent=text;$('message').className=kind};
const show=id=>{for(const view of ids)$(view).hidden=view!==id};
const blocked=(title,desc)=>{$('blocked-title').textContent=title;$('blocked-message').textContent=desc;show('blocked')};
const config=validateConfig(root.DYNASTY_AUTH_CONFIG);
const setup=text=>{$('setup-message').textContent=text;show('setup')};
if(location.protocol!=='https:'){setup('Open the deployed HTTPS pilot, not a local file.');return}
if(!config){setup('Commissioner setup required: enter the project URL and sb_publishable_ API key in config.js. Never use a secret key.');return}
if(!root.supabase?.createClient){setup('The authentication library could not load. Check your connection and refresh.');return}
let storage;try{storage=root.sessionStorage;storage.setItem('de171-probe','1');storage.removeItem('de171-probe')}catch(e){setup('Browser session storage is unavailable. Allow storage for this site and refresh.');return}
const redirect=new URL('./',location.href);redirect.hash='';redirect.search='';
const hashParams=new URLSearchParams(location.hash.slice(1)),searchParams=new URLSearchParams(location.search);
const requestedView=searchParams.get('view');let requestedViewHandled=false;
const initialLinkType=hashParams.get('type'),initialLinkToken=hashParams.get('access_token'),initialLinkError=hashParams.has('error')||searchParams.has('error');
let linkHandled=false, passwordMode=false, activeUser=null, activeIdentity=null, adminVersion=0, membershipEpoch=0, lastCheck=0, lastUser='', checking=false, busy=false;
let pauseUntil=0,resetUntil=0;
try{pauseUntil=Number(storage.getItem('de176-auth-pause'))||0;resetUntil=Number(storage.getItem('de176-reset-pause'))||0}catch{}
function pause(){pauseUntil=Date.now()+Math.max(120000,(root.DEAuthGuard?.remaining()||0)*1000);try{storage.setItem('de176-auth-pause',String(pauseUntil))}catch{}msg(root.DEAuthGuard?.message()||'Temporary rate limit. Wait at least two minutes; repeated attempts may prolong the block.','error')}
function paused(reset=false){if(root.DEAuthGuard?.remaining()>0){msg(root.DEAuthGuard.message(),'error');return true}if(Date.now()<pauseUntil){msg('Temporary rate limit. Wait before trying again.','error');return true}if(reset&&Date.now()<resetUntil){msg('A reset was recently requested. Please wait at least 60 seconds and check your inbox.','error');return true}return false}
function resetDelay(){resetUntil=Date.now()+60000;try{storage.setItem('de176-reset-pause',String(resetUntil))}catch{}}
let client;
try{client=root.DESession.create(config.url,config.key,{detectSessionInUrl:true,headers:{'X-Client-Info':'dynasty-elite-v185-pilot'}})}
catch{setup('Authentication storage or protection is unavailable. Refresh the page or allow browser storage.');return}
function describeMode(){
 const temporary=root.DESession.temporary();
 $('keep-signed-in').checked=!temporary;
 $('session-description').textContent=temporary?'Temporary session: stays in this tab only. Sign out before leaving a shared device.':'Stay signed in on this device until you sign out or your session is revoked. Use a temporary session on shared devices.';
 $('account-session-mode').textContent=temporary?'Temporary tab session':'Remembered on this device';
}
describeMode();
$('keep-signed-in').onchange=()=>{
 if(busy){describeMode();return}
 try{root.DESession.switchMode(!$('keep-signed-in').checked)}catch(e){describeMode();msg(e.message||'Unable to change session mode.','error')}
};
const clearPasswords=()=>{for(const i of ['password','new-pass','confirm-pass'])$(i).value=''};
function cleanCallback(){if(location.hash||location.search)history.replaceState(null,'',redirect.pathname)}
function setBusy(v){busy=v;$('keep-signed-in').disabled=v;for(const b of document.querySelectorAll('button[type=submit],button[data-logout],#recheck,#blocked-recheck,#change-password,#send-reset,#load-members,#member-list button'))b.disabled=v||b.dataset.unavailable==='true'}
function clearAdmin(){adminVersion++;$('commissioner-panel').hidden=true;$('assign-form').hidden=true;$('member-list').replaceChildren();$('assign-team').replaceChildren();$('owner-uuid').value='';$('admin-status').textContent=''}
function hideAccount(){clearNotifications();clearAdmin();activeIdentity=null;$('display-name').value=''; $('role').textContent='';$('franchise').textContent='';$('account-email').textContent='';$('membership-detail').textContent='';activeUser=null;}
function signedOut(){membershipEpoch++;checking=false;passwordMode=false;lastUser='';lastCheck=0;hideAccount();clearPasswords();show('login')}
function openPassword(user){membershipEpoch++;checking=false;passwordMode=true;clearNotifications();clearAdmin();activeUser=user||activeUser;clearPasswords();show('new-password')}
async function checkMembership(force=false){
 if(passwordMode)return;
 if(paused()){if(!$('loading').hidden)blocked('Temporary rate limit','Wait before rechecking your account.');return}
 if(checking)return;
 const epoch=++membershipEpoch;checking=true;hideAccount();show('loading');
 try{
  const {data:{user}={},error}=await client.auth.getUser();
  if(epoch!==membershipEpoch)return;
  if(error||!user){
   if(rateError(error)){pause();blocked('Temporary rate limit','Wait before rechecking your account.');return}
   const {data:{session}={}}=await client.auth.getSession();
   if(epoch!==membershipEpoch)return;
   if(!session){if(root.DESession.hasStoredSession()||root.DEAuthGuard?.remaining()>0){blocked('Account connection interrupted','Your saved session could not be checked. Retry when the connection is available.');return}signedOut();return}
   blocked('Identity could not be verified','Could not verify your session with the authentication server. Retry or sign out.');return;
  }
  activeUser=user;
  const {data,error:rpcError}=await client.rpc('de_v171_identity');
  if(epoch!==membershipEpoch)return;
  if(rateError(rpcError)){pause();blocked('Temporary rate limit','Wait before rechecking your account.');return}
  if(rpcError){blocked('Membership check unavailable','The secure membership check did not respond. Confirm the V17.1 database migration is installed and retry.');return}
  const identity=validateIdentity(data);
  if(!identity){blocked('League access not assigned','Your account is signed in, but the commissioner has not assigned an active franchise or league role. Contact the commissioner.');return}
  $('role').textContent=identity.role==='commissioner'?'Commissioner':identity.role==='owner'?'Owner':'Viewer';
  $('franchise').textContent=identity.franchiseName||(identity.franchiseId===null?'League account':'Franchise '+identity.franchiseId);
  $('account-email').textContent=user.email||'';
  $('membership-detail').textContent=identity.franchiseId===null?'League-level membership verified.':'Server-verified franchise '+identity.franchiseId+' · No ESPN connection required.';
  activeIdentity=identity;
  $('display-name').value=typeof user.user_metadata?.display_name==='string'?user.user_metadata.display_name.slice(0,80):'';
  $('commissioner-panel').hidden=identity.role!=='commissioner';
  lastCheck=Date.now();lastUser=user.id;show('account');
  if(!requestedViewHandled){requestedViewHandled=true;
   if(requestedView==='password'){openPassword(user);return}
   if(requestedView==='notifications'){void loadNotifications();$('notifications').scrollIntoView({block:'start'});}
   if(requestedView==='commissioner'&&identity.role==='commissioner'){void loadMembers();$('commissioner-panel').scrollIntoView({block:'start'});}
  }
 }catch(e){if(epoch===membershipEpoch)blocked('Connection unavailable','Could not reach the identity service. Retry or sign out.')}
 finally{if(epoch===membershipEpoch)checking=false}
}
function handleAuth(event,session){
 if(event==='SIGNED_OUT'){signedOut();return}
 if(!session){
  if(event==='INITIAL_SESSION'){if(root.DEAuthGuard?.remaining()>0||root.DESession.hasStoredSession()){blocked('Account connection interrupted','Your saved session could not be checked. Wait for the connection to recover and recheck access.');return}signedOut();if(initialLinkToken||initialLinkError){cleanCallback();msg('This email link was invalid, expired, or already used. Request a new link.','error')}}
  return;
 }
 const invitation=!linkHandled&&initialLinkType==='invite'&&initialLinkToken&&session.access_token===initialLinkToken;
 const recovery=event==='PASSWORD_RECOVERY'||(!linkHandled&&initialLinkType==='recovery'&&initialLinkToken&&session.access_token===initialLinkToken);
 if(invitation||recovery){linkHandled=true;cleanCallback();openPassword(session.user);msg('');return}
 if(initialLinkToken||initialLinkError){linkHandled=true;cleanCallback()}
 if(passwordMode)return;
 if(event==='INITIAL_SESSION'||event==='TOKEN_REFRESHED'||event==='USER_UPDATED'||event==='SIGNED_IN'){
  if(busy&&event==='SIGNED_IN')return;
  if(event==='TOKEN_REFRESHED'&&activeIdentity&&session.user?.id===lastUser)return;
  if(session.user?.id===lastUser&&Date.now()-lastCheck<60000)return;
  void checkMembership();
 }
}
// Keep SDK callback synchronous; the follow-up API calls run outside its auth lock.
client.auth.onAuthStateChange((event,session)=>{setTimeout(()=>handleAuth(event,session),0)});
$('login-form').addEventListener('submit',async e=>{
 e.preventDefault();if(busy||paused())return;setBusy(true);msg('Signing in…');const email=$('email').value.trim(),password=$('password').value;clearPasswords();
 try{
  const {data,error}=await client.auth.signInWithPassword({email,password});
  if(rateError(error)){pause();return}
  if(error||!data?.session){const diagnostic=root.DEAuthGuard?.info();const code=error?.status||diagnostic?.last?.status;msg(root.DEAuthGuard?.message()||(code===400?'Sign-in rejected (HTTP 400). Check your email and password.':code?'Sign-in failed (HTTP '+Number(code)+'). Contact the commissioner.':'Unable to sign in. Check your connection and credentials.'),'error');return}
  msg('');await checkMembership(true);
 }catch(e){if(rateError(e))pause();else msg(root.DEAuthGuard?.message()||'Sign-in service unavailable. Try again.','error')}finally{setBusy(false)}
});
$('forgot').onclick=()=>{$('reset-email').value=$('email').value;msg('');show('reset')};
$('back-login').onclick=()=>{msg('');show('login')};
$('reset-form').addEventListener('submit',async e=>{
 e.preventDefault();if(busy||paused(true))return;setBusy(true);resetDelay();msg('Requesting reset link…');
 try{const {error}=await client.auth.resetPasswordForEmail($('reset-email').value.trim(),{redirectTo:redirect.href});
 if(rateError(error)){pause();return}
 if(error){msg('Unable to request a reset link. Email delivery may not be configured yet; contact the commissioner.','error');return}
 msg('If the account is eligible, a password reset email will be sent. Check your inbox and spam folder.','success');show('login');
 }catch(e){if(rateError(e))pause();else msg('Reset service unavailable. Try again.','error')}finally{setBusy(false)}
});
$('password-form').addEventListener('submit',async e=>{
 e.preventDefault();if(busy||!passwordMode)return;const p=$('new-pass').value,c=$('confirm-pass').value;
 if(p.length<12||p!==c){msg('Use at least 12 characters and make sure both passwords match.','error');return}
 setBusy(true);msg('Saving password…');clearPasswords();
 try{const {error}=await client.auth.updateUser({password:p});if(error){msg('Unable to update password. Try a different password, or request a fresh recovery link.','error');return}
 passwordMode=false;msg('Password saved.','success');await checkMembership(true);
 }catch(e){msg('Password update unavailable. Try again.','error')}finally{setBusy(false)}
});
$('change-password').onclick=()=>{openPassword(activeUser);msg('')};
for(const el of document.querySelectorAll('[data-logout]'))el.onclick=async()=>{
 if(busy)return;setBusy(true);membershipEpoch++;checking=false;msg('Signing out…');
 try{const {error}=await client.auth.signOut({scope:'local'});if(error){msg('Sign-out could not be confirmed. Retry signing out before leaving this device.','error');return}signedOut();msg('Signed out.','success')}
 catch(e){msg('Sign-out could not be confirmed. Retry signing out before leaving this device.','error')}finally{setBusy(false)}
};
for(const id of ['recheck','blocked-recheck'])$(id).onclick=()=>{msg('');void checkMembership(true)};

const notificationKeys=['email','sms','compliance','injuries','addDrop','waiverResults','leagueTrades','tradeProposals'];
let notificationEpoch=0,notificationRevision=null,notificationBusy=false;
const notificationStatus=t=>$('notification-status').textContent=t;
function notificationControls(enabled){
 $('notification-load').disabled=!enabled;
 for(const k of notificationKeys)$('notify-'+k).disabled=!enabled;
 $('notify-articles').disabled=!enabled;$('notification-save').disabled=!enabled||notificationRevision===null;
}
function clearNotifications(){
 notificationEpoch++;notificationRevision=null;notificationBusy=false;
 $('notification-form').hidden=true;
 for(const k of notificationKeys)$('notify-'+k).checked=false;
 $('notify-articles').value='off';notificationStatus('');notificationControls(true);
}
function showPreferences(data){
 if(!Number.isInteger(data?.revision)||data.revision<0||!data.preferences||!notificationKeys.every(k=>typeof data.preferences[k]==='boolean')||!['off','breaking','all'].includes(data.preferences.articles))throw Error('Unexpected preference response');
 notificationRevision=data.revision;
 for(const k of notificationKeys)$('notify-'+k).checked=data.preferences[k];
 $('notify-articles').value=data.preferences.articles;$('notification-form').hidden=false;
}
const notificationActive=t=>t===notificationEpoch&&!!activeIdentity&&!$('account').hidden;
async function loadNotifications(){
 if(notificationBusy||!activeIdentity||$('account').hidden||paused())return;
 const tick=++notificationEpoch;notificationBusy=true;notificationRevision=null;notificationControls(false);notificationStatus('Loading preferences…');
 try{const {data,error}=await client.rpc('de_v180_notifications');if(!notificationActive(tick))return;if(error)throw error;showPreferences(data);notificationStatus('In-site compliance notices active; injury and roster-change alerts follow preferences. Email/SMS not active.')}
 catch(e){if(notificationActive(tick)){if(rateError(e))pause();notificationStatus('Unable to load preferences. Reload after verifying the V18 database update.');}}
 finally{if(notificationActive(tick)){notificationBusy=false;notificationControls(true)}}
}
$('notification-load').onclick=()=>void loadNotifications();
$('notification-form').addEventListener('submit',async e=>{
 e.preventDefault();if(notificationBusy||notificationRevision===null||!activeIdentity||$('account').hidden||paused())return;
 const tick=notificationEpoch,preferences=Object.fromEntries(notificationKeys.map(k=>[k,$('notify-'+k).checked]));preferences.articles=$('notify-articles').value;
 notificationBusy=true;notificationControls(false);notificationStatus('Saving preferences…');
 try{const {data,error}=await client.rpc('de_v180_save_notifications',{p_revision:notificationRevision,p_preferences:preferences});if(!notificationActive(tick))return;if(error)throw error;showPreferences(data);notificationStatus('Preferences saved. In-site compliance notices active; injury and roster-change alerts follow preferences. Email/SMS not active.')}
 catch(e){if(notificationActive(tick)){if(rateError(e))pause();notificationRevision=null;notificationStatus('Could not confirm preferences were saved. Load preferences again before retrying.');}}
 finally{if(notificationActive(tick)){notificationBusy=false;notificationControls(true)}}
});

function node(tag,text){const n=document.createElement(tag);if(text!=null)n.textContent=String(text);return n}
const adminMessage=text=>{$('admin-status').textContent=text};
function isCommissioner(){return activeIdentity?.role==='commissioner'&&!$('account').hidden}
function adminError(error){return error?.code==='42501'?'Commissioner access is no longer active. Recheck membership.':String(error?.message||'Request failed. Check the V17.2 migration and retry.').slice(0,220)}
async function loadMembers(){
 if(!isCommissioner())return;
 const tick=++adminVersion;
 $('assign-form').hidden=true;$('member-list').replaceChildren();$('assign-team').replaceChildren();
 adminMessage('Loading owner accounts…');
 try{
  const {data,error}=await client.rpc('de_v172_members');
  if(tick!==adminVersion||!isCommissioner())return;
  if(error){adminMessage(adminError(error));return}
  if(!Array.isArray(data?.franchises)||!Array.isArray(data?.members))throw Error('Unexpected response');
  const names=new Map(data.franchises.map(t=>[t.id,t.name]));
  const occupied=new Set(data.members.filter(m=>m.active&&['owner','commissioner'].includes(m.role)).map(m=>m.franchise_id));
  const list=$('member-list');
  for(const t of data.franchises){
   const row=node('div');row.className='de-member-row';
   row.append(node('strong',t.name));
   const people=data.members.filter(m=>m.franchise_id===t.id);
   if(!people.length)row.append(node('p','No owner assigned'));
   for(const m of people){
    const item=node('div');item.className='de-member-person';
    item.append(node('span',m.email||'Email unavailable'),node('small',m.role+' · '+(m.active?'Active':'Inactive')+(m.email_confirmed?'':' · Email unconfirmed')+(m.banned?' · Auth blocked':'')));
    if(m.role==='owner'){
     const b=node('button',m.active?'Deactivate':'Activate');b.type='button';b.className='secondary';b.dataset.unavailable=String(!m.active&&(occupied.has(t.id)||!m.email_confirmed||m.banned));b.disabled=busy||b.dataset.unavailable==='true';
     b.onclick=()=>void changeOwner(m,t);item.append(b);
    }row.append(item);
   }
   list.append(row);
   if(!occupied.has(t.id)){const o=node('option',t.name);o.value=String(t.id);$('assign-team').append(o)}
  }
  const other=data.members.filter(m=>!names.has(m.franchise_id));
  for(const m of other){const row=node('div');row.className='de-member-row';row.append(node('strong','League-level account'),node('p',(m.email||'Email unavailable')+' · '+m.role+' · '+(m.active?'Active':'Inactive')));list.append(row)}
  $('assign-form').hidden=!$('assign-team').options.length;
  adminMessage(occupied.size+' of '+data.franchises.length+' franchises assigned.');
 }catch(e){if(tick===adminVersion)adminMessage('Owner accounts could not be loaded. Check the migration and retry.')}
}
async function changeOwner(m,t){
 if(busy||!isCommissioner())return;
 if(!confirm((m.active?'Deactivate':'Activate')+' '+m.email+' for '+t.name+'?'))return;
 setBusy(true);const tick=adminVersion;
 try{
  const {data,error}=await client.rpc('de_v172_set_owner_active',{p_user_id:m.user_id,p_active:!m.active});
  if(tick!==adminVersion||!isCommissioner())return;
  if(error||data?.ok!==true){adminMessage(adminError(error));return}
  await loadMembers();
 }catch{if(tick===adminVersion)adminMessage('Request unavailable. Refresh to verify the result.')}
 finally{setBusy(false)}
}
$('load-members').onclick=()=>{if(!busy)void loadMembers()};
$('assign-form').addEventListener('submit',async e=>{
 e.preventDefault();if(busy||!isCommissioner())return;
 const id=$('owner-uuid').value.trim(),team=Number($('assign-team').value);
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)||!Number.isInteger(team)||team<1||team>12){adminMessage('Enter a valid Auth UUID and franchise.');return}
 if(!confirm('Assign this Auth account to '+$('assign-team').selectedOptions[0].textContent+'?'))return;
 setBusy(true);const tick=adminVersion;
 try{
  const {data,error}=await client.rpc('de_v172_assign_owner',{p_user_id:id,p_franchise_id:team});
  if(tick!==adminVersion||!isCommissioner())return;
  if(error||data?.ok!==true){adminMessage(adminError(error));return}
  $('owner-uuid').value='';await loadMembers();
 }catch{if(tick===adminVersion)adminMessage('Request unavailable. Refresh to verify the result.')}
 finally{setBusy(false)}
});
$('profile-form').addEventListener('submit',async e=>{
 e.preventDefault();if(busy||!activeIdentity)return;
 const display_name=$('display-name').value.trim().slice(0,80);setBusy(true);
 try{const {error}=await client.auth.updateUser({data:{display_name}});if(error)throw error;msg('Display name saved.','success');await checkMembership(true)}
 catch{msg('Unable to save display name. Try again.','error')}finally{setBusy(false)}
});
$('send-reset').onclick=async()=>{
 if(busy||!activeIdentity||!activeUser?.email||paused(true))return;
 setBusy(true);resetDelay();
 try{const {error}=await client.auth.resetPasswordForEmail(activeUser.email,{redirectTo:redirect.href});if(error)throw error;msg('Password reset requested. Check your inbox and spam folder.','success')}
 catch(e){if(rateError(e))pause();else msg('Reset email could not be requested. Email delivery may require setup.','error')}finally{setBusy(false)}
};

document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!busy&&!passwordMode&&!$('blocked').hidden&&root.DESession.hasStoredSession()&&Date.now()-lastCheck>60000&&!root.DEAuthGuard?.remaining())void checkMembership()});
if(root.DEAuthGuard){const updateGuard=()=>{$('guard-status').textContent=root.DEAuthGuard.message()};updateGuard();setInterval(updateGuard,1000)}
// If SDK never emits initial session (e.g. interrupted connection), display recovery path.
setTimeout(()=>{if(!$('loading').hidden&&!checking){void checkMembership(true)}},4000);
})(typeof window==='undefined'?globalThis:window);
