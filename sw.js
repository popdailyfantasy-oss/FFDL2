'use strict';
// Installable shell with an offline notice only. Never cache league data,
// authentication callbacks, tokens, scripts, user pages, or API responses.
const CACHE='dynasty-elite-v186-offline',OFFLINE=new URL('offline.html',self.registration.scope).href;
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE).then(cache=>cache.add(new Request(OFFLINE,{cache:'reload'}))));
});
self.addEventListener('activate',event=>{
 event.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('dynasty-elite-v')&&k.endsWith('-offline')&&k!==CACHE).map(k=>caches.delete(k)))),self.clients.claim()]));
});
self.addEventListener('fetch',event=>{
 const r=event.request;
 if(r.method!=='GET'||r.mode!=='navigate'||!r.url.startsWith(self.registration.scope))return;
 event.respondWith(fetch(r,{cache:'no-store'}).catch(async()=>{
  const cached=await caches.match(OFFLINE,{cacheName:CACHE});
  return cached||new Response('Dynasty Elite is offline. Reconnect and reload.',{status:503,headers:{'Content-Type':'text/plain','Cache-Control':'no-store'}});
 }));
});
