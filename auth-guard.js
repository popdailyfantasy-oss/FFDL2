(function(root){
'use strict';
// No passwords, tokens, email addresses, request bodies, headers or response
// bodies in storage. Only timestamps, reason labels and HTTP status numbers.
function createGuard({origin,fetcher,storage,now=()=>Date.now()}){
 const prefix='de1761-auth-guard:'+origin;
 let local={},last=null;
 function read(k){try{const v=storage?.getItem(prefix+':'+k);if(v!=null)return JSON.parse(v)}catch{}return local[k]}
 function write(k,v){local[k]=v;try{storage?.setItem(prefix+':'+k,JSON.stringify(v))}catch{}}
 function current(){const c=read('cooldown');return c&&Number.isFinite(c.until)&&c.until>now()?c:null}
 function pause(ms,reason){const old=current(),until=now()+ms;if(!old||until>old.until)write('cooldown',{until,reason});return current()}
 function remaining(){const c=current();return c?Math.ceil((c.until-now())/1000):0}
 function retryAfter(res){const raw=res.headers?.get('Retry-After');if(!raw)return 0;const n=Number(raw);if(Number.isFinite(n)&&n>=0)return n*1000;const date=Date.parse(raw);return Number.isFinite(date)?Math.max(0,date-now()):0}
 function synthetic(reason,refresh=false){
  last={status:429,reason};
  return new Response(JSON.stringify({code:'over_request_rate_limit',error_code:'over_request_rate_limit',msg:'Dynasty Elite authentication cooldown. Wait before retrying.'}),{status:refresh?503:429,headers:{'Content-Type':'application/json','Retry-After':String(Math.max(1,remaining()))}})
 }
 function locate(input){try{return new URL(typeof input==='string'?input:input?.url||String(input))}catch{return null}}
 async function guardedFetch(input,init){
  const url=locate(input);
  if(!url||url.origin!==origin)return fetcher(input,init);
  const auth=url.pathname.startsWith('/auth/v1/'),api=auth||url.pathname.startsWith('/rest/v1/');
  if(!api)return fetcher(input,init);
  const refresh=url.pathname==='/auth/v1/token'&&url.searchParams.get('grant_type')==='refresh_token';
  const active=current();if(active)return synthetic(active.reason,refresh);
  // Cap token endpoint bursts even if the provider's response is unreadable
  // (e.g. browser CORS/network failure). Shared storage is best-effort across tabs.
  if(url.pathname==='/auth/v1/token'){
   const t=now(),raw=read('tokens'),recent=Array.isArray(raw)?raw.filter(x=>Number.isFinite(x)&&x>t-60000&&x<=t):[];
   if(recent.length>=5){pause(Math.max(1000,recent[0]+60000-t),'local token request limit');return synthetic('local token request limit',refresh)}
   recent.push(t);write('tokens',recent);
  }
  try{
   const res=await fetcher(input,init);
   if(res.status===429){pause(Math.max(300000,retryAfter(res)),'provider HTTP 429');last={status:429,reason:'provider HTTP 429'};return synthetic('provider HTTP 429',refresh)}
   last={status:res.status,reason:'HTTP response'};return res;
  }catch(e){
   if(auth&&e?.name!=='AbortError'){pause(120000,'authentication network failure');last={status:null,reason:'authentication network failure'};}
   throw e;
  }
 }
 return {fetch:guardedFetch,remaining,info:()=>({cooldown:current(),last}),message:()=>{const c=current();if(!c)return '';const s=remaining();return 'Authentication requests paused for '+Math.ceil(s/60)+' minute'+(s>60?'s':'')+' ('+c.reason+'). Wait before trying again.'}};
}
if(typeof module==='object'&&module.exports){module.exports={createGuard};return}
try{
 const u=new URL(root.DYNASTY_AUTH_CONFIG?.url);
 if(u.protocol!=='https:'||!/^[a-z0-9-]+\.supabase\.co$/.test(u.hostname)||u.pathname!=='/'||u.search||u.hash||u.port||u.username||u.password)return;
 let storage;try{storage=root.localStorage}catch{}
 root.DEAuthGuard=createGuard({origin:u.origin,fetcher:root.fetch.bind(root),storage});
}catch{}
})(typeof window==='undefined'?globalThis:window);
