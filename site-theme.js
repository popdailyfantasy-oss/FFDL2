/* Site-wide, browser-local theme and same-origin presentation of existing Trade Lab. */
(()=>{
'use strict';
const STORAGE='ffdl-theme',frames=new Map();
const normalize=v=>v==='light'?'light':'dark';
let theme='dark';
try{theme=normalize(localStorage.getItem(STORAGE))}catch{}
const toggleButtons=()=>document.querySelectorAll('[data-theme-toggle]');
function sync(){
 document.documentElement.dataset.theme=theme;
 for(const b of toggleButtons()){b.textContent=theme==='dark'?'Light mode':'Dark mode';b.setAttribute('aria-label','Switch to '+(theme==='dark'?'light':'dark')+' mode');b.setAttribute('aria-pressed',String(theme==='light'))}
 for(const [frame,entry] of frames){
  if(!frame.isConnected){entry.observer?.disconnect();frames.delete(frame);continue}
  try{if(frame.contentDocument?.documentElement)frame.contentDocument.documentElement.dataset.theme=theme}catch{}
 }
}
function set(v,persist=true){theme=normalize(v);if(persist)try{localStorage.setItem(STORAGE,theme)}catch{}sync()}
document.documentElement.dataset.theme=theme;
function init(){
 for(const b of toggleButtons())if(!b.dataset.themeBound){b.dataset.themeBound='true';b.addEventListener('click',()=>set(theme==='dark'?'light':'dark'))}
 sync();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
window.addEventListener('storage',e=>{if(e.key===STORAGE)set(e.newValue,false)});
function enhanceCalculator(frame){
 if(!frame||frames.has(frame))return;
 const entry={observer:null,doc:null};
 frames.set(frame,entry);
 const onload=()=>{
  if(!frame.isConnected)return;
  let d,main;
  try{
   d=frame.contentDocument;
   if(!d||new URL(d.URL).origin!==location.origin||!new URL(d.URL).pathname.endsWith('/trade.html'))return;
   main=d.querySelector('main');
  }catch{return}
  if(!main)return;
  d.documentElement.dataset.theme=theme;
  const resize=()=>{
   if(!frame.isConnected){entry.observer?.disconnect();frames.delete(frame);return}
   // Use content height, not document viewport height; frame can shrink after removing assets.
   const h=Math.ceil(main.getBoundingClientRect().height+16);
   if(h>0&&Math.abs(h-frame.getBoundingClientRect().height)>3)frame.style.height=Math.max(480,h)+'px';
  };
  if(!d.getElementById('ffdl-lab-style')){
   const css=d.createElement('link');css.id='ffdl-lab-style';css.rel='stylesheet';css.href=new URL('trade-lab-theme.css?v=15.0',location.href).href;css.addEventListener('load',resize);d.head.append(css);
  }
  // Presentation only: move existing nodes, keep IDs and event handlers unchanged.
  if(!main.dataset.ffdlLayout){
   const section=id=>d.getElementById(id)?.closest('section');
   const contracts=section('contractStatus'),scoring=section('liveStatus'),settings=section('w1'),comparison=section('results');
   const sides=[section('a0'),section('a1')],grid=sides[0]?.parentElement;
   if(contracts&&scoring&&settings&&comparison&&sides.every(Boolean)&&grid){
    const method=[...main.querySelectorAll(':scope > section')].find(el=>el.querySelector('h2')?.textContent.includes('Methodology'));
    const title=main.querySelector('h1');if(title)title.textContent='Dynasty trade calculator';
    contracts.classList.add('lab-contract');comparison.classList.add('lab-results');
    for(let s=0;s<2;s++){
     const team=d.getElementById('team'+s),roster=d.getElementById('roster'+s),add=contracts.querySelector('button[onclick="addRoster('+s+')"]');
     if(team&&roster&&add){const box=d.createElement('div');box.className='lab-roster';const label=team.closest('label')||team;box.append(label,roster,add);sides[s].querySelector('h2').after(box)}
     sides[s].querySelector('.fields')?.classList.add('lab-add');
    }
    const empty=contracts.querySelector('.fields');if(empty&&!empty.children.length)empty.remove();
    contracts.after(comparison);comparison.after(grid);
    const collapse=(el,label,before=null)=>{
     if(!el)return;
     const detail=d.createElement('details');detail.className='lab-advanced';
     const summary=d.createElement('summary');summary.textContent=label;
     detail.append(summary);if(before)main.insertBefore(detail,before);else main.append(detail);detail.append(el);
    };
    collapse(scoring,'Scoring data and ESPN connection');collapse(settings,'Advanced valuation settings');collapse(method,'Methodology and limitations');
    main.dataset.ffdlLayout='1';
   }
  }
  if(entry.doc!==d){entry.observer?.disconnect();entry.doc=d;if(typeof ResizeObserver==='function'){entry.observer=new ResizeObserver(resize);entry.observer.observe(main)}}
  resize();
 };
 frame.addEventListener('load',onload);
 onload();
}
window.FFDLTheme={get:()=>theme,set,init,attachCalculator:enhanceCalculator};
})();
