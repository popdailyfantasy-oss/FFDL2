(function(root){
'use strict';
const normal=x=>String(x||'').trim().toUpperCase().replace(/[- ]+/g,'_');
function injury(x){
 const raw=normal(x);
 if(['Q','QUESTIONABLE'].includes(raw))return {text:'Q',alert:true,known:true,title:'Questionable'};
 if(['D','DOUBTFUL'].includes(raw))return {text:'D',alert:true,known:true,title:'Doubtful'};
 if(['O','OUT'].includes(raw))return {text:'OUT',alert:true,known:true,title:'Out'};
 if(['IR','INJURY_RESERVE','INJURED_RESERVE'].includes(raw))return {text:'INJURY RESERVE',alert:true,known:true,title:'Injury reserve'};
 if(['ACTIVE','HEALTHY'].includes(raw))return {text:'',alert:false,known:true,title:'Active'};
 return {text:raw.replaceAll('_',' '),alert:false,known:false,title:raw};
}
function storyUrl(value){
 try{const u=new URL(typeof value==='string'?value:value?.href);if(u.protocol!=='https:'||!['espn.com','www.espn.com'].includes(u.hostname)||u.port||u.username||u.password||!/^\/(?:nfl|fantasy\/football)\/story\/_\/id\/\d+(?:\/[^?#]*)?$/.test(u.pathname))return null;return u.origin+u.pathname}catch{return null}
}
// Optional adapter: only explicit story links carried by the source. No
// reverse-engineered news id, invented breaking status or copied article body.
function news(player){
 const direct=player?.news, candidates=[...(Array.isArray(direct)?direct:Array.isArray(direct?.items)?direct.items:Array.isArray(direct?.articles)?direct.articles:direct?[direct]:[]),...(player?.latestNews?[player.latestNews]:[])];
 for(const v of candidates){
  if(!v||typeof v!=='object')continue;
  const url=storyUrl(v.url)||storyUrl(v.link)||storyUrl(v.links?.web)||storyUrl(v.links?.web?.href);
  if(url)return {url,headline:typeof v.headline==='string'?v.headline.slice(0,180):typeof v.title==='string'?v.title.slice(0,180):'ESPN player update',breaking:v.breaking===true||v.isBreaking===true};
 }
 return null;
}
function button(story,name){
 if(!storyUrl(story?.url))return null;
 const b=document.createElement('button');b.type='button';b.className='de-player-news'+(story.breaking?' de-player-news-breaking':'');b.textContent=story.breaking?'NEWS!':'News';b.title=(story.breaking?'Breaking news: ':'Player news: ')+name;b.setAttribute('aria-label',b.title);
 b.onclick=()=>{
  const old=document.getElementById('de-player-news-dialog');if(old)old.remove();
  const dialog=document.createElement('dialog');dialog.id='de-player-news-dialog';dialog.className='de-player-news-dialog';
  const title=document.createElement('h3');title.textContent=story.breaking?'Breaking news · '+name:'Player news · '+name;
  const text=document.createElement('p');text.textContent=story.headline;
  const a=document.createElement('a');a.href=story.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Read original ESPN story ↗';
  const close=document.createElement('button');close.type='button';close.textContent='Close';close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>{dialog.remove();b.focus()});
  dialog.append(title,text,a,close);document.body.append(dialog);if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
 };
 return b;
}
const api={injury,news,storyUrl,button};if(typeof module==='object'&&module.exports)module.exports=api;else root.DEPlayerSignals=api;
})(typeof window==='undefined'?globalThis:window);
