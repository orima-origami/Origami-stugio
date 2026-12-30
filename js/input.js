// Pointer Events: pen and mouse are always allowed. Auto locks one-finger
// editing while a pen is active and for a short interval after pen activity.
import {state} from './state.js?v=2.6.3.1';
import {dist,pt} from './geometry.js?v=2.6.3.1';
import {$,rangeSelectionActive,rangeSelectionTools,isPaperTool} from './ui.js?v=2.6.3.1';
import * as v from './view.js?v=2.6.3.1';
import {beginMultiEndpointDrag,previewMultiEndpointDrag,finishMultiEndpointDrag} from './multi-tool.js?v=2.6.3.1';
import {beginPaperDrag,previewPaperDrag,finishPaperDrag} from './paper-tool.js?v=2.6.3.1';
import {EDIT_TOOLS} from './edit-transform.js?v=2.6.3.1';
import {click,showPreview,rangePreview,rangeFinish,translationDragActive,beginTranslationDrag,previewTranslationDrag,finishTranslationDrag,translationDragTap} from './tools.js?v=2.6.3.1';

export const PEN_LOCK_MS=8000;
const TAP_SLOP=4; // CSS pixels, independent of paper zoom
export function fingerAllowed(mode,penDown,lastPenAt,now){
  return mode==='touch'||(mode==='auto'&&!penDown&&now-lastPenAt>=PEN_LOCK_MS);
}
export function inputStatus(){
  const mode=state.inputMode,allow=fingerAllowed(mode,state.penDown,state.lastPenAt,performance.now());
  const text=mode==='touch'?'指・ペン両方':mode==='pen'?'ペン優先：指の作図OFF':allow?'自動：指・ペン両方':'自動：ペン優先に切り替え中';
  $('inputStatus').textContent=text;
}
export function bindInput(){
  const svg=$('canvas'),touches=new Map();
  let gesture=null,active=null,tap=null,gestureBlocked=false,penTimer=null;
  // Capture a revision at drag start so cancelling, changing mode or replacing
  // the drawing mid-drag cannot commit a stale selection on pointer release.
  const selectionCurrent=input=>input.kind===state.tool&&input.rangeRevision===state.rangeRevision&&input.lineSource===state.lines&&input.paperSource===state.paper&&input.startZoom===state.zoom&&input.startOffset.x===state.offset.x&&input.startOffset.y===state.offset.y;
  const rangeCurrent=input=>input.range&&selectionCurrent(input);
  const groupTap=input=>isPaperTool(input.kind)||rangeSelectionTools.includes(input.kind)||input.kind==='perpMulti'||input.kind==='delete'||input.kind==='mergePoint'||EDIT_TOOLS.includes(input.kind);
  const dragState=p=>({startScreen:p,rangeRevision:state.rangeRevision,lineSource:state.lines,paperSource:state.paper,startZoom:state.zoom,startOffset:{...state.offset}});
  const canTouch=()=>fingerAllowed(state.inputMode,state.penDown,state.lastPenAt,performance.now());
  function notePen(){
    state.lastPenAt=performance.now();clearTimeout(penTimer);inputStatus();
    penTimer=setTimeout(inputStatus,PEN_LOCK_MS+25);
  }
  const center=()=>{const [a,b]=[...touches.values()];return{p:pt((a.x+b.x)/2,(a.y+b.y)/2),d:dist(a,b)};};
  function clearGesturePreview(){v.clearPreview();}
  function beginGesture(e,p){
    const start=v.paperPoint(p),input={id:e.pointerId,kind:state.tool,start,last:p,pointerType:e.pointerType,...dragState(p),travelled:false,translation:translationDragActive()};
    if(isPaperTool(input.kind))input.paperDrag=beginPaperDrag(start);
    if(input.paperDrag){v.clearPreview();return input;}
    if(input.kind==='perpMulti')input.endpoint=beginMultiEndpointDrag(start);
    if(input.endpoint){
      v.clearPreview();
    }else if(input.translation){
      v.clearPreview();
      input.grab=beginTranslationDrag(start);
      if(input.grab)previewTranslationDrag(input.grab,start);
    }else if(input.kind!=='pan')showPreview(start);
    input.range=rangeSelectionActive(input.kind,state.pending)&&(!input.translation||!input.grab);
    return input;
  }
  function track(input,p){if(dist(input.startScreen,p)>=TAP_SLOP)input.travelled=true;}
  function begin(e,p){active=beginGesture(e,p);}
  function move(e,p){
    if(active?.id===e.pointerId){
      track(active,p);
      if(active.paperDrag){if(selectionCurrent(active)&&active.travelled)previewPaperDrag(active.paperDrag,v.paperPoint(p));return;}
      if(active.endpoint){if(selectionCurrent(active)&&active.travelled)previewMultiEndpointDrag(active.endpoint,v.paperPoint(p));return;}
      if(active.range){if(rangeCurrent(active)&&active.travelled)rangePreview(active.start,v.paperPoint(p));return;}
      if(active.translation){if(selectionCurrent(active)&&active.grab)previewTranslationDrag(active.grab,v.paperPoint(p));return;}
      if(active.kind==='pan'){state.offset.x+=p.x-active.last.x;state.offset.y+=p.y-active.last.y;active.last=p;v.transform();return;}
      if(groupTap(active)&&!selectionCurrent(active))return;
    }
    if(touches.size<2)showPreview(v.paperPoint(p));
  }
  function finishEdit(input,p){
    if(input.kind!==state.tool||(groupTap(input)&&!selectionCurrent(input))){clearGesturePreview();return;}
    if(input.paperDrag){
      const distance=dist(input.startScreen,p);
      if(selectionCurrent(input)&&distance>=TAP_SLOP)finishPaperDrag(input.paperDrag,v.paperPoint(p));
      else if(!input.travelled)click(input.start);
      clearGesturePreview();return;
    }
    if(input.endpoint){
      const distance=dist(input.startScreen,p);
      if(selectionCurrent(input)&&distance>=TAP_SLOP)finishMultiEndpointDrag(input.endpoint,v.paperPoint(p));
      else if(selectionCurrent(input)&&!input.travelled&&!Number.isFinite(state.pending?.multiEnd)){
        // A short tap near the start can still specify a short range.
        click(v.paperPoint(p));clearGesturePreview();
      }else clearGesturePreview();
      return;
    }
    const distance=dist(input.startScreen,p);
    if(input.range&&(input.travelled||distance>=TAP_SLOP)){
      if(rangeCurrent(input)&&distance>=TAP_SLOP)rangeFinish(input.start,v.paperPoint(p));
      else clearGesturePreview();
      return;
    }
    if(input.translation){
      if(input.grab&&distance>=TAP_SLOP)finishTranslationDrag(input.grab,v.paperPoint(p));
      else if(!input.travelled&&distance<TAP_SLOP)translationDragTap(input.start);
      clearGesturePreview();return;
    }
    if((isPaperTool(input.kind)||['perpMulti','delete','mergePoint'].includes(input.kind))&&(input.travelled||distance>=TAP_SLOP)){clearGesturePreview();return;}
    if(input.kind!=='pan'){
      click(v.paperPoint(p));
      // Mouse hover remains useful. On touch/pen release, remove only the
      // ephemeral cursor and retain the confirmed construction markers.
      if(input.pointerType==='mouse')showPreview(v.paperPoint(p));
      else clearGesturePreview();
    }
  }
  svg.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    e.preventDefault();
    const p=v.local(e);
    try{svg.setPointerCapture(e.pointerId);}catch{}
    if(e.pointerType==='touch'){
      touches.set(e.pointerId,p);
      if(touches.size>=2){
        gestureBlocked=true;tap=null;active=null;clearGesturePreview();
        gesture=touches.size===2?center():null;
      }else if(!gestureBlocked&&canTouch()&&!active){
        tap=beginGesture(e,p);
      }
      return;
    }
    if(e.pointerType==='pen'){
      state.penDown=true;notePen();
      // Never allow a palm or finger that was placed first to finish an edit.
      if(tap){tap=null;clearGesturePreview();}
    }
    if(touches.size>=2)return;
    begin(e,p);
  });
  svg.addEventListener('pointermove',e=>{
    const p=v.local(e);
    if(e.pointerType==='touch'){
      if(!touches.has(e.pointerId))return;
      touches.set(e.pointerId,p);e.preventDefault();
      if(touches.size===2){
        const current=center();
        if(gesture&&gesture.d>1) v.zoomAt(current.d/gesture.d,gesture.p,current.p);
        gesture=current;return;
      }
      if(tap?.id===e.pointerId&&touches.size===1&&!gestureBlocked&&canTouch()){
        track(tap,p);
        if(tap.paperDrag){if(selectionCurrent(tap)&&tap.travelled)previewPaperDrag(tap.paperDrag,v.paperPoint(p));}
        else if(tap.endpoint){if(selectionCurrent(tap)&&tap.travelled)previewMultiEndpointDrag(tap.endpoint,v.paperPoint(p));}
        else if(tap.range){if(rangeCurrent(tap)&&tap.travelled)rangePreview(tap.start,v.paperPoint(p));}
        else if(tap.translation){if(selectionCurrent(tap)&&tap.grab)previewTranslationDrag(tap.grab,v.paperPoint(p));}
        else if(tap.kind==='pan'){state.offset.x+=p.x-tap.last.x;state.offset.y+=p.y-tap.last.y;v.transform();}
        else if(!groupTap(tap)||selectionCurrent(tap))showPreview(v.paperPoint(p));
        tap.last=p;
      }
      return;
    }
    if(e.pointerType==='pen'&&(state.penDown||e.buttons===0))notePen();
    if(touches.size>=2)return;
    move(e,p);
  });
  function end(e,cancelled=false){
    if(e.pointerType==='pen'&&(state.penDown||active?.id===e.pointerId)){
      state.penDown=false;notePen();
    }
    if(e.pointerType==='touch'){
      if(!touches.has(e.pointerId))return;
      if(tap?.id===e.pointerId){
        if(!cancelled&&!gestureBlocked&&touches.size===1&&canTouch())finishEdit(tap,v.local(e));
        else clearGesturePreview();
        tap=null;
      }
      touches.delete(e.pointerId);
      gesture=touches.size===2?center():null;
      if(!touches.size)gestureBlocked=false;
      return;
    }
    if(active?.id===e.pointerId){
      const current=active;active=null;
      if(!cancelled&&touches.size<2)finishEdit(current,v.local(e));
      else clearGesturePreview();
    }
  }
  svg.addEventListener('pointerup',e=>end(e));
  svg.addEventListener('pointercancel',e=>end(e,true));
  svg.addEventListener('lostpointercapture',e=>end(e,true));
  svg.addEventListener('pointerleave',()=>{if(!active&&!tap)clearGesturePreview();});
  svg.addEventListener('wheel',e=>{e.preventDefault();v.clearPreview();v.zoomAt(Math.exp(-e.deltaY*.0015),v.local(e));},{passive:false});
  $('inputMode').addEventListener('change',()=>{
    tap=null;active=null;clearGesturePreview();inputStatus();
  });
  window.addEventListener('blur',()=>{touches.clear();gesture=null;active=null;tap=null;gestureBlocked=false;state.penDown=false;inputStatus();clearGesturePreview();});
  // Layout changes must not release an earlier pointer into new coordinates.
  // Keep tracked touches blocked until they lift; keep accepted construction.
  return ()=>{active=null;tap=null;gesture=null;gestureBlocked=touches.size>0;clearGesturePreview();};
}
