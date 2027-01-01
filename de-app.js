(function(root){
'use strict';
const doc=root.document,button=doc.getElementById('de-install-app'),panel=doc.getElementById('de-install-panel'),close=doc.getElementById('de-install-close'),instructions=doc.getElementById('de-install-instructions');
if(!button||!panel||!close||!instructions)return;
const standalone=()=>root.matchMedia('(display-mode: standalone)').matches||root.navigator.standalone===true;
let promptEvent=null;
function sync(){button.hidden=standalone();if(button.hidden)panel.hidden=true}
function details(){
 const ios=/iPad|iPhone|iPod/.test(root.navigator.userAgent)||(/Mac/.test(root.navigator.platform)&&root.navigator.maxTouchPoints>1);
 return ios?'Open this site in Safari. Tap Share → Add to Home Screen, enable Open as Web App if shown, then tap Add. Open Dynasty Elite from your home screen.': 'Open your browser menu and choose Install app or Add to Home screen. If the option is unavailable, use Chrome or Edge and try again once the page has loaded.';
}
root.addEventListener('beforeinstallprompt',event=>{event.preventDefault();promptEvent=event;sync()});
root.addEventListener('appinstalled',()=>{promptEvent=null;panel.hidden=true;button.hidden=true});
const mq=root.matchMedia('(display-mode: standalone)');mq.addEventListener?.('change',sync);
button.onclick=async()=>{
 if(promptEvent){
  const deferred=promptEvent;promptEvent=null;
  try{await deferred.prompt();const choice=await deferred.userChoice;if(choice?.outcome==='accepted'){panel.hidden=true;return}}catch{}
 }
 instructions.textContent=details();panel.hidden=false;close.focus();
};
close.onclick=()=>{panel.hidden=true;button.focus()};
sync();
if(root.isSecureContext&&'serviceWorker' in root.navigator){
 // Main document is the repository root (including GitHub Pages subpath).
 // The worker receives only same-scope navigations, never API requests.
 root.navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).catch(()=>{});
}
})(window);
