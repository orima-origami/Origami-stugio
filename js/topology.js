// Incremental intersection splitting and overlap checks.
// Only pairs involving a newly created or geometrically changed line are
// considered. Unrelated old intersections retain their original structure.
import {EPS,dist,sub,cross,unit,dot,intersection,lineDist,param,segments,line,lerp,clamp,sameLine} from './geometry.js?v=2.9.4';

import {buildSpatialIndex,lineBox,pointBuckets,boxesTouch} from './spatial-index.js?v=2.9.4';
// Length of the common collinear interval. Merely sharing an endpoint is OK.
export function overlapLength(a,b){
 const direction=unit(sub(a.b,a.a));
 if(!direction||dist(b.a,b.b)<EPS)return 0;
 const u=sub(b.a,a.a),v=sub(b.b,a.a);
 if(Math.abs(cross(direction,u))>EPS||Math.abs(cross(direction,v))>EPS)return 0;
 const t0=dot(direction,u),t1=dot(direction,v);
 return Math.max(0, Math.min(dist(a.a,a.b),Math.max(t0,t1))-Math.max(0,Math.min(t0,t1)));
}

// New strokes take priority over old lines. Subtract their collinear
// intervals from each old line, preserving the types of all remainders.
// Only new strokes are classified as changed for intersection processing.
export function prepareOverwrite(lines,changedIndices,{selection=[]}={}){
 const changed=new Set(changedIndices),selected=new Set(selection);
 const newIndices=[...changed].filter(i=>lines[i]),newIndex=buildSpatialIndex(newIndices.map(i=>lines[i]));
 for(let k=0;k<newIndices.length;k++){
  const i=newIndices[k],a=lines[i];
  for(const n of newIndex.query(newIndex.boxes[k],EPS)){
   if(n<=k)continue;const j=newIndices[n];
   if(overlapLength(a,lines[j])>EPS)
    return {ok:false,conflict:[i,j],differentType:a.type!==lines[j].type};
  }
 }
 const result=[],nextSelection=[],nextChanged=[];
 let overwrittenCount=0;
 const push=(l,i,isNew=false)=>{
  if(selected.has(i))nextSelection.push(result.length);
  if(isNew)nextChanged.push(result.length);
  result.push(l);
 };
 for(let i=0;i<lines.length;i++){
  const old=lines[i];
  if(changed.has(i)){push(old,i,true);continue;}
  const intervals=[];
  for(const k of newIndex.query(lineBox(old),EPS)){
   const n=lines[newIndices[k]];
   if(overlapLength(old,n)<=EPS)continue;
   const a=param(n.a,old),b=param(n.b,old);
   intervals.push([clamp(Math.min(a,b)),clamp(Math.max(a,b))]);
  }
  if(!intervals.length){push(old,i);continue;}
  overwrittenCount++;
  intervals.sort((a,b)=>a[0]-b[0]);
  const length=dist(old.a,old.b);
  let end=0;
  const keep=(a,b)=>{
   if((b-a)*length>EPS)push(line(lerp(old.a,old.b,a),lerp(old.a,old.b,b),old.type),i);
  };
  for(const [a,b] of intervals){keep(end,a);end=Math.max(end,b);}
  keep(end,1);
 }
 return {ok:true,lines:result,changed:nextChanged,selection:nextSelection,overwrittenCount};
}

// Treat equal, possibly reversed and reordered segments as a no-op.
export function samePattern(a,b){
 if(a.length!==b.length)return false;
 const same=(x,y)=>x.type===y.type&&sameLine(x,y);
 if(a.every((l,i)=>same(l,b[i])))return true;
 const used=new Set(),buckets=pointBuckets(EPS);
 b.forEach((l,i)=>{buckets.add(l.a,i);buckets.add(l.b,i);});
 for(const l of a){
  const i=buckets.near(l.a).find(i=>!used.has(i)&&same(l,b[i]));
  if(i===undefined)return false;
  used.add(i);
 }
 return true;
}

