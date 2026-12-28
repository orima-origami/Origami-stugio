// Interactive multi-section workflow. Keeps accepted base points and guide
// sets separate from transient previews, and delegates atomic commits.
import {state} from './state.js?v=2.5.11';
import {EPS,dist} from './geometry.js?v=2.5.11';
import {snapPoint,snapOnLine} from './snap.js?v=2.5.11';
import {isMultiTool,partsKey,normalizeParts,angleGuideSets,perpendicularGuideSet,nearestGuide,offsetOnGuide,generateMultiLines,at} from './multidivision.js?v=2.5.11';
import * as v from './view.js?v=2.5.11';
import {status} from './ui.js?v=2.5.11';

const required=tool=>tool==='angleMulti'?3:2;
const count=tool=>state[partsKey(tool)];
function build(tool,points,n){
 if(tool==='angleMulti')return angleGuideSets(...points,n);
 const set=perpendicularGuideSet(...points,n);return set?[set]:[];
}
function readyHint(tool,s){
 if(!s.multiSets?.length)return '作図できるガイドがありません。操作取消から指定し直してください';
 if(tool==='angleMulti')return s.multiSets.length>1?'方向と長さをガイド上で指定':'多等分線の長さをガイド上で指定';
 return Number.isFinite(s.multiStart)?'作図範囲の終点をガイド上で指定':'作図範囲の始点をガイド上で指定';
}
export function setMultiCount(value){
 if(!isMultiTool(state.tool))return;
 const key=partsKey(state.tool),n=normalizeParts(value,state[key]);
 if(state[key]===n)return;
 state[key]=n;
 const s=state.pending;
 if(s?.points.length===required(state.tool)){
  s.multiSets=build(state.tool,s.points,n);
  delete s.multiStart;delete s.first;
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
  status(tool==='angleMulti'?(points.length===1?'角の頂点を指定':'角の3点目を指定'):'等分する範囲の2点目を指定');
  return;
 }
 const hit=target(raw,s);
 if(!hit){status(readyHint(tool,s));return;}
 if(tool==='perpMulti'&&!Number.isFinite(s.multiStart)){
  s.multiStart=hit.offset;s.first=at(hit.guide,hit.offset);
  status(readyHint(tool,s));return;
 }
 const from=tool==='angleMulti'?0:s.multiStart;
 const lines=generateMultiLines(hit.set,from,hit.offset,state.attribute,state.alternateFolds);
 if(!lines.length){status('長さが0にならない位置を指定してください');return;}
 finishGeometry([...state.lines,...lines],[],lines.length+'本の多等分線を作図しました');
}
export function previewMulti(raw){
 const tool=state.tool,s=state.pending||{points:[]};
 if(s.points.length<required(tool)){
  const p=snapPoint(raw);
  if(s.points.length>=1)v.guide({a:s.points[0],b:s.points[1]||p});
  if(s.points.length>=2)v.guide({a:s.points[1],b:p});
  v.mark(p);return;
 }
 const hit=target(raw,s);
 if(!hit)return;
 v.mark(hit.p);
 const from=tool==='angleMulti'?0:s.multiStart;
 if(!Number.isFinite(from)){
  // Show the common start range before committing it.
  const gs=hit.set.guides;
  v.guide({a:at(gs[0],hit.offset),b:at(gs.at(-1),hit.offset)});
  return;
 }
 const lines=generateMultiLines(hit.set,from,hit.offset,state.attribute,state.alternateFolds);
 for(const l of lines)v.ghost(l);
 if(lines.length)v.lengthLabel(at(hit.guide,from),at(hit.guide,hit.offset));
}
