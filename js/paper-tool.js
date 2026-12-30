// Paper outline editing; a gesture previews a candidate, never edits the
// document until release. Existing crease coordinates are immutable here.
import {state,replacePaper} from './state.js?v=2.6.3.1';
import {SIZE,EPS,MAX_PAPER_VERTICES,rectPaper,validatePaperChange,dist,sub,add,mul,dot,unit,normal,lerp,project,param,lineDist,pt,movePaperEdge,movePaperVertex,samePaper} from './geometry.js?v=2.6.3.1';
import {$,status,hints,isPaperTool} from './ui.js?v=2.6.3.1';
import {snapOnLineInfo,vertexData,snapRadius} from './snap.js?v=2.6.3.1';
import * as v from './view.js?v=2.6.3.1';

const reasons={shape:'凸多角形になるように変更してください（頂点3〜32個、座標は基準用紙の10倍以内）',outside:'折り線が用紙外に出るため変更できません'};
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
const paperSnap=p=>{
 if(!state.snap||!state.snapGrid)return p;
 // The outline may extend beyond the current sheet and reference square.
 // Use the same grid pitch there; never clamp the outline to the old sheet.
 const step=SIZE/state.grid,q=pt(Math.round(p.x/step)*step,Math.round(p.y/step)*step);
 return state.gridAlways||dist(p,q)<=state.snapTolerance/state.zoom?q:p;
};
function commit(raw,fit=false){
 const result=validatePaperChange(raw,state.lines,{allowOutside:state.allowOutside});
 if(!result.ok){v.clearPreview();status(reasons[result.reason]);return false;}
 if(!replacePaper(result.paper)){v.clearPreview();status('用紙に変更はありません');return false;}
 v.clearPreview();v.render();if(fit)v.fit();
 status('用紙の外周を変更しました。'+(hints[state.tool]||''));
 return true;
}
export function beginPaperDrag(raw){
 if(!['paperVertex','paperEdge'].includes(state.tool))return null;
 const paper=state.paper,kind=state.tool,index=kind==='paperVertex'?vertexAt(raw):edgeAt(raw);
 return index>=0?{paper,index,kind,raw}:null;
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
 const {paper:candidate,snap}=dragCandidate(drag,raw),result=validatePaperChange(candidate,state.lines,{allowOutside:state.allowOutside}),color=result.ok?'#16a34a':'#dc2626';
 v.clearPreview();
 v.el('polygon',{points:v.paperPoints(candidate),fill:'none',stroke:color,'stroke-width':2.5,'stroke-dasharray':'6 4','vector-effect':'non-scaling-stroke'},v.preview());
 const i=drag.index,q=candidate[i],r=6.5/state.zoom;
 v.el('circle',{cx:q.x,cy:q.y,r,fill:'#fff',stroke:color,'stroke-width':2,'vector-effect':'non-scaling-stroke'},v.preview());
 if(snap){state.snapTarget=snap;v.renderSnapTarget();}
 status(result.ok?'ドラッグを離して外周を確定':reasons[result.reason]);
}
export function finishPaperDrag(drag,raw){
 if(!drag||drag.paper!==state.paper||drag.kind!==state.tool)return false;
 return commit(dragCandidate(drag,raw).paper);
}
export function previewPaper(raw){
 const tool=state.tool;
 if(!isPaperTool(tool)||tool==='paperRect')return;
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
