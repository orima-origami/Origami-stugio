// Paper outline editing; a gesture previews a candidate, never edits the
// document until release or explicit Apply. Outline edits leave creases intact;
// whole-sheet transforms carry the crease geometry and the material lattice.
import {state,gridSnapEnabled,replacePaper,replaceDocument,choosePaper,paperEditable,visibleLines,visibleBoundary,changePaperSettings,canChangeLines} from './state.js?v=2.7.10';
import {SIZE,EPS,MAX_PAPER_VERTICES,rectPaper,validatePaperChange,dist,sub,add,mul,dot,unit,normal,lerp,project,param,lineDist,pt,movePaperEdge,movePaperVertex,samePaper,inside,onBoundary,normalizePapers,clip,intersection,workRect,paperEdgeLock,paperVertexLock,scaleOutline,validWorkPoint,paperCenter} from './geometry.js?v=2.7.10';
import {$,status,hints,isPaperTool,paperListOpen} from './ui.js?v=2.7.10';
import {snapOnLineInfo,vertexData,snapRadius,snapPointInfo,nearestLine} from './snap.js?v=2.7.10';
import * as v from './view.js?v=2.7.10';
import {splitPiece,movePiece,copyPiece,joinPieces,transformPiece,matchingFactor} from './paper-ops.js?v=2.7.10';

import {defaultFrame,roundInFrame,normalizePaperGrids,restrictGrids,frameScale,frameDivision,toGrid,MAX_GRID_DIVISION} from './paper-grid.js?v=2.7.10';
const reasons={locked:'用紙がロック中または非表示です。用紙設定を変更してください',shapeLocked:'形状を維持できる範囲でドラッグしてください',gridLimit:'用紙グリッドの領域数・倍率・座標が上限を超えています（最大64領域、格子倍率1〜10000%）',scale:'倍率は1〜10000%の範囲で指定し、極端に短い線分を作らないようにしてください',shape:'凸多角形になるように変更してください（頂点3〜32個、座標は基準用紙の10倍以内）',outside:'折り線が用紙外に出るため変更できません',overlap:'別の用紙と重なるか、外周が不正です',cut:'用紙を2つに分ける直線を指定してください',limit:'用紙は最大16枚、作業座標は基準用紙の10倍以内です',join:'別の用紙の辺を指定してください',length:'同じ長さの辺を指定してください',concave:'接続結果が凸多角形にならないため接続できません',conflict:'配置先に異なる属性の重複線があります',noop:'変更はありません'};
const radius=()=>16/Math.max(state.zoom,1e-9);
const vertexAt=(raw,paper=state.paper)=>{
 let i=-1,best=radius();
 paper.forEach((p,j)=>{const d=dist(raw,p);if(d<best){i=j;best=d;}});
 return i;
};
const edgeAt=(raw,paper=state.paper)=>{
 let i=-1,best=radius();
 paper.forEach((a,j)=>{const d=lineDist(raw,{a,b:paper[(j+1)%paper.length]});if(d<best){i=j;best=d;}});
 return i;
};
const outlineFrame=(p,fixed=false)=>{
 // The outline may extend beyond the current sheet and reference square.
 // Use the same grid pitch there; never clamp the outline to the old sheet.
 const set=state.paperGrids[state.activePaperIndex];
 return fixed||state.gridMode==='fixed'?defaultFrame():set.find(r=>r.mask&&inside(p,r.mask))||set[0]||defaultFrame();
};
const paperSnap=(p,fixed=false)=>{
 if(!state.snap||!gridSnapEnabled())return p;
 const q=roundInFrame(p,outlineFrame(p,fixed),state.grid);
 return state.gridAlways||dist(p,q)<=state.snapTolerance/state.zoom?q:p;
};
function validateOutline(raw){
 if(!paperEditable(state.activePaperIndex))return {ok:false,reason:'locked'};
 const r=validatePaperChange(raw,state.lines,{allowOutside:true});
 if(!r.ok)return r;
 const papers=state.papers.map((p,i)=>i===state.activePaperIndex?r.paper:p);
 if(!normalizePapers(papers))return {ok:false,reason:'overlap'};
 const grids=state.paperGrids.map((set,i)=>i===state.activePaperIndex?restrictGrids(set,r.paper):set);
 if(!normalizePaperGrids(grids,papers))return {ok:false,reason:'gridLimit'};
 if(!state.allowOutside&&state.lines.some(l=>!inside(l.a,papers)||!inside(l.b,papers)))return {ok:false,reason:'outside'};
 return r;
}
function commit(raw,fit=false){
 const result=validateOutline(raw);
 if(!result.ok){v.clearPreview();status(reasons[result.reason]);return false;}
 if(!replacePaper(result.paper)){v.clearPreview();status('用紙に変更はありません');return false;}
 v.clearPreview();v.render();if(fit)v.fit();
 status('用紙の外周を変更しました。'+(hints[state.tool]||''));
 return true;
}
function paperAt(raw){
 const indices=state.papers.map((_,i)=>i).sort((a,b)=>Number(b===state.activePaperIndex)-Number(a===state.activePaperIndex));
 return indices.find(i=>state.paperSettings[i].visible&&inside(raw,state.papers[i]))??-1;
}
function choose(index){
 if(!Number.isInteger(index)||index<0||index>=state.papers.length){status('用紙をタップしてください');return false;}
 choosePaper(index);v.clearPreview();v.render();status('用紙 '+(index+1)+' を選択。'+(hints[state.tool]||''));return true;
}
// Explicit selection remains available from the list during every operation.
// Changing the active sheet cancels a pending plan but never changes tools,
// crease geometry, the selected fold lines or undo history.
export function selectPaperFromList(index){
 if(!Number.isInteger(index)||index<0||index>=state.papers.length)return false;
 if(index===state.activePaperIndex)return true;
 if(!choose(index))return false;
 if(state.tool==='paperRotate'||(state.tool==='paperScale'&&!scalingByEdge()))previewPaperTransform();
 return true;
}
// An inactive sheet can be selected with a blank tap while the paper list
// is open and a different tool persists. Real crease hits or an unfinished
// operation retain their normal meaning; the explicit selector is always
// available in those cases.
export function passivePaperSelection(raw){
 if(isPaperTool(state.tool)||state.tool==='multi'||!paperListOpen()||state.pending||nearestLine(raw))return false;
 const index=paperAt(raw);
 return index>=0&&index!==state.activePaperIndex&&selectPaperFromList(index);
}

