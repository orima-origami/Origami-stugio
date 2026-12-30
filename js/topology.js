// Incremental intersection splitting and overlap checks.
// Only pairs involving a newly created or geometrically changed line are
// considered. Unrelated old intersections retain their original structure.
import {EPS,dist,sub,cross,unit,dot,intersection,lineDist,param,segments,line,lerp,clamp,sameLine} from './geometry.js?v=2.6.3.1';

function bounds(l){
 return {x0:Math.min(l.a.x,l.b.x),x1:Math.max(l.a.x,l.b.x),
         y0:Math.min(l.a.y,l.b.y),y1:Math.max(l.a.y,l.b.y)};
}
function boxesTouch(a,b){
 return a.x0<=b.x1+EPS&&b.x0<=a.x1+EPS&&a.y0<=b.y1+EPS&&b.y0<=a.y1+EPS;
}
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
 const boxes=lines.map(bounds),newIndices=[...changed].filter(i=>lines[i]);
 for(let k=0;k<newIndices.length;k++){
  const i=newIndices[k],a=lines[i];
  for(const j of newIndices.slice(k+1)){
   if(boxesTouch(boxes[i],boxes[j])&&overlapLength(a,lines[j])>EPS)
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
  for(const j of newIndices){
   const n=lines[j];
   if(!boxesTouch(boxes[i],boxes[j])||overlapLength(old,n)<=EPS)continue;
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
 const used=new Set();
 for(const l of a){
  const i=b.findIndex((m,i)=>!used.has(i)&&same(l,m));
  if(i<0)return false;
  used.add(i);
 }
 return true;
}

export function prepareGeometryEdit(lines,changedIndices,{autoSplit=false,selection=[]}={}){
 const changed=new Set(changedIndices), selected=new Set(selection);
 const boxes=lines.map(bounds), cuts=lines.map(()=>[]);
 for(const i of changed){
  const a=lines[i];
  if(!a)continue;
  for(let j=0;j<lines.length;j++){
   if(i===j||(changed.has(j)&&j<i)||!boxesTouch(boxes[i],boxes[j]))continue;
   const b=lines[j];
   if(overlapLength(a,b)>EPS){
    return {ok:false,conflict:[i,j],differentType:a.type!==b.type};
   }
   if(!autoSplit)continue;
   const addCut=(p,k)=>{
    if(!p||lineDist(p,lines[k])>EPS)return;
    const t=param(p,lines[k]);
    if(t>0&&t<1)cuts[k].push(t);
   };
   const p=intersection(a,b);
   addCut(p,i);addCut(p,j);
   // Endpoint-on-interior contacts (including T intersections).
   addCut(b.a,i);addCut(b.b,i);
   addCut(a.a,j);addCut(a.b,j);
  }
 }
 if(!autoSplit)return {ok:true,lines,selection:[...selected],splitCount:0};
 const result=[],nextSelection=[];
 for(let i=0;i<lines.length;i++){
  const l=lines[i],parts=cuts[i].length?segments(l,cuts[i]):[l];
  for(const part of parts){
   if(selected.has(i))nextSelection.push(result.length);
   result.push(part);
  }
 }
 return {ok:true,lines:result,selection:nextSelection,splitCount:result.length-lines.length};
}
