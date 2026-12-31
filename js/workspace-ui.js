// Workspace preferences and loupe geometry. No document geometry is changed.
import {MAX_GRID_DIVISION} from './paper-grid.js?v=2.7.10';
export const DEFAULT_FAVORITES=Object.freeze(['draw','multi','move','vertexMove']);
export const FAVORITE_TOOLS=Object.freeze(['draw','extend','bisector','angleMulti','perpBisector','perpMulti','perpendicular','parallel','divide','ratio','split','select','multi','typeSelect','chain','copy','move','mirror','rotate','rotateMove','vertexMove','mergePoint','delete','paperMove','paperCopy','paperRotate','paperScale','paperSplit','paperJoin','paperRect','paperEdge','paperVertex','paperInsert','paperRemove','pan']);
export const LOUPE_ZOOMS=Object.freeze([2,3,4]);
// Keep the same integer limits for the wheel, typed value and shortcuts.
export function normalizeGridDivision(value,fallback=16){
 const n=(typeof value==='number'||typeof value==='string'&&value.trim()!=='')?Number(value):NaN;
 const safe=Number.isFinite(fallback)?fallback:16;
 return Math.min(MAX_GRID_DIVISION,Math.max(1,Math.round(Number.isFinite(n)?n:safe)));
}
export function normalizeFavorites(value){
 if(!Array.isArray(value)||value.length!==4)return null;
 if(!value.every(s=>s===''||FAVORITE_TOOLS.includes(s)))return null;
 const used=value.filter(Boolean);
 return new Set(used).size===used.length?[...value]:null;
}
export function setFavorite(slots,index,tool){
 if(!normalizeFavorites(slots)||!Number.isInteger(index)||index<0||index>=slots.length||!(tool===''||FAVORITE_TOOLS.includes(tool)))return null;
 const next=[...slots],previous=next[index],other=tool?next.indexOf(tool):-1;
 if(other>=0&&other!==index)next[other]=previous;
 next[index]=tool;return next;
}
export function workspacePreferences(settings={}){
 return {
  favorites:normalizeFavorites(settings.favorites),
  panelLayout:['normal','swapped'].includes(settings.panelLayout)?settings.panelLayout:null,
  showFavorites:typeof settings.showFavorites==='boolean'?settings.showFavorites:null,
  showLoupe:typeof settings.showLoupe==='boolean'?settings.showLoupe:null,
  loupeZoom:LOUPE_ZOOMS.includes(settings.loupeZoom)?settings.loupeZoom:null
 };
}
// Screen-space position; never alter canvas zoom, offset or snapped coordinates.
// Prefer above the pointer, then sides/below. Avoid covering the input point.
export function loupeLayout(p,width,height,magnification){
 if(!p||![p.x,p.y,width,height,magnification].every(Number.isFinite)||!LOUPE_ZOOMS.includes(magnification)||p.x<0||p.y<0||p.x>width||p.y>height)return null;
 const margin=8,gap=24,size=Math.floor(Math.min(156,width-2*margin,height-2*margin));
 if(size<88)return null;
 const clamp=(x,max)=>Math.min(Math.max(x,margin),max-margin-size);
 const candidates=[[p.x-size/2,p.y-size-gap],[p.x+gap,p.y-size/2],[p.x-size-gap,p.y-size/2],[p.x-size/2,p.y+gap]];
 for(const [rawX,rawY] of candidates){
  const x=clamp(rawX,width),y=clamp(rawY,height);
  const dx=Math.max(x-p.x,0,p.x-x-size),dy=Math.max(y-p.y,0,p.y-y-size);
  if(Math.hypot(dx,dy)<14)continue;
  const span=size/magnification;
  return {x,y,size,viewBox:[p.x-span/2,p.y-span/2,span,span].join(' ')};
 }
 return null;
}