function commitPieces(result,message){
 if(!result.ok){status(reasons[result.reason]||'操作できません');return false;}
 const settings=result.paperSources?.map(i=>state.paperSettings[i]);
 if(!replaceDocument(result.papers,result.lines,result.index,result.grids,settings)){status('変更できません。ロック中・非表示の用紙も確認してください');return false;}
 v.clearPreview();v.render();status(message+'。'+hints[state.tool]);return true;
}
export function beginPaperDrag(raw){
 const kind=state.tool,paper=state.paper;
 if(['paperMove','paperCopy'].includes(kind)){
  const piece=paperAt(raw);if(piece<0)return null;
  if(!paperEditable(piece)){status(reasons.locked);return null;}
  const source=state.papers[piece],anchor=source.reduce((a,b)=>dist(a,raw)<dist(b,raw)?a:b);
  return {paper,kind,raw,piece,source,anchor};
 }
 if(!['paperVertex','paperEdge'].includes(kind))return null;
 if(!paperEditable(state.activePaperIndex)){status(reasons.locked);return null;}
 const index=kind==='paperVertex'?vertexAt(raw):edgeAt(raw);
 if(index<0)return null;
 const lock=state.preservePaperShape?(kind==='paperVertex'?paperVertexLock(paper,index):paperEdgeLock(paper,index)):null;
 return {paper,index,kind,raw,lock};
}
const copying=kind=>kind==='paperCopy';
function moveCandidate(drag,raw){
 let offset=sub(raw,drag.raw),snap=null,anchor=drag.anchor;
 const isCopy=copying(drag.kind);
 if(state.snap){
  const targets=[],lines=[];
  for(let i=0;i<state.papers.length;i++){
   if(!state.paperSettings[i].visible||!isCopy&&i===drag.piece)continue;
   const paper=state.papers[i];
   if(state.snapVertices)for(const p of paper)targets.push({p,kind:'corner',targetPiece:i});
   if(state.snapLines)paper.forEach((a,j)=>lines.push({a,b:paper[(j+1)%paper.length],targetPiece:i}));
  }
  if(state.snapVertices)for(const v of creaseVertices())if(isCopy||!inside(v.p,drag.source))targets.push(v);
  const tolerance=snapRadius();
  // Every corner is eligible for an exact match, not merely the corner
  // nearest the finger. Apply a single translation to the whole sheet.
  let point=null,projection=null;
  const consider=(source,target)=>{
   const error=dist(add(source,offset),target.p);
   if(error>tolerance)return;
   const candidate={...target,source,error};
   if(target.kind==='line'){
    if(!projection||error<projection.error-EPS)projection=candidate;
   }else if(!point||error<point.error-EPS)point=candidate;
  };
  for(const source of drag.source){
   const aim=add(source,offset);
   for(const t of targets)consider(source,t);
   for(const l of lines)consider(source,{p:project(aim,l),kind:'line',targetLine:l,targetPiece:l.targetPiece});
   if(state.snapLines)for(const l of visibleLines()){
    const p=project(aim,l);
    if(isCopy||!inside(p,drag.source))consider(source,{p,kind:'line',targetLine:l});
   }
  }
  snap=point&&(!projection||point.error<=Math.min(tolerance,5/state.zoom)||point.error<=projection.error+EPS)?point:projection;
  if(snap){anchor=snap.source;offset=sub(snap.p,anchor);}
  else if(gridSnapEnabled()){
   const aim=add(anchor,offset);
   if($('paperPlacementSnap')?.value==='vertex'){
    const p=paperSnap(aim,true);
    const q=roundInFrame(aim,defaultFrame(),state.grid);
    if(dist(p,q)<=EPS){offset=sub(p,anchor);snap={p,kind:'grid'};}
   }else{
    // Quantize displacement, not the absolute corner location. An
    // off-grid cut or freely moved sheet therefore does not jump.
    const set=state.paperGrids[drag.piece],frame=state.gridMode==='paper'?(set[0]||defaultFrame()):defaultFrame();
    const q=roundInFrame(offset,{origin:pt(0,0),angle:frame.angle,scale:frameScale(frame),division:frame.division},state.grid);
    if(state.gridAlways||dist(offset,q)<=tolerance){offset=q;snap={p:add(anchor,q),kind:'grid-step'};}
   }
  }
 }
 const op=isCopy?copyPiece:movePiece;
 let result=op(state.papers,state.lines,drag.piece,offset,{autoSplit:state.autoSplit,grids:state.paperGrids});
 if(result.ok&&!canChangeLines(result.lines))result={ok:false,reason:'locked'};
 return {offset,snap,anchor:add(anchor,offset),outline:drag.source.map(p=>add(p,offset)),result};
}
// Use only real current crease geometry (no deleted lines or self-attraction
// from the outline being edited). Grid snapping remains the fallback.
function creaseVertices(){
 return vertexData().filter(v=>v.kind!=='corner');
}
function fixedOutlineVertices(){
 // Crossings with the changing outline are not stationary snap targets.
 // Keep actual crease endpoints and crease-crease intersections, plus
 // crossings with other sheets that do not also touch the moving outline.
 return [...vertexData(state.lines,false),...vertexData().filter(v=>v.kind==='boundary-intersection'&&!onBoundary(v.p,state.paper))];
}
function vertexSnap(raw){
 const options=[];
 if(state.snapVertices)options.push(...fixedOutlineVertices());
 if(state.snapLines)for(const l of visibleLines())options.push({p:project(raw,l),kind:'line',targetLine:l});
 return options.filter(c=>dist(raw,c.p)<=snapRadius()).sort((a,b)=>{
  const rank=c=>c.kind==='line'?1:0;
  return rank(a)-rank(b)||dist(raw,a.p)-dist(raw,b.p);
 })[0]||null;
}
function edgeSnap(a,b,anchor,n,offset){
 const start=add(a,mul(n,offset)),end=add(b,mul(n,offset)),m={a:start,b:end};
 const radius=snapRadius(),options=[];
 const addTarget=(p,kind)=>{
  const t=param(p,m);if(t<-1e-9||t>1+1e-9)return;
  const q=project(p,m),error=dist(p,q);
  if(error>radius)return;
  // A point on or very near the finite moved side constrains only the
  // normal coordinate. Tangential position and edge orientation stay fixed.
  const correction=dot(sub(p,q),n);
  options.push({p,kind,correction,error});
 };
 if(state.snapVertices)for(const v of fixedOutlineVertices())addTarget(v.p,v.kind);
 if(state.snapLines){
  const aim=add(anchor,mul(n,offset)),d=unit(sub(b,a));
  for(const l of visibleLines()){
   const e=unit(sub(l.b,l.a));if(!e)continue;
   // Parallel lines can align with any overlapping part of the edge,
   // including when the dragged midpoint lies beyond the target segment.
   if(Math.abs(dot(d,e))>1-1e-9){
    const length=dist(start,end),t0=dot(sub(l.a,start),d),t1=dot(sub(l.b,start),d);
    const lo=Math.max(0,Math.min(t0,t1)),hi=Math.min(length,Math.max(t0,t1));
    if(hi>=lo-EPS)addTarget(project(add(start,mul(d,(lo+hi)/2)),l),'line');
   }else for(const p of [start,end,aim]){
    const projected=project(p,l);
    if(dist(p,projected)<=radius)addTarget(projected,'line');
   }
  }
 }
 return options.sort((a,b)=>a.error-b.error||Number(a.kind==='line')-Number(b.kind==='line'))[0]||null;
}
// Snap a shape-locked vertex only to points on its fixed scaling ray.
// In particular, never label a point as snapped if it was projected away
// from the actual target in order to preserve the shape.
function lockedVertexSnap(aim,{pivot,axis}){
 const guide=clip(pivot,axis,true,'U',workRect);
 if(!guide)return null;
 const tolerance=snapRadius(),options=[];
 const consider=(p,kind)=>{
  if(dot(sub(p,pivot),axis)>EPS&&lineDist(p,guide)<=EPS&&dist(aim,p)<=tolerance)
   options.push({p,kind,error:dist(aim,p)});
 };
 if(state.snapVertices)for(const v of fixedOutlineVertices())consider(v.p,v.kind);
 if(state.snapLines)for(const l of visibleLines()){
  const q=intersection(guide,l);
  if(q)consider(q,'line');
  else consider(project(aim,l),'line');
 }
 const best=options.sort((a,b)=>a.error-b.error||Number(a.kind==='line')-Number(b.kind==='line'))[0];
 if(best)return best;
 if(!gridSnapEnabled())return null;
 // Intersect the ray with the grid in its own coordinate frame. The lattice
 // extends beyond the original outline, just as in free outline edits.
 const frame=outlineFrame(aim),p=toGrid(pivot,frame),q=toGrid(aim,frame),
       d=sub(toGrid(add(pivot,axis),frame),p),step=SIZE/frameDivision(frame,state.grid),grid=[];
 for(const k of ['x','y']){
  if(Math.abs(d[k])<1e-10)continue;
  const nearest=Math.round(q[k]/step);
  for(let j=nearest-1;j<=nearest+1;j++){
   const t=(j*step-p[k])/d[k];
   if(t<=EPS)continue;
   const target=add(pivot,mul(axis,t));
   if(lineDist(target,guide)>EPS)continue;
   const g=toGrid(target,frame);
   const exact=['x','y'].every(k=>Math.abs(g[k]/step-Math.round(g[k]/step))<1e-8);
   grid.push({p:target,kind:exact?'grid':'grid-line',error:dist(aim,target)});
  }
 }
 const closest=grid.sort((a,b)=>a.error-b.error)[0];
 return closest&&(state.gridAlways||closest.error<=tolerance)?closest:null;
}
function lockedCandidate(drag,delta){
 const {paper,index,kind,lock}=drag,{pivot}=lock;
 const a=paper[index];
 if(kind==='paperVertex'){
  const {axis,span}=lock,raw=add(a,delta),t=dot(sub(raw,pivot),axis);
  if(t<=EPS)return {paper:null,snap:null};
  const aim=add(pivot,mul(axis,t)),snap=state.snap?lockedVertexSnap(aim,lock):null;
  const factor=(snap?dot(sub(snap.p,pivot),axis):t)/span;
  return {paper:scaleOutline(paper,pivot,factor),snap};
 }
 const {n,height}=lock,b=paper[(index+1)%paper.length],offset=dot(delta,n);
 const make=o=>scaleOutline(paper,pivot,1-o/height);
 const next=make(offset);
 if(!next)return {paper:null,snap:null};
 if(state.snap){
  const j=(index+1)%paper.length,start=next[index],end=next[j];
  const anchor=lerp(start,end,Math.max(0,Math.min(1,param(drag.raw,{a,b}))));
  const snap=edgeSnap(start,end,anchor,n,0);
  if(snap){
   const corrected=make(offset+snap.correction);
   if(corrected&&lineDist(snap.p,{a:corrected[index],b:corrected[j]})<=EPS)
    return {paper:corrected,snap};
  }
  if(gridSnapEnabled()){
   const q=paperSnap(start);
   return {paper:make(offset+dot(sub(q,start),n)),snap:null};
  }
 }
 return {paper:next,snap:null};
}
function dragCandidate(drag,raw){
 const {paper,index,kind}=drag;
 const delta=sub(raw,drag.raw),a=paper[index];
 if(drag.lock)return lockedCandidate(drag,delta);
 if(kind==='paperVertex'){
  const p=add(a,delta),snap=state.snap?vertexSnap(p):null;
  return {paper:movePaperVertex(paper,index,snap?.p||paperSnap(p)),snap};
 }
 const b=paper[(index+1)%paper.length],n=unit(normal(sub(b,a)));
 let offset=dot(delta,n);
 const snap=state.snap?edgeSnap(a,b,project(drag.raw,{a,b}),n,offset):null;
 if(snap)offset+=snap.correction;
 else if(state.snap&&gridSnapEnabled()){
  const moved=add(a,mul(n,offset)),snapped=paperSnap(moved);
  offset+=dot(sub(snapped,moved),n);
 }
 return {paper:movePaperEdge(paper,index,offset),snap};
}
export function previewPaperDrag(drag,raw){
 if(!drag||drag.paper!==state.paper||drag.kind!==state.tool)return;
 if(['paperMove','paperCopy'].includes(drag.kind)){
  const {outline,result,snap,anchor}=moveCandidate(drag,raw);v.clearPreview();
  const color=result.ok?'#16a34a':'#dc2626';
  previewPolygon(outline,color,true);
  if(result.ok)v.previewPaperGrid(outline,result.grids[result.index]);
  for(const l of result.placed||[])v.ghost(l);
  if(snap){state.snapTarget=snap;if(state.showSnapTarget&&Number.isInteger(snap.targetPiece))previewPolygon(state.papers[snap.targetPiece],'#008ba5');v.renderSnapTarget();}
  else v.mark(anchor,color);
  status(result.ok?'離すと用紙・折り線・用紙グリッドを'+(copying(drag.kind)?'コピー':'移動'):reasons[result.reason]);return;
 }
 const {paper:candidate,snap}=dragCandidate(drag,raw),result=candidate?validateOutline(candidate):{ok:false,reason:'shapeLocked'},color=result.ok?'#16a34a':'#dc2626';
 v.clearPreview();
 if(!candidate){previewPolygon(drag.paper,color);status(reasons[result.reason]);return;}
 if(drag.lock)v.mark(drag.lock.pivot,'#7c3aed');
 v.el('polygon',{points:v.paperPoints(candidate),fill:'none',stroke:color,'stroke-width':2.5,'stroke-dasharray':'6 4','vector-effect':'non-scaling-stroke'},v.preview());
 const i=drag.index,q=candidate[i],r=6.5/state.zoom;
 v.el('circle',{cx:q.x,cy:q.y,r,fill:'#fff',stroke:color,'stroke-width':2,'vector-effect':'non-scaling-stroke'},v.preview());
 if(snap){state.snapTarget=snap;v.renderSnapTarget();}
 status(result.ok?'ドラッグを離して外周を確定':reasons[result.reason]);
}
export function finishPaperDrag(drag,raw){
 if(!drag||drag.paper!==state.paper||drag.kind!==state.tool)return false;
 if(['paperMove','paperCopy'].includes(drag.kind))return commitPieces(moveCandidate(drag,raw).result,copying(drag.kind)?'用紙をコピーしました':'用紙を移動しました');
 const {paper}=dragCandidate(drag,raw);
 if(!paper){v.clearPreview();status(reasons.shapeLocked);return false;}
 return commit(paper);
}
function previewPolygon(p,color='#16a34a',shade=false){v.el('polygon',{points:v.paperPoints(p),fill:shade?color:'none','fill-opacity':shade ? .10 : 0,stroke:color,'stroke-width':2.5,'stroke-dasharray':'6 4','vector-effect':'non-scaling-stroke'},v.preview());}
function hitEdge(raw,exclude=-1){
 let best=null,d=radius();
 const indices=state.papers.map((_,i)=>i).sort((a,b)=>Number(b===state.activePaperIndex)-Number(a===state.activePaperIndex));
 for(const piece of indices){
  if(piece===exclude||!state.paperSettings[piece].visible)continue;const p=state.papers[piece];
  for(let edge=0;edge<p.length;edge++){
   const l={a:p[edge],b:p[(edge+1)%p.length]},n=lineDist(raw,l);
   if(n<d-EPS){best={piece,edge,line:l};d=n;}
  }
 }
 return best;
}
const splitMode=()=> $('paperSplitMethod')?.value==='line'?'line':'points';
function splitGuide(raw){
 if(splitMode()==='line')return nearestLine(raw)?.line||null;
 const first=state.pending?.points?.[0],p=snapPointInfo(raw).p;
 return first?{a:first,b:p}:null;
}
function cutPreview(raw){
 const guide=splitGuide(raw);
 if(!guide){if(splitMode()==='points')v.mark(snapPointInfo(raw).p);return;}
 const l=clip(guide.a,sub(guide.b,guide.a),false,'U',state.paper);
 if(l)v.svgLine(l,v.preview(),'#d97706',2.6,'5 4');
}
const joinOptions=()=>({autoSplit:state.autoSplit,grids:state.paperGrids,scaleToFit:$('paperJoinScale')?.checked===true});
const percent=k=>Number((k*100).toFixed(6))+'%';
function joinPreview(raw){
 const target=state.pending?.joinTarget,h=hitEdge(raw,target?.piece??-1);
 if(!h)return;v.highlight(h.line);
 if(!target)return;
 const result=paperEditable(target.piece)&&paperEditable(h.piece)?joinPieces(state.papers,state.lines,target,h,joinOptions()):{ok:false,reason:'locked'};
 if(result.ok){previewPolygon(result.papers[result.index]);v.previewPaperGrid(result.moved,result.movingGrids);for(const l of result.placed||[])v.ghost(l);status('タップで辺を接続'+(joinOptions().scaleToFit?'（移動側 '+percent(result.factor)+'）':''));}
 else status(reasons[result.reason]||'接続できません');
}
const scalingByEdge=()=>state.tool==='paperScale'&&$('paperScaleMethod')?.value!=='percent';
const readNumber=id=>{
 const raw=String($(id)?.value??'').trim();
 return raw===''?NaN:Number(raw);
};
const pivotMode=()=>$('paperPivotMode')?.value==='point'?'point':'center';
function withPivot(plan){
 if(!plan||pivotMode()==='center')return plan;
 const p=state.pending?.paperPivot;
 return validWorkPoint(p)?{...plan,pivot:p}:null;
}
export function pickPaperPivot(){
 if(!['paperRotate','paperScale'].includes(state.tool)||pivotMode()!=='point')return false;
 if(scalingByEdge()&&!state.pending?.scaleSource){status('先に基準辺と変換する辺を指定してください');return false;}
 state.pending={...state.pending,paperPivot:null,pivotPick:true,transformPlan:null};state.rangeRevision++;
 v.clearPreview();v.renderPaperOptions();v.renderPaperHandles();status('変換の基準点をタップしてください');return true;
}
export function changePaperPivotMode(){
 if(!['paperRotate','paperScale'].includes(state.tool))return;
 state.pending={...(state.pending||{}),paperPivot:null,pivotPick:false,transformPlan:null};
 if(pivotMode()==='point')pickPaperPivot();
 else previewPaperTransform();
 v.renderPaperOptions();v.renderPaperHandles();
}
function planFromControls(){
 if(state.tool==='paperRotate')return withPivot({index:state.activePaperIndex,factor:1,degrees:readNumber('paperRotateAngle')});
 if(state.tool!=='paperScale')return null;
 if(scalingByEdge()){
  const target=state.pending?.scaleTarget,source=state.pending?.scaleSource;
  const factor=matchingFactor(state.papers,target,source);
  return factor===null?null:withPivot({index:source.piece,factor,degrees:0});
 }
 return withPivot({index:state.activePaperIndex,factor:readNumber('paperScalePercent')/100,degrees:0});
}
function resultFor(plan){
 if(!paperEditable(plan.index))return {ok:false,reason:'locked'};
 const r=transformPiece(state.papers,state.lines,plan.index,{...plan,autoSplit:state.autoSplit,grids:state.paperGrids});
 return r.ok&&!canChangeLines(r.lines)?{ok:false,reason:'locked',moved:r.moved}:r;
}
export function previewPaperTransform(){
 if(!['paperScale','paperRotate'].includes(state.tool))return false;
 const plan=planFromControls();
 state.pending={...(state.pending||{}),transformPlan:plan};
 state.rangeRevision++;v.clearPreview();v.renderPaperOptions();v.renderPaperHandles();
 if(!plan){if(pivotMode()==='point'&&(!scalingByEdge()||state.pending?.scaleSource))return pickPaperPivot()&&false;status('基準辺と変換する用紙の辺を指定してください');return false;}
 const r=resultFor(plan);
 status(r.ok?'プレビュー：'+(state.tool==='paperScale'?'倍率 '+percent(plan.factor):'回転 '+plan.degrees+'°')+'。適用で確定':reasons[r.reason]||'変換できません');
 return r.ok;
}
export function applyPaperTransform(){
 if(!['paperScale','paperRotate'].includes(state.tool))return false;
 const plan=planFromControls();if(!plan){if(pivotMode()==='point'&&(!scalingByEdge()||state.pending?.scaleSource))return pickPaperPivot()&&false;status('基準辺と変換する用紙の辺を指定してください');return false;}
 return commitPieces(resultFor(plan),state.tool==='paperScale'?'用紙を拡大縮小しました（'+percent(plan.factor)+'）':'用紙を回転しました（'+plan.degrees+'°）');
}
function scaleMatchClick(raw){
 const target=state.pending?.scaleTarget,h=hitEdge(raw,target?.piece??-1);
 if(!h){status(target?'拡大縮小する別の用紙の辺を指定':'基準の用紙の辺を指定');return;}
 const ref={piece:h.piece,edge:h.edge};
 if(target&&!paperEditable(h.piece)){status(reasons.locked);return;}
 if(!target){
  state.pending={scaleTarget:ref};state.rangeRevision++;v.renderPaperOptions();v.renderPaperHandles();
  status('拡大縮小する別の用紙の辺を指定');return;
 }
 state.pending={scaleTarget:target,scaleSource:ref};previewPaperTransform();
}
// Give the current tool's actual hit targets priority over selection.
// A tap on another sheet's body otherwise selects it without changing tools.
function paperSwitchAt(raw){
 const index=paperAt(raw),tool=state.tool;
 if(index<0||index===state.activePaperIndex)return -1;
 if(tool==='paperJoin'&&hitEdge(raw,state.pending?.joinTarget?.piece??-1))return -1;
 if(scalingByEdge()&&hitEdge(raw,state.pending?.scaleTarget?.piece??-1))return -1;
 if(tool==='paperSplit'){
  // Do not steal the second point of a cut, even on another sheet.
  if(splitMode()==='points'&&state.pending?.points?.length)return -1;
  // A real crease crossing the selected sheet is a valid cutting line.
  if(splitMode()==='line'){
   const l=nearestLine(raw)?.line;
   if(l&&clip(l.a,sub(l.b,l.a),false,'U',state.paper))return -1;
  }
 }
 if(['paperEdge','paperInsert'].includes(tool)&&edgeAt(raw)>=0)return -1;
 if(['paperVertex','paperRemove'].includes(tool)&&vertexAt(raw)>=0)return -1;
 return index;
}
export function previewPaper(raw){
 const tool=state.tool;
 if(!isPaperTool(tool))return;
 if(['paperRotate','paperScale'].includes(tool)&&state.pending?.pivotPick){const snap=snapPointInfo(raw);v.mark(snap.p,'#7c3aed');state.snapTarget=snap;v.renderSnapTarget();return;}
 const index=paperSwitchAt(raw);
 if(index>=0){previewPolygon(state.papers[index],'#7c3aed');return;}
 if(tool==='paperRect')return;
 if(!paperEditable(state.activePaperIndex)&&['paperEdge','paperVertex','paperInsert','paperRemove','paperSplit'].includes(tool))return;
 if(['paperMove','paperCopy'].includes(tool)){const i=paperAt(raw);if(i>=0)previewPolygon(state.papers[i],'#7c3aed');return;}
 if(tool==='paperRotate'||tool==='paperScale'){
  if(scalingByEdge()){const h=hitEdge(raw,state.pending?.scaleTarget?.piece??-1);if(h)v.highlight(h.line);}
  else{const i=paperAt(raw);if(i>=0)previewPolygon(state.papers[i],'#7c3aed');}
  return;
 }
 if(tool==='paperSplit'){cutPreview(raw);return;}
 if(tool==='paperJoin'){joinPreview(raw);return;}
 if(tool==='paperVertex'||tool==='paperRemove'){
  const i=vertexAt(raw);if(i<0)return;
  const p=state.paper[i];v.mark(p,tool==='paperRemove'?'#d97706':'#7c3aed');
  return;
 }
 const i=edgeAt(raw);if(i<0)return;
 const l={a:state.paper[i],b:state.paper[(i+1)%state.paper.length]};
 v.highlight(l);
 if(tool==='paperInsert')v.mark(snapOnLineInfo(raw,l).p,'#7c3aed');
}
export function clickPaper(raw){
 const tool=state.tool;
 if(['paperRotate','paperScale'].includes(tool)&&state.pending?.pivotPick){const p=snapPointInfo(raw).p;if(!validWorkPoint(p))return;state.pending={...state.pending,paperPivot:p,pivotPick:false};previewPaperTransform();return;}
 const index=paperSwitchAt(raw);
 if(index>=0){selectPaperFromList(index);return;}
 if(['paperMove','paperCopy'].includes(tool)){choose(paperAt(raw));return;}
 if(tool==='paperRotate'||tool==='paperScale'){
  if(scalingByEdge()){scaleMatchClick(raw);return;}
  const index=paperAt(raw);if(index<0){status('変換する用紙をタップしてください');return;}
  choose(index);previewPaperTransform();return;
 }
 if(tool==='paperSplit'){
  if(splitMode()==='points'&&!state.pending?.points?.length){
   state.pending={points:[snapPointInfo(raw).p]};status('分離直線の2点目を指定');return;
  }
  const guide=splitGuide(raw);if(!guide){status('基準線分をタップしてください');return;}
  commitPieces(paperEditable(state.activePaperIndex)?splitPiece(state.papers,state.lines,state.activePaperIndex,guide.a,guide.b,{grids:state.paperGrids}):{ok:false,reason:'locked'},'用紙を2枚に分離しました');return;
 }
 if(tool==='paperJoin'){
  const target=state.pending?.joinTarget,h=hitEdge(raw,target?.piece??-1);
  if(!h){status(target?'別の用紙の辺を指定':'動かさない用紙の辺を指定');return;}
  if(!paperEditable(h.piece)){status(reasons.locked);return;}
  if(!target){state.pending={joinTarget:{piece:h.piece,edge:h.edge},points:[]};v.renderPaperHandles();status('接続して移動させる用紙の辺を指定');return;}
  const r=paperEditable(target.piece)&&paperEditable(h.piece)?joinPieces(state.papers,state.lines,target,h,joinOptions()):{ok:false,reason:'locked'};
  commitPieces(r,'用紙を接続しました'+(r.ok&&joinOptions().scaleToFit?'（移動側 '+percent(r.factor)+'）':''));return;
 }
 if(tool==='paperInsert'){
  if(state.paper.length>=MAX_PAPER_VERTICES){status('外周の頂点は最大32個です');return;}
  const i=edgeAt(raw);if(i<0){status(hints[tool]);return;}
  const l={a:state.paper[i],b:state.paper[(i+1)%state.paper.length]},p=snapOnLineInfo(raw,l).p;
  if(dist(p,l.a)<=EPS||dist(p,l.b)<=EPS){status('既存の頂点とは異なる位置を指定してください');return;}
  const next=[...state.paper];next.splice(i+1,0,p);commit(next);return;
 }
 if(tool==='paperRemove'){
  const i=vertexAt(raw);
  if(i<0){status(hints[tool]);return;}
  if(state.paper.length<=3){status('用紙には3個以上の頂点が必要です');return;}
  commit(state.paper.filter((_,j)=>i!==j));return;
 }
 if(isPaperTool(tool))status(hints[tool]);
}
export function applyPaperRect(){
 if(state.tool!=='paperRect')return;
 const values=['paperLeft','paperRight','paperBottom','paperTop'].map(id=>String($(id).value).trim()).map(x=>x===''?NaN:Number(x));
 const [left,right,bottom,top]=values,k=SIZE/state.grid;
 if(values.some(x=>!Number.isFinite(x))||right<=left||top<=bottom){status('右端＞左端、上端＞下端の有効な数値を入力してください');return;}
 commit(rectPaper(left*k,SIZE-top*k,right*k,SIZE-bottom*k),true);
}
export function resetPaper(){
 if(!isPaperTool(state.tool))return;
 const next=rectPaper();
 if(samePaper(next,state.paper)){v.renderPaperOptions(true);status('既に基準の正方形です');return;}
 commit(next,true);
}

