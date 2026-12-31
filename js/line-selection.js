// Attribute and connected collinear selection (no geometry is modified).
import {EPS,dist,unit,sub,cross,dot,lineDist,intersection} from './geometry.js?v=2.7.10';

import {buildSpatialIndex} from './spatial-index.js?v=2.7.10';

export function attributeIndices(lines,type){
 if(!['M','V','U'].includes(type))return [];
 const hits=[];
 for(let i=0;i<lines.length;i++)if(lines[i].type===type)hits.push(i);
 return hits;
}

// Project only genuinely collinear segments to the seed's supporting line.
// Merge touching/overlapping projected intervals, then return just the
// connected component containing the seed. A bend or a gap is not followed.
export function chainIndices(lines,seedIndex,{sameType=false,types=null,mode='straight'}={}){
 if(mode==='network')return networkIndices(lines,seedIndex,{sameType,types});
 const allowed=types==null?null:new Set(types);
 const seed=lines[seedIndex];
 if(!seed||(allowed&&!allowed.has(seed.type)))return [];
 const direction=unit(sub(seed.b,seed.a));
 if(!direction)return [];
 const intervals=[];
 for(let i=0;i<lines.length;i++){
  const l=lines[i];
  if((allowed&&!allowed.has(l.type))||(sameType&&l.type!==seed.type))continue;
  if(dist(l.a,l.b)<=EPS)continue;
  const a=sub(l.a,seed.a),b=sub(l.b,seed.a);
  if(Math.abs(cross(direction,a))>EPS||Math.abs(cross(direction,b))>EPS)continue;
  const x=dot(direction,a),y=dot(direction,b);
  intervals.push({i,lo:Math.min(x,y),hi:Math.max(x,y)});
 }
 intervals.sort((a,b)=>a.lo-b.lo||a.hi-b.hi||a.i-b.i);
 let group=[],max=-Infinity,hasSeed=false;
 for(const interval of intervals){
  if(interval.lo>max+EPS){
   if(hasSeed)return group.sort((a,b)=>a-b);
   group=[];max=-Infinity;hasSeed=false;
  }
  max=Math.max(max,interval.hi);
  group.push(interval.i);
  if(interval.i===seedIndex)hasSeed=true;
 }
 return hasSeed?group.sort((a,b)=>a-b):[];
}

// Optional network selection follows real finite contacts, including bends,
// branches, T contacts, and unsplit intersections. The implicit outline is
// not included; stored boundary segments form their own network.
let networkCache=null;
function networkIndices(lines,seedIndex,{sameType,types}){
 const key=JSON.stringify([sameType,types==null?null:[...types].sort()]);
 if(networkCache?.lines!==lines||networkCache.key!==key){
  const allowed=types==null?null:new Set(types);
  const parent=lines.map((_,i)=>i),size=lines.map(()=>1);
  function root(i){while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;}
  const boxes=lines.flatMap((l,i)=>allowed&&!allowed.has(l.type)||dist(l.a,l.b)<=EPS?[]:[{i,l,x0:Math.min(l.a.x,l.b.x),x1:Math.max(l.a.x,l.b.x),y0:Math.min(l.a.y,l.b.y),y1:Math.max(l.a.y,l.b.y)}]).sort((a,b)=>a.x0-b.x0);
  const spatial=buildSpatialIndex(boxes,x=>x);
  for(let i=0;i<boxes.length;i++){
   const a=boxes[i];
   for(const j of spatial.query(a,EPS)){
    if(j<=i)continue;
    const b=boxes[j];
    if((a.l.type==='B')!==(b.l.type==='B')||sameType&&a.l.type!==b.l.type)continue;
    let u=root(a.i),v=root(b.i);if(u===v)continue;
    if(!intersection(a.l,b.l)&&![a.l.a,a.l.b].some(p=>lineDist(p,b.l)<=EPS)&&![b.l.a,b.l.b].some(p=>lineDist(p,a.l)<=EPS))continue;
    if(size[u]<size[v])[u,v]=[v,u];
    parent[v]=u;size[u]+=size[v];
   }
  }
  const groups=new Map(),hits=new Map();
  for(const {i} of boxes){const r=root(i);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(i);}
  for(const group of groups.values()){group.sort((a,b)=>a-b);for(const i of group)hits.set(i,group);}
  networkCache={lines,key,hits};
 }
 return (networkCache.hits.get(seedIndex)||[]).slice();
}