// A compact touch/pen/mouse picker with a continuous visual position and
// integer document values. Only the latest value in each input frame is
// published. The document is saved when a gesture settles.
export const GRID_WHEEL_ROW=28;
export function createDivisionWheel(wheel,track,onValue,{
 initial=16,requestFrame=fn=>requestAnimationFrame(fn),
 makeTick=()=>document.createElement('div'),
 reducedMotion=()=>!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
}={}){
 const row=GRID_WHEEL_ROW,limit=n=>Math.min(MAX_GRID_DIVISION,Math.max(1,n));
 const number=()=>normalizeGridDivision(position);
 const ticks=Array.from({length:MAX_GRID_DIVISION},(_,i)=>{
  const tick=makeTick();tick.className='divisionWheelTick';tick.textContent=String(i+1);return tick;
 });
 track.replaceChildren(...ticks);
 let position=normalizeGridDivision(initial),published=position,highlighted=0;
 let drag=null,gliding=false,queued=false,revision=0;
 function paint(){
  track.style.transform='translate3d(0,'+((2-position)*row)+'px,0)';
  const n=number();
  if(n!==highlighted){
   if(highlighted)ticks[highlighted-1].classList.toggle('active',false);
   ticks[n-1].classList.toggle('active',true);
   highlighted=n;wheel.setAttribute('aria-valuenow',String(n));
  }
 }
 function publish(){
  const n=number();
  if(n!==published){published=n;onValue(n,false);}
 }
 function queue(){
  if(queued)return;
  queued=true;const rev=revision;
  requestFrame(()=>{
   if(rev!==revision)return;
   queued=false;publish();
  });
 }
 function cancelWork(){revision++;drag=null;gliding=false;queued=false;}
 function setValue(n){cancelWork();position=normalizeGridDivision(n,published);published=position;paint();}
 function finish(n=number()){
  cancelWork();position=normalizeGridDivision(n,published);paint();published=position;onValue(position,true);
 }
 function settle(){if(drag||gliding||queued)finish();}
 function beginGlide(velocity){
  if(reducedMotion()||Math.abs(velocity)<.014||position<=1||position>=MAX_GRID_DIVISION){finish();return;}
  gliding=true;let last=null,elapsed=0;const rev=revision;
  function frame(timestamp){
   if(rev!==revision||!gliding)return;
   if(last===null)last=timestamp;
   const dt=Math.min(34,Math.max(0,timestamp-last));last=timestamp;elapsed+=dt;
   // Exponential deceleration, with a bounded duration and speed.
   const decay=Math.exp(-dt/260);
   const next=limit(position+velocity*260*(1-decay));velocity*=decay;
   position=next;paint();publish();
   if(Math.abs(velocity)<.004||position===1||position===MAX_GRID_DIVISION||elapsed>=1400){finish();return;}
   requestFrame(frame);
  }
  requestFrame(frame);
 }
 wheel.onpointerdown=e=>{
  if(drag||e.button!==undefined&&e.button!==0||!Number.isFinite(e.clientY))return;
  // Focusing may first commit a pending edit in the numeric input.
  // Start capture only after that synchronous change has updated the wheel.
  wheel.focus?.({preventScroll:true});
  cancelWork();
  // A second swipe stops the previous fling and starts from its current value.
  position=number();paint();publish();
  drag={id:e.pointerId,startY:e.clientY,y:e.clientY,time:e.timeStamp,velocity:0,moved:false};
  try{wheel.setPointerCapture?.(e.pointerId);}catch{}
  e.preventDefault();
 };
 wheel.onpointermove=e=>{
  if(!drag||e.pointerId!==drag.id||!Number.isFinite(e.clientY))return;
  if(!drag.moved&&Math.abs(e.clientY-drag.startY)<4)return;
  drag.moved=true;
  const previous=position;
  position=limit(position+(drag.y-e.clientY)/row);
  const dt=e.timeStamp-drag.time;
  if(dt>0)drag.velocity=Math.min(.25,Math.max(-.25,(position-previous)/dt));
  drag.y=e.clientY;drag.time=e.timeStamp;
  paint();queue();e.preventDefault();
 };
 wheel.onpointerup=e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const d=drag;drag=null;
  if(!d.moved){
   const rect=wheel.getBoundingClientRect();
   finish(position+Math.round((e.clientY-rect.top-rect.height/2)/row));
  }else if(e.timeStamp-d.time>100)finish();
  else beginGlide(d.velocity);
  e.preventDefault();
 };
 wheel.onpointercancel=wheel.onlostpointercapture=e=>{
  if(drag&&drag.id===e.pointerId)finish();
 };
 wheel.onwheel=e=>{
  if(!Number.isFinite(e.deltaY)||!e.deltaY)return;
  const amount=e.deltaMode===1?e.deltaY:e.deltaMode===2?e.deltaY*10:e.deltaY/row;
  const delta=Math.max(-32,Math.min(32,Math.round(amount)||Math.sign(amount)));
  finish(number()+delta);e.preventDefault();
 };
 wheel.onkeydown=e=>{
  const n=number();
  const next={ArrowUp:n+1,ArrowDown:n-1,PageUp:n+10,PageDown:n-10,Home:1,End:MAX_GRID_DIVISION}[e.key];
  if(typeof next==='number'){finish(next);e.preventDefault();}
 };
 paint();return {setValue,settle};
}
