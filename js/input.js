// Pointer events: pencil/mouse for editing, two fingers for viewport gestures.
import {state} from './state.js';
import {dist,pt} from './geometry.js';
import {$} from './ui.js';
import * as v from './view.js';
import {click,showPreview,rangePreview,rangeFinish} from './tools.js';
export function bindInput(){const svg=$('canvas'),touches=new Map();let gesture=null,active=null,last=null,tap=null;
 const center=()=>{const[a,b]=[...touches.values()];return{p:pt((a.x+b.x)/2,(a.y+b.y)/2),d:dist(a,b)};};
 function begin(e,p){active={id:e.pointerId,kind:state.tool,start:v.paperPoint(p),last:p};if(state.tool==='range')rangePreview(active.start,active.start);else if(state.tool!=='pan')click(v.paperPoint(p));if(!['range','pan'].includes(state.tool))showPreview(v.paperPoint(p));}
 function move(e,p){if(active?.id===e.pointerId){if(active.kind==='pan'){state.offset.x+=p.x-active.last.x;state.offset.y+=p.y-active.last.y;active.last=p;v.transform();return;}if(active.kind==='range'){rangePreview(active.start,v.paperPoint(p));return;}}showPreview(v.paperPoint(p));}
 svg.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();const p=v.local(e);last=p;try{svg.setPointerCapture(e.pointerId);}catch{}if(e.pointerType==='touch'){touches.set(e.pointerId,p);if(touches.size===2){gesture=center();tap=null;if(active&&active.id!==e.pointerId){active=null;v.clearPreview();}}else if(touches.size===1&&$('fingerDraw').checked){tap={id:e.pointerId,start:p,last:p,kind:state.tool};}else{tap=null;gesture=null;}return;}if(touches.size>=2)return;begin(e,p);});
 svg.addEventListener('pointermove',e=>{const p=v.local(e);last=p;if(e.pointerType==='touch'){if(!touches.has(e.pointerId))return;e.preventDefault();touches.set(e.pointerId,p);if(touches.size===2){const current=center();if(gesture&&gesture.d>1)v.zoomAt(current.d/gesture.d,gesture.p,current.p);gesture=current;return;}if(tap?.id===e.pointerId&&touches.size===1){if(tap.kind==='pan'){state.offset.x+=p.x-tap.last.x;state.offset.y+=p.y-tap.last.y;v.transform();}else if(tap.kind==='range'){rangePreview(v.paperPoint(tap.start),v.paperPoint(p));}tap.last=p;}return;}move(e,p);});
 function end(e,cancelled=false){if(e.pointerType==='touch'){if(tap?.id===e.pointerId&&touches.size===1&&!cancelled){const p=v.local(e);if(tap.kind==='range')rangeFinish(v.paperPoint(tap.start),v.paperPoint(p));else if(tap.kind!=='pan'&&dist(tap.start,p)<16){click(v.paperPoint(p));showPreview(v.paperPoint(p));}}if(tap?.id===e.pointerId)tap=null;touches.delete(e.pointerId);gesture=touches.size===2?center():null;return;}if(active?.id===e.pointerId){if(active.kind==='range'){if(!cancelled)rangeFinish(active.start,v.paperPoint(v.local(e)));else v.clearPreview();}active=null;}}
 svg.addEventListener('pointerup',e=>end(e));svg.addEventListener('pointercancel',e=>end(e,true));svg.addEventListener('lostpointercapture',e=>end(e,true));
 svg.addEventListener('wheel',e=>{e.preventDefault();v.zoomAt(Math.exp(-e.deltaY*.0015),v.local(e));},{passive:false});
}
