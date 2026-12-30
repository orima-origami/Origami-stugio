// Confirmed construction points are derived from the pending operation,
// never from the transient cursor/snap preview or the saved crease pattern.
import {SIZE,clamp,inside,dist,pt,paperBounds,bound,getPaper} from './geometry.js?v=2.6.3.1';

export function confirmedPoints(tool,pending,paper=getPaper()){
 if(!pending)return [];
 const points=Array.isArray(pending.points)?[...pending.points]:[];
 if(tool==='extend'&&pending.origin)points.push(pending.origin);
 if(['divide','perpBisector','perpendicular','parallel','perpMulti'].includes(tool)&&pending.first)points.push(pending.first);
 if(tool==='perpMulti'&&pending.last)points.push(pending.last);
 return points.filter(p=>inside(p,paper));
}

// Choose a nearby number-label position, favoring the upper-right and keeping
// labels away from other confirmed points and labels when room permits.
export function numberedPoints(points,zoom,paper=getPaper()){
 const z=Math.max(zoom,1e-9),b=paperBounds(paper),margin=Math.min(8/z,(b.x1-b.x0)/2,(b.y1-b.y0)/2),used=[];
 const offsets=[[12,-12],[-12,-12],[12,12],[-12,12],[19,0],[-19,0],[0,-19],[0,19],[24,-18],[-24,18]];
 return points.map((p,i)=>{
  const candidates=offsets.map(([dx,dy])=>bound(pt(clamp(p.x+dx/z,b.x0+margin,b.x1-margin),clamp(p.y+dy/z,b.y0+margin,b.y1-margin)),paper));
  const score=q=>points.reduce((s,a)=>s+Math.max(0,11-dist(a,q)*z),0)+used.reduce((s,a)=>s+Math.max(0,15-dist(a,q)*z),0);
  const best=candidates.reduce((a,b)=>score(b)<score(a)?b:a);
  used.push(best);
  return {point:p,number:i+1,label:best};
 });
}