// A paper outline is a finite geometric target, not a crease to overwrite
// or a polygon to subdivide. Only the crease acquires a split.
function addCut(l,p,cuts){
 if(!p||lineDist(p,l)>EPS)return;
 const t=param(p,l);if(t>0&&t<1)cuts.push(t);
}
function boundaryCuts(l,index,cuts){
 for(const i of index.query(lineBox(l),EPS)){
  const edge=index.lines[i];
  addCut(l,intersection(l,edge),cuts);
  addCut(l,edge.a,cuts);addCut(l,edge.b,cuts);
 }
}
function edgeIndex(edges){return {lines:edges,query:buildSpatialIndex(edges).query};}
function withCuts(lines,cuts,selected=new Set()){
 const result=[],nextSelection=[];
 for(let i=0;i<lines.length;i++){
  const l=lines[i],parts=cuts[i].length?segments(l,cuts[i]):[l];
  for(const part of parts.length===1?[l]:parts){
   if(selected.has(i))nextSelection.push(result.length);
   result.push(part);
  }
 }
 const splitCount=result.length-lines.length;
 return {ok:true,lines:splitCount?result:lines,selection:nextSelection,splitCount};
}
// For a paper edit: new/changed creases meet every visible edge; unchanged
// creases meet only new/changed edges. Historical intersections stay intact.
export function splitBoundaryIntersections(lines,changedIndices,boundaryEdges,newEdges=[]){
 const changed=new Set(changedIndices),all=edgeIndex(boundaryEdges),added=edgeIndex(newEdges);
 const cuts=lines.map((l,i)=>{const ts=[];boundaryCuts(l,changed.has(i)?all:added,ts);return ts;});
 return withCuts(lines,cuts).lines;
}
export function prepareGeometryEdit(lines,changedIndices,{autoSplit=false,selection=[],boundaryEdges=[]}={}){
 const changed=new Set(changedIndices), selected=new Set(selection);
 // For an ordinary single-stroke edit, a linear broad phase is cheaper
 // than rebuilding a whole tree. Batch edits use the two-axis index.
 const boxes=lines.map(lineBox),index=changed.size>4?buildSpatialIndex(lines):null, cuts=lines.map(()=>[]);
 const edges=autoSplit?edgeIndex(boundaryEdges):null;
 const near=i=>index?index.query(boxes[i],EPS):boxes.flatMap((b,j)=>boxesTouch(boxes[i],b,EPS)?[j]:[]);
 for(const i of changed){
  const a=lines[i];
  if(!a)continue;
  if(edges)boundaryCuts(a,edges,cuts[i]);
  for(const j of near(i)){
   if(i===j||(changed.has(j)&&j<i))continue;
   const b=lines[j];
   if(overlapLength(a,b)>EPS){
    return {ok:false,conflict:[i,j],differentType:a.type!==b.type};
   }
   if(!autoSplit)continue;
   const p=intersection(a,b);
   addCut(a,p,cuts[i]);addCut(b,p,cuts[j]);
   // Endpoint-on-interior contacts (including T intersections).
   addCut(a,b.a,cuts[i]);addCut(a,b.b,cuts[i]);
   addCut(b,a.a,cuts[j]);addCut(b,a.b,cuts[j]);
  }
 }
 if(!autoSplit)return {ok:true,lines,selection:[...selected],splitCount:0};
 return withCuts(lines,cuts,selected);
}

// Shared by actual drawing and the non-mutating theorem repair forecast.
export function prepareCreaseEdit(source,next,selection=[],{overwrite=false,autoSplit=false,boundaryEdges=[]}={}){
 const original=new Set(source);
 let changed=next.flatMap((l,i)=>original.has(l)?[]:[i]),overwrittenCount=0;
 if(overwrite){
  const r=prepareOverwrite(next,changed,{selection});
  if(!r.ok)return r;
  next=r.lines;changed=r.changed;selection=r.selection;overwrittenCount=r.overwrittenCount;
 }
 const result=prepareGeometryEdit(next,changed,{autoSplit,selection,boundaryEdges});
 return result.ok?{...result,overwrittenCount}:result;
}