// After joining dissimilar regions, this explicit undoable action fills the
// selected piece with a single lattice, keeping its first frame.
export function unifyPaperGrid(){
 if(!isPaperTool(state.tool)||state.gridMode!=='paper')return false;
 const index=state.activePaperIndex,set=state.paperGrids[index];
 if(!paperEditable(index)){status(reasons.locked);return false;}
 const grids=state.paperGrids.map((r,i)=>i===index?[{...(set[0]||defaultFrame()),mask:null}]:r);
 if(!replaceDocument(state.papers,state.lines,index,grids))return false;
 v.clearPreview();v.render();status('選択中の用紙グリッドを統一しました');return true;
}

// Division override is material-grid metadata. Joined regions retain their
// independent origins/rotations and overrides until explicitly changed.
export function applyPaperDivision(inherit=false){
 const index=state.activePaperIndex;
 if(!paperEditable(index)||state.gridMode!=='paper'){status('表示中・ロック解除済みの用紙追従グリッドを選択してください');return false;}
 const value=Number($('paperDivision').value);
 if(!inherit&&(!Number.isInteger(value)||value<1||value>MAX_GRID_DIVISION)){status('分割数は1〜'+MAX_GRID_DIVISION+'の整数を指定してください');return false;}
 const set=state.paperGrids[index];
 if(!set.length){status('先に選択用紙のグリッドを統一してください');return false;}
 const grids=state.paperGrids.map((r,i)=>i===index?r.map(frame=>{const next={...frame};if(inherit)delete next.division;else next.division=value;return next;}):r);
 if(!replaceDocument(state.papers,state.lines,index,grids)){status('分割数に変更はありません');return false;}
 v.clearPreview();v.render();status(inherit?'共通分割数に戻しました':'選択用紙の分割数を '+value+' に変更しました');return true;
}
