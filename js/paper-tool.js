// Paper outline editing; a gesture previews a candidate, never edits the
// document until release. Existing crease coordinates are immutable here.
import {state,replacePaper} from './state.js?v=2.6.3';
import {SIZE,EPS,MAX_PAPER_VERTICES,rectPaper,validatePaperChange,dist,sub,add,mul,dot,unit,normal,lerp,project,param,lineDist,pt,movePaperEdge,movePaperVertex,samePaper} from './geometry.js?v=2.6.3';
import {$,status,hints,isPaperTool} from './ui.js?v=2.6.3';
import {snapOnLineInfo} from './snap.js?v=2.6.3';
import * as v from './view.js?v=2.6.3';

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
 const result=validatePaperChange(raw,state.lines);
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
function dragCandidate(drag,raw){
 const {paper,index,kind}=drag;
 const delta=sub(raw,drag.raw),a=paper[index];
 if(kind==='paperVertex')return movePaperVertex(paper,index,paperSnap(add(a,delta)));
 const n=unit(normal(sub(paper[(index+1)%paper.length],a)));
 let offset=dot(delta,n);
 const moved=add(a,mul(n,offset)),snapped=paperSnap(moved);
 if(state.snap&&state.snapGrid){
  // For an axis-aligned side this snaps the moving coordinate exactly.
  // For other sides project the lattice correction onto its normal, so
  // the side never rotates.
  offset+=dot(sub(snapped,moved),n);
 }
 return movePaperEdge(paper,index,offset);
}
export function previewPaperDrag(drag,raw){
 if(!drag||drag.paper!==state.paper||drag.kind!==state.tool)return;
 const candidate=dragCandidate(drag,raw),result=validatePaperChange(candidate,state.lines),color=result.ok?'#16a34a':'#dc2626';
 v.clearPreview();
 v.el('polygon',{points:v.paperPoints(candidate),fill:'none',stroke:color,'stroke-width':2.5,'stroke-dasharray':'6 4','vector-effect':'non-scaling-stroke'},v.preview());
 const i=drag.index,q=candidate[i],r=6.5/state.zoom;
 v.el('circle',{cx:q.x,cy:q.y,r,fill:'#fff',stroke:color,'stroke-width':2,'vector-effect':'non-scaling-stroke'},v.preview());
 status(result.ok?'ドラッグを離して外周を確定':reasons[result.reason]);
}
export function finishPaperDrag(drag,raw){
 if(!drag||drag.paper!==state.paper||drag.kind!==state.tool)return false;
 return commit(dragCandidate(drag,raw));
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
