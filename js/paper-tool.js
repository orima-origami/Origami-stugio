// Paper outline editing; a gesture previews a candidate, never edits the
// document until release. Existing crease coordinates are immutable here.
import {state,replacePaper,replaceDocument,choosePaper} from './state.js?v=2.6.7';
import {SIZE,EPS,MAX_PAPER_VERTICES,rectPaper,validatePaperChange,dist,sub,add,mul,dot,unit,normal,lerp,project,param,lineDist,pt,movePaperEdge,movePaperVertex,samePaper,inside,normalizePapers,clip} from './geometry.js?v=2.6.7';
import {$,status,hints,isPaperTool} from './ui.js?v=2.6.7';
import {snapOnLineInfo,vertexData,snapRadius,snapPointInfo,nearestLine} from './snap.js?v=2.6.7';
import * as v from './view.js?v=2.6.7';
import {splitPiece,movePiece,copyPiece,joinPieces} from './paper-ops.js?v=2.6.7';

import {defaultFrame,roundInFrame,normalizePaperGrids,restrictGrids} from './paper-grid.js?v=2.6.7';
const reasons={gridLimit:'グリッド領域が複雑すぎるため変更できません（最大64領域）',shape:'凸多角形になるように変更してください（頂点3〜32個、座標は基準用紙の10倍以内）',outside:'折り線が用紙外に出るため変更できません',overlap:'別の用紙と重なるか、外周が不正です',cut:'用紙を2つに分ける直線を指定してください',limit:'用紙は最大16枚、作業座標は基準用紙の10倍以内です',join:'別の用紙の辺を指定してください',length:'同じ長さの辺を指定してください',concave:'接続結果が凸多角形にならないため接続できません',conflict:'配置先に異なる属性の重複線があります',noop:'変更はありません'};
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
const paperSnap=(p,fixed=false)=>{
 if(!state.snap||!state.snapGrid)return p;
 // The outline may extend beyond the current sheet and reference square.
 // Use the same grid pitch there; never clamp the outline to the old sheet.
 const set=state.paperGrids[state.activePaperIndex];
 const frame=fixed||state.gridMode==='fixed'?defaultFrame():set.find(r=>r.mask&&inside(p,r.mask))||set[0]||defaultFrame();
 const q=roundInFrame(p,frame,state.grid);
 return state.gridAlways||dist(p,q)<=state.snapTolerance/state.zoom?q:p;
};
function validateOutline(raw){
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
 return indices.find(i=>inside(raw,state.papers[i]))??-1;
}
function choose(index){
 if(index<0){status('用紙をタップしてください');return;}
 choosePaper(index);v.clearPreview();v.render();status('用紙 '+(index+1)+' を選択。'+hints[state.tool]);
}
function commitPieces(result,message){
 if(!result.ok){status(reasons[result.reason]||'操作できません');return false;}
 if(!replaceDocument(result.papers,result.lines,result.index,result.grids)){status('変更はありません');return false;}
 v.clearPreview();v.render();status(message+'。'+hints[state.tool]);return true;
}
export function beginPaperDrag(raw){
 const kind=state.tool,paper=state.paper;
 if(['paperMove','paperCopy'].includes(kind)){
  const piece=paperAt(raw);if(piece<0)return null;
  const source=state.papers[piece],anchor=source.reduce((a,b)=>dist(a,raw)<dist(b,raw)?a:b);
  return {paper,kind,raw,piece,source,anchor};
 }
 if(!['paperVertex','paperEdge'].includes(kind))return null;
 const index=kind==='paperVertex'?vertexAt(raw):edgeAt(raw);
 return index>=0?{paper,index,kind,raw}:null;
}
const copying=kind=>kind==='paperCopy';
function moveCandidate(drag,raw){
 let offset=sub(raw,drag.raw),snap=null,anchor=drag.anchor;
 const isCopy=copying(drag.kind);
 if(state.snap){
  const targets=[],lines=[];
  for(let i=0;i<state.papers.length;i++){
   if(!isCopy&&i===drag.piece)continue;
   const paper=state.papers[i];
   if(state.snapVertices)for(const p of paper)targets.push({p,kind:'corner'});
   if(state.snapLines)paper.forEach((a,j)=>lines.push({a,b:paper[(j+1)%paper.length]}));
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
   for(const l of lines)consider(source,{p:project(aim,l),kind:'line'});
   if(state.snapLines)for(const l of state.lines){
    const p=project(aim,l);
    if(isCopy||!inside(p,drag.source))consider(source,{p,kind:'line'});
   }
  }
  snap=point&&(!projection||point.error<=Math.min(tolerance,5/state.zoom)||point.error<=projection.error+EPS)?point:projection;
  if(snap){anchor=snap.source;offset=sub(snap.p,anchor);}
  else if(state.snapGrid){
   const aim=add(anchor,offset);
   if($('paperPlacementSnap')?.value==='vertex'){
    const p=paperSnap(aim,true);
    const q=roundInFrame(aim,defaultFrame(),state.grid);
    if(dist(p,q)<=EPS){offset=sub(p,anchor);snap={p,kind:'grid'};}
   }else{
    // Quantize displacement, not the absolute corner location. An
    // off-grid cut or freely moved sheet therefore does not jump.
    const set=state.paperGrids[drag.piece],angle=state.gridMode==='paper'?(set[0]?.angle||0):0;
    const q=roundInFrame(offset,{origin:pt(0,0),angle},state.grid);
    if(state.gridAlways||dist(offset,q)<=tolerance){offset=q;snap={p:add(anchor,q),kind:'grid-step'};}
   }
  }
 }
 const op=isCopy?copyPiece:movePiece;
 const result=op(state.papers,state.lines,drag.piece,offset,{autoSplit:state.autoSplit,grids:state.paperGrids});
 return {offset,snap,anchor:add(anchor,offset),outline:drag.source.map(p=>add(p,offset)),result};
}
// Use only real current crease geometry (no deleted lines or self-attraction
// from the outline being edited). Grid snapping remains the fallback.
function creaseVertices(){
 return vertexData().filter(v=>v.kind!=='corner');
}
function vertexSnap(raw){
 const options=[];
 if(state.snapVertices)options.push(...creaseVertices());
 if(state.snapLines)for(const l of state.lines)options.push({p:project(raw,l),kind:'line'});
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
 if(state.snapVertices)for(const v of creaseVertices())addTarget(v.p,v.kind);
 if(state.snapLines){
  const aim=add(anchor,mul(n,offset)),d=unit(sub(b,a));
  for(const l of state.lines){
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
function dragCandidate(drag,raw){
 const {paper,index,kind}=drag;
 const delta=sub(raw,drag.raw),a=paper[index];
 if(kind==='paperVertex'){
  const p=add(a,delta),snap=state.snap?vertexSnap(p):null;
  return {paper:movePaperVertex(paper,index,snap?.p||paperSnap(p)),snap};
 }
 const b=paper[(index+1)%paper.length],n=unit(normal(sub(b,a)));
 let offset=dot(delta,n);
 const snap=state.snap?edgeSnap(a,b,project(drag.raw,{a,b}),n,offset):null;
 if(snap)offset+=snap.correction;
 else if(state.snap&&state.snapGrid){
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
  if(snap){state.snapTarget=snap;v.renderSnapTarget();}
  else v.mark(anchor,color);
  status(result.ok?'離すと用紙・折り線・用紙グリッドを'+(copying(drag.kind)?'コピー':'移動'):reasons[result.reason]);return;
 }
 const {paper:candidate,snap}=dragCandidate(drag,raw),result=validateOutline(candidate),color=result.ok?'#16a34a':'#dc2626';
 v.clearPreview();
 v.el('polygon',{points:v.paperPoints(candidate),fill:'none',stroke:color,'stroke-width':2.5,'stroke-dasharray':'6 4','vector-effect':'non-scaling-stroke'},v.preview());
 const i=drag.index,q=candidate[i],r=6.5/state.zoom;
 v.el('circle',{cx:q.x,cy:q.y,r,fill:'#fff',stroke:color,'stroke-width':2,'vector-effect':'non-scaling-stroke'},v.preview());
 if(snap){state.snapTarget=snap;v.renderSnapTarget();}
 status(result.ok?'ドラッグを離して外周を確定':reasons[result.reason]);
}
export function finishPaperDrag(drag,raw){
 if(!drag||drag.paper!==state.paper||drag.kind!==state.tool)return false;
 if(['paperMove','paperCopy'].includes(drag.kind))return commitPieces(moveCandidate(drag,raw).result,copying(drag.kind)?'用紙をコピーしました':'用紙を移動しました');
 return commit(dragCandidate(drag,raw).paper);
}
function previewPolygon(p,color='#16a34a',shade=false){v.el('polygon',{points:v.paperPoints(p),fill:shade?color:'none','fill-opacity':shade ? .10 : 0,stroke:color,'stroke-width':2.5,'stroke-dasharray':'6 4','vector-effect':'non-scaling-stroke'},v.preview());}
function hitEdge(raw,exclude=-1){
 let best=null,d=radius();
 const indices=state.papers.map((_,i)=>i).sort((a,b)=>Number(b===state.activePaperIndex)-Number(a===state.activePaperIndex));
 for(const piece of indices){
  if(piece===exclude)continue;const p=state.papers[piece];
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
function joinPreview(raw){
 const target=state.pending?.joinTarget,h=hitEdge(raw,target?.piece??-1);
 if(!h)return;v.highlight(h.line);
 if(!target)return;
 const result=joinPieces(state.papers,state.lines,target,h,{autoSplit:state.autoSplit,grids:state.paperGrids});
 if(result.ok){previewPolygon(result.papers[result.index]);v.previewPaperGrid(result.moved,result.movingGrids);for(const l of result.placed||[])v.ghost(l);status('タップで辺を接続');}
 else status(reasons[result.reason]||'接続できません');
}
export function previewPaper(raw){
 const tool=state.tool;
 if(!isPaperTool(tool)||tool==='paperRect')return;
 if(['paperSelect','paperMove','paperCopy'].includes(tool)){const i=paperAt(raw);if(i>=0)previewPolygon(state.papers[i],'#7c3aed');return;}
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
 if(['paperSelect','paperMove','paperCopy'].includes(tool)){choose(paperAt(raw));return;}
 if(tool==='paperSplit'){
  if(splitMode()==='points'&&!state.pending?.points?.length){
   state.pending={points:[snapPointInfo(raw).p]};status('分離直線の2点目を指定');return;
  }
  const guide=splitGuide(raw);if(!guide){status('基準線分をタップしてください');return;}
  commitPieces(splitPiece(state.papers,state.lines,state.activePaperIndex,guide.a,guide.b,{grids:state.paperGrids}),'用紙を2枚に分離しました');return;
 }
 if(tool==='paperJoin'){
  const target=state.pending?.joinTarget,h=hitEdge(raw,target?.piece??-1);
  if(!h){status(target?'別の用紙の辺を指定':'動かさない用紙の辺を指定');return;}
  if(!target){state.pending={joinTarget:{piece:h.piece,edge:h.edge},points:[]};v.renderPaperHandles();status('接続して移動させる用紙の辺を指定');return;}
  commitPieces(joinPieces(state.papers,state.lines,target,h,{autoSplit:state.autoSplit,grids:state.paperGrids}),'用紙を接続しました');return;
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
 const grids=state.paperGrids.map((r,i)=>i===index?[{...(set[0]||defaultFrame()),mask:null}]:r);
 if(!replaceDocument(state.papers,state.lines,index,grids))return false;
 v.clearPreview();v.render();status('選択中の用紙グリッドを統一しました');return true;
}
