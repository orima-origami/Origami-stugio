// Attribute and connected collinear selection (no geometry is modified).
import {EPS,dist,unit,sub,cross,dot} from './geometry.js?v=2.6.3.1';

export function attributeIndices(lines,type){
 if(!['M','V','U'].includes(type))return [];
 const hits=[];
 for(let i=0;i<lines.length;i++)if(lines[i].type===type)hits.push(i);
 return hits;
}

// Project only genuinely collinear segments to the seed's supporting line.
// Merge touching/overlapping projected intervals, then return just the
// connected component containing the seed. A bend or a gap is not followed.
export function chainIndices(lines,seedIndex,{sameType=false,types=null}={}){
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
