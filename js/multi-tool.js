// Interactive multi-section workflow. Accepted base points, common range
// and transient drag previews are separate from the actual crease pattern.
import {workPaper} from './geometry.js?v=2.6.3.1';
import {state} from './state.js?v=2.6.3.1';
import {EPS,dist,add,sub} from './geometry.js?v=2.6.3.1';
import {snapPoint,snapOnLine} from './snap.js?v=2.6.3.1';
import {isMultiTool,partsKey,normalizeParts,angleGuideSets,perpendicularGuideSet,nearestGuide,offsetOnGuide,generateMultiLines,at,fitPerpendicularRange} from './multidivision.js?v=2.6.3.1';
import * as v from './view.js?v=2.6.3.1';
import {status} from './ui.js?v=2.6.3.1';

const required=tool=>tool==='angleMulti'?3:2;
const count=tool=>state[partsKey(tool)];
function build(tool,points,n){
 if(tool==='angleMulti')return angleGuideSets(...points,n,workPaper(state.allowOutside));
 const set=perpendicularGuideSet(...points,n,workPaper(state.allowOutside));return set?[set]:[];
}
function readyHint(tool,s){
 if(tool==='perpMulti'&&s.points.length===1)return '等分の基準2点目を指定（1点目はドラッグで調整可能）';
 if(!s.multiSets?.length)return '作図できるガイドがありません。操作取消から指定し直してください';
 if(tool==='angleMulti')return s.multiSets.length>1?'方向と長さをガイド上で指定':'多等分線の長さをガイド上で指定';
 if(Number.isFinite(s.multiEnd))return '紫色の基準1・2点目、橙色の始点・青色の終点をドラッグで調整し、作図確定';
 return Number.isFinite(s.multiStart)?'作図範囲の終点を指定（基準点・始点はドラッグで調整可能）':'作図範囲の始点をガイド上で指定（基準点はドラッグで調整可能）';
}
export function setMultiCount(value){
 if(!isMultiTool(state.tool))return;
 const key=partsKey(state.tool),n=normalizeParts(value,state[key]);
 if(state[key]===n)return;
 state[key]=n;
 state.rangeRevision++; // invalidate a live endpoint gesture
 const s=state.pending;
 if(s?.points.length===required(state.tool)){
  s.multiSets=build(state.tool,s.points,n);
  delete s.multiStart;delete s.multiEnd;delete s.first;delete s.last;delete s.multiStartGuide;delete s.multiEndGuide;
  status(readyHint(state.tool,s));
 }
 v.clearPreview();
}
function target(raw,s){
 const hit=nearestGuide(s.multiSets||[],raw);
 if(!hit)return null;
 const p=snapOnLine(raw,hit.guide.line);
 return {...hit,p,offset:offsetOnGuide(hit.set,hit.guide,p)};
}
function rangeDraft(s,key,offset,guide){
 return {...s,[key]:offset,[key+'Guide']:s.multiSets[0].guides.indexOf(guide),[key==='multiStart'?'first':'last']:at(guide,offset)};
}
function validRange(s){
 return Number.isFinite(s.multiStart)&&Number.isFinite(s.multiEnd)&&Math.abs(s.multiStart-s.multiEnd)>EPS;
}
export function clickMulti(raw,finishGeometry){
 const tool=state.tool,s=state.pending||(state.pending={points:[]});
 if(s.points.length<required(tool)){
  const p=snapPoint(raw);
  if(s.points.length&&dist(p,s.points.at(-1))<=EPS){status('異なる点を指定');return;}
  const points=[...s.points,p];
  if(points.length===required(tool)){
   const sets=build(tool,points,count(tool));
   if(!sets.length){status('作図できない点です。最後の点を指定し直してください');return;}
   s.points=points;s.multiSets=sets;
   status(readyHint(tool,s));return;
  }
  s.points=points;
  status(tool==='angleMulti'?(points.length===1?'角の頂点を指定':'角の3点目を指定'):readyHint(tool,s));
  return;
 }
 // Perpendicular ranges are not committed by the second endpoint tap.
 // The user can reposition either common endpoint before confirming.
 if(tool==='perpMulti'&&Number.isFinite(s.multiEnd)){status(readyHint(tool,s));return;}
 const hit=target(raw,s);
 if(!hit){status(readyHint(tool,s));return;}
 if(tool==='perpMulti'){
  const key=Number.isFinite(s.multiStart)?'multiEnd':'multiStart';
  if(key==='multiEnd'&&Math.abs(hit.offset-s.multiStart)<=EPS){status('長さが0にならない位置を指定してください');return;}
  Object.assign(s,rangeDraft(s,key,hit.offset,hit.guide));
  status(readyHint(tool,s));return;
 }
 const lines=generateMultiLines(hit.set,0,hit.offset,state.attribute,state.alternateFolds);
 if(!lines.length){status('長さが0にならない位置を指定してください');return;}
 finishGeometry([...state.lines,...lines],[],lines.length+'本の多等分線を作図しました');
}
export function applyPerpMultiRange(finishGeometry){
 const s=state.pending;
 if(state.tool!=='perpMulti'||!s?.multiSets?.[0]||!validRange(s))return false;
 const lines=generateMultiLines(s.multiSets[0],s.multiStart,s.multiEnd,state.attribute,state.alternateFolds);
 if(!lines.length)return false;
 return finishGeometry([...state.lines,...lines],[],lines.length+'本の多等分線を作図しました');
}
// Hit the closest base or range handle. A range handle stays on its guide;
// a base handle follows ordinary point snapping and regenerates every guide.
export function beginMultiEndpointDrag(raw){
 const s=state.pending,set=s?.multiSets?.[0];
 if(state.tool!=='perpMulti'||!s?.points.length)return null;
 let best=null,d=14/Math.max(state.zoom,1e-9);
 const common={pending:s,points:s.points,set,raw,start:s.multiStart,end:s.multiEnd};
 function hit(point,info){
  const distance=dist(point,raw);
  if(distance<d){d=distance;best={...common,...info,point};}
 }
 s.points.forEach((point,index)=>hit(point,{kind:'base',index}));
 for(const key of ['multiStart','multiEnd']){
  if(!Number.isFinite(s[key]))continue;
  for(const guide of set.guides)hit(at(guide,s[key]),{kind:'range',guide,key});
 }
 return best;
}
function current(grab){
 const s=state.pending;
 return state.tool==='perpMulti'&&s===grab.pending&&s.points===grab.points&&s.multiSets?.[0]===grab.set&&s.multiStart===grab.start&&s.multiEnd===grab.end;
}
function baseDraft(s,index,p){
 const points=[...s.points];points[index]=p;
 if(points.length===1)return {...s,points};
 const set=perpendicularGuideSet(...points,count('perpMulti'),workPaper(state.allowOutside));
 if(!set)return null;
 const [start,end]=fitPerpendicularRange(set,s.multiStart,s.multiEnd);
 let draft={...s,points,multiSets:[set]};
 for(const [key,offset] of [['multiStart',start],['multiEnd',end]]){
  if(!Number.isFinite(offset))continue;
  const guide=set.guides[s[key+'Guide']]||set.guides[0];
  draft=rangeDraft(draft,key,offset,guide);
 }
 return draft;
}
function draggedDraft(grab,raw){
 const desired=add(grab.point,sub(raw,grab.raw));
 if(grab.kind==='base')return baseDraft(grab.pending,grab.index,snapPoint(desired));
 const p=snapOnLine(desired,grab.guide.line);
 return rangeDraft(grab.pending,grab.key,offsetOnGuide(grab.set,grab.guide,p),grab.guide);
}
export function previewMultiEndpointDrag(grab,raw){
 if(!current(grab))return;
 v.clearPreview(false);
 const draft=draggedDraft(grab,raw);
 // Coincident base points cannot produce a perpendicular direction.
 // Keep the last accepted geometry visible on an invalid candidate.
 const shown=draft||{...grab.pending};
 v.renderMultiGuides(shown);v.renderConstructionPoints(shown);
 v.renderSnapTarget();
 if(!draft)v.mark(state.snapTarget?.p||grab.point,'#dc2626');
}
export function finishMultiEndpointDrag(grab,raw){
 if(!current(grab))return false;
 const draft=draggedDraft(grab,raw);
 if(!draft){
  v.clearPreview();status('基準の1点目と2点目を異なる位置にしてください');return false;
 }
 if(Number.isFinite(draft.multiEnd)&&!validRange(draft)){
  v.clearPreview();status('始点と終点を異なる位置にしてください');return false;
 }
 Object.assign(grab.pending,draft);
 v.clearPreview();status(readyHint('perpMulti',grab.pending));return true;
}
export function previewMulti(raw){
 const tool=state.tool,s=state.pending||{points:[]};
 if(s.points.length<required(tool)){
  const p=snapPoint(raw);
  if(s.points.length>=1)v.guide({a:s.points[0],b:s.points[1]||p});
  if(s.points.length>=2)v.guide({a:s.points[1],b:p});
  v.mark(p);return;
 }
 if(tool==='perpMulti'&&Number.isFinite(s.multiEnd))return;
 const hit=target(raw,s);
 if(!hit)return;
 v.mark(hit.p);
 const from=tool==='angleMulti'?0:s.multiStart;
 if(!Number.isFinite(from)){
  const gs=hit.set.guides;
  v.guide({a:at(gs[0],hit.offset),b:at(gs.at(-1),hit.offset)});
  return;
 }
 const lines=generateMultiLines(hit.set,from,hit.offset,state.attribute,state.alternateFolds);
 for(const l of lines)v.ghost(l);
 if(lines.length)v.lengthLabel(at(hit.guide,from),at(hit.guide,hit.offset));
}
