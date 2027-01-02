(function(root){
'use strict';
const roles=['owner','commissioner'],positions=['QB','RB','WR','TE'];
const validId=x=>/^\d{1,13}$/.test(String(x))&&Number.isSafeInteger(Number(x))&&Number(x)>0;
function valid(data){
 if(!Array.isArray(data?.items)||data.items.length>200)return null;
 const seen=new Set(),out=[];
 for(const p of data.items){
  if(!validId(p?.id)||seen.has(String(p.id))||typeof p.name!=='string'||!p.name.trim()||p.name.length>120||!positions.includes(p.pos))return null;
  seen.add(String(p.id));out.push({id:String(p.id),name:p.name,pos:p.pos});
 }
 return out;
}
function controller(emit){
 let identity=null,api=null,epoch=0,flight=null,status='signedout',items=[],error='';
 const snapshot=()=>({status,items:items.map(p=>({...p})),error,busy:!!flight});
 const allowed=()=>identity&&roles.includes(identity.role)&&identity.franchiseId!=null;
 const notify=()=>emit(snapshot());
 function account(next){epoch++;flight=null;identity=next;items=[];error='';status=allowed()?'idle':'signedout';notify()}
 function connect(x){api=x}
 function task(operation,setLoading){
  if(flight||!allowed()||!api)return Promise.resolve(false);
  const tick=epoch;if(setLoading){status='loading';items=[]}error='';
  const work=Promise.resolve().then(()=>tick===epoch?operation():null).then(r=>{
   if(tick!==epoch)return false;if(r.error)throw r.error;const rows=valid(r.data);if(!rows)throw Error('Invalid response');
   items=rows;status='ready';return true;
  }).catch(()=>{if(tick===epoch){status='unavailable';items=[];error='Watchlist unavailable. Retry or ask the commissioner to install the update.'}return false})
  .finally(()=>{if(tick===epoch){flight=null;notify()}});
  flight=work;notify();return work;
 }
 function ensure(force=false){if(!allowed()||!api||flight||(!force&&status!=='idle'))return Promise.resolve(false);return task(()=>api.read(),true)}
 function toggle(p){
  if(status!=='ready'||flight||!validId(p?.id)||typeof p.name!=='string'||!positions.includes(p.pos))return Promise.resolve(false);
  const enabled=!items.some(x=>x.id===String(p.id));
  return task(()=>api.set({p_player:Number(p.id),p_enabled:enabled,p_name:p.name,p_position:p.pos}),false);
 }
 return {connect,account,ensure,toggle,snapshot};
}
if(typeof module==='object'&&module.exports){module.exports={controller,valid};return}
const api=controller(()=>root.dispatchEvent(new Event('de-watchlist-change')));
root.DEWatchlist=api;
})(typeof window==='undefined'?globalThis:window);
