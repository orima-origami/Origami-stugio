// Pure rectangle selection; coordinates are in paper units, not screen pixels.
import {EPS} from './geometry.js?v=2.7.10';
import {chainIndices} from './line-selection.js?v=2.7.10';

export function rangeBounds(a,b){
 return {x0:Math.min(a.x,b.x),x1:Math.max(a.x,b.x),y0:Math.min(a.y,b.y),y1:Math.max(a.y,b.y)};
}
function contains(p,r){
 return p.x>=r.x0-EPS&&p.x<=r.x1+EPS&&p.y>=r.y0-EPS&&p.y<=r.y1+EPS;
}
// Parametric segment clipping against the two rectangle slabs. Checking only
// bounding boxes would falsely select some diagonal creases near the corners.
export function segmentCrossesRange(l,r){
 let low=0,high=1;
 for(const [key,min,max] of [['x',r.x0-EPS,r.x1+EPS],['y',r.y0-EPS,r.y1+EPS]]){
  const p=l.a[key],d=l.b[key]-p;
  if(d===0){if(p<min||p>max)return false;continue;}
  const a=(min-p)/d,b=(max-p)/d;
  low=Math.max(low,Math.min(a,b));high=Math.min(high,Math.max(a,b));
  if(low>high)return false;
 }
 return true;
}
export function rangeIndices(lines,a,b,kind='cross',spatial=null){
 const r=rangeBounds(a,b),hits=[];
 for(const i of spatial?spatial.query(r,EPS):lines.keys()){
  const l=lines[i];
  if(kind==='cross'?segmentCrossesRange(l,r):contains(l.a,r)&&contains(l.b,r))hits.push(i);
 }
 return hits;
}
// Attribute filtering applies both to rectangle seeds and to continuation.
export function rangeSelectionIndices(lines,a,b,{kind='cross',types=null,expand=false,sameType=false,resolveChain,spatial=null}={}){
 const allowed=types==null?null:new Set(types);
 const seeds=rangeIndices(lines,a,b,kind,spatial).filter(i=>!allowed||allowed.has(lines[i].type));
 if(!expand||!seeds.length)return seeds;
 const hits=new Set(seeds),covered=new Set();
 for(const i of seeds){
  if(covered.has(i))continue;
  const chain=resolveChain?resolveChain(i):chainIndices(lines,i,{sameType,types:allowed});
  for(const j of chain){hits.add(j);covered.add(j);}
 }
 return [...hits].sort((a,b)=>a-b);
}
export function combineSelection(current,hits,mode='replace'){
 if(mode==='add')return new Set([...current,...hits]);
 if(mode==='subtract'){
  const next=new Set(current);
  for(const i of hits)next.delete(i);
  return next;
 }
 return new Set(hits);
}
