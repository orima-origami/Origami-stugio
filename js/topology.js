// Incremental intersection splitting and overlap checks.
// Only pairs involving a newly created or geometrically changed line are
// considered. Unrelated old intersections retain their original structure.
import {EPS,dist,sub,cross,unit,dot,intersection,lineDist,param,segments} from './geometry.js?v=2.2.0';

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
