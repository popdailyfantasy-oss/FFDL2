(function(root){
'use strict';
const PERSIST='dynasty-elite-v185-auth',LEGACY='dynasty-elite-v171-auth',MODE='de185-tab-session';
function usable(storage){try{storage.setItem('de185-probe','1');storage.removeItem('de185-probe');return true}catch{return false}}
function sessionOptions({local,tab,randomId}){
 // Separate storage keys prevent broadcast events from mixing temporary and persistent sessions.
 if(!usable(tab))throw Error('Browser session storage is unavailable.');
 let tabId=tab.getItem(MODE);
 if(!usable(local)&&!tabId){tabId=randomId();tab.setItem(MODE,tabId)}
 if(tabId&&!/^[a-zA-Z0-9-]{8,80}$/.test(tabId)){tabId=randomId();tab.setItem(MODE,tabId)}
 const temporary=!!tabId;
 return {storage:temporary?tab:local,storageKey:temporary?PERSIST+'-tab-'+tabId:PERSIST,temporary};
}
function optionsFor(mode,detectSessionInUrl){return {storage:mode.storage,storageKey:mode.storageKey,persistSession:true,autoRefreshToken:false,detectSessionInUrl:!!detectSessionInUrl,flowType:'implicit'}}
function isAuthRetry(e){return e?.status===429||[502,503,504].includes(e?.status)||e?.name==='AuthRetryableFetchError'||/rate limit|failed to fetch|network/i.test(String(e?.message||''))}
function createRefresh({client,guard,visible,online,now=()=>Date.now(),interval=45000}){
 let inFlight=null,last=-Infinity;
 return function tick(){
  if(inFlight)return inFlight;
  if(!visible()||!online()||guard?.remaining()>0||now()-last<interval)return Promise.resolve(null);
  last=now();
  // SDK getSession only rotates a token when necessary. Its auth lock serializes
  // concurrent readers across same-origin tabs; never call refreshSession in a loop.
  inFlight=Promise.resolve().then(()=>client.auth.getSession()).catch(()=>null).finally(()=>{inFlight=null});
  return inFlight;
 };
}
if(typeof module==='object'&&module.exports){module.exports={sessionOptions,optionsFor,createRefresh,isAuthRetry,PERSIST,MODE};return}
let mode,client;
try{
 let local;try{local=root.localStorage}catch{}
 mode=sessionOptions({local,tab:root.sessionStorage,randomId:()=>root.crypto.randomUUID()});
 // Never migrate a possibly stale refresh token from the old tab-only pilot.
 root.sessionStorage.removeItem(LEGACY);
}catch{}
function create(url,key,{detectSessionInUrl=false,headers}={}){
 if(!mode)throw Error('Browser storage is unavailable.');
 if(client)return client;
 if(!root.DEAuthGuard)throw Error('Authentication protection did not load.');
 client=root.supabase.createClient(url,key,{auth:optionsFor(mode,detectSessionInUrl),global:{fetch:root.DEAuthGuard.fetch,...(headers?{headers}:{})}});
 const tick=createRefresh({client,guard:root.DEAuthGuard,visible:()=>!root.document.hidden,online:()=>root.navigator.onLine!==false});
 const resume=()=>{void tick()};
 root.document.addEventListener('visibilitychange',resume);
 root.addEventListener('pageshow',resume);root.addEventListener('online',resume);
 root.setInterval(resume,60000);
 // On an account change in another tab, discard old private views before
 // any actions can be taken with the new user's credentials.
 let known=false,prior=null;
 client.auth.onAuthStateChange((event,s)=>{
  if(event==='INITIAL_SESSION'){known=true;prior=s?.user?.id||null;return}
  if(event==='SIGNED_OUT'){prior=null;return}
  if(event==='SIGNED_IN'&&s?.user?.id){
   const next=s.user.id;
   if(known&&prior&&prior!==next)root.setTimeout(()=>root.location.reload(),0);
   prior=next;
  }
 });
 return client;
}
function switchMode(temporary){
 if(!mode)throw Error('Browser storage is unavailable.');
 if(mode.storage.getItem(mode.storageKey))throw Error('Sign out before changing session mode.');
 if(temporary){root.sessionStorage.setItem(MODE,root.crypto.randomUUID())}
 else{if(!usable(root.localStorage))throw Error('Persistent browser storage is unavailable.');root.sessionStorage.removeItem(MODE)}
 root.location.reload();
}
root.DESession={create,switchMode,isAuthRetry,temporary:()=>mode?.temporary??true,hasStoredSession:()=>{try{return !!mode?.storage.getItem(mode.storageKey)}catch{return false}}};
})(typeof window==='undefined'?globalThis:window);
