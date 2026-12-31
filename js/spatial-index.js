// Broad phase only. Keep original array order after spatial queries so that
// exact geometric predicates and existing tie-breaking remain authoritative.
export const lineBox=l=>({x0:Math.min(l.a.x,l.b.x),x1:Math.max(l.a.x,l.b.x),y0:Math.min(l.a.y,l.b.y),y1:Math.max(l.a.y,l.b.y)});
export const pointBox=p=>({x0:p.x,x1:p.x,y0:p.y,y1:p.y});
export const around=(p,r)=>({x0:p.x-r,x1:p.x+r,y0:p.y-r,y1:p.y+r});
export const boxesTouch=(a,b,pad=0)=>a.x0<=b.x1+pad&&b.x0<=a.x1+pad&&a.y0<=b.y1+pad&&b.y0<=a.y1+pad;
const union=(a,b)=>({x0:Math.min(a.x0,b.x0),x1:Math.max(a.x1,b.x1),y0:Math.min(a.y0,b.y0),y1:Math.max(a.y1,b.y1)});

// A balanced bounding-volume tree avoids huge bucket counts on long lines.
// Query includes every box touching the requested rectangle, including edges.
export function buildSpatialIndex(items,bounds=lineBox){
 const boxes=items.map(bounds);
 const make=ids=>{
  if(!ids.length)return null;
  let box={...boxes[ids[0]]},cx0=Infinity,cx1=-Infinity,cy0=Infinity,cy1=-Infinity;
  for(const i of ids){
   const b=boxes[i];box=union(box,b);
   const x=b.x0+b.x1,y=b.y0+b.y1;
   cx0=Math.min(cx0,x);cx1=Math.max(cx1,x);cy0=Math.min(cy0,y);cy1=Math.max(cy1,y);
  }
  if(ids.length<=12)return {box,ids};
  const axis=cx1-cx0>=cy1-cy0?'x':'y',lo=axis+'0',hi=axis+'1';
  ids.sort((a,b)=>(boxes[a][lo]+boxes[a][hi])-(boxes[b][lo]+boxes[b][hi])||a-b);
  const mid=ids.length>>1;
  return {box,left:make(ids.slice(0,mid)),right:make(ids.slice(mid))};
 };
 const root=make(boxes.map((_,i)=>i));
 let maxSpan=0;for(const b of boxes)maxSpan=Math.max(maxSpan,b.x1-b.x0,b.y1-b.y0);
 function query(box,pad=0){
  const hits=[];
  function visit(n){
   if(!n||!boxesTouch(n.box,box,pad))return;
   if(n.ids){for(const i of n.ids)if(boxesTouch(boxes[i],box,pad))hits.push(i);return;}
   visit(n.left);visit(n.right);
  }
  visit(root);return hits.sort((a,b)=>a-b);
 }
 return {boxes,query,maxSpan};
}
// App line arrays are replaced, not mutated. Keep only weak references to
// indexes for immutable snapshots so discarded projects can be collected.
const lineCache=new WeakMap();
export function lineIndex(lines){
 let index=lineCache.get(lines);
 if(!index){index=buildSpatialIndex(lines);lineCache.set(lines,index);}
 return index;
}
// Dynamic epsilon buckets for endpoint identity/dedup. Query all adjacent
// cells, not just the rounded cell. Match using the caller's exact predicate.
export function pointBuckets(step){
 const bins=new Map(),key=(x,y)=>x+':'+y;
 const cell=p=>[Math.floor(p.x/step),Math.floor(p.y/step)];
 return {
  add(p,id){const [x,y]=cell(p),k=key(x,y);let list=bins.get(k);if(!list)bins.set(k,list=[]);list.push(id);},
  near(p){
   const [x,y]=cell(p),hits=new Set();
   for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const id of bins.get(key(x+dx,y+dy))||[])hits.add(id);
   return [...hits].sort((a,b)=>a-b);
  }
 };
}
