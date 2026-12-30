// Pure multi-section geometry: all generated lines have one shared length
// (angle) or one shared signed interval (perpendicular), within the paper.
import {EPS,pt,add,sub,mul,dot,cross,unit,normal,lerp,clip,line,clamp,inside,lineDist,getPaper} from './geometry.js?v=2.6.3.1';

export const MIN_PARTS=3,MAX_PARTS=128;
export const isMultiTool=tool=>tool==='angleMulti'||tool==='perpMulti';
export const partsKey=tool=>tool==='angleMulti'?'angleParts':'perpParts';
export const normalizeParts=(n,fallback=3)=>clamp(Number.isFinite(Number(n))&&String(n).trim()!==''?Math.round(Number(n)):fallback,MIN_PARTS,MAX_PARTS);
export function foldType(type,alternating,index){
 if(!alternating||index%2===0)return type;
 return type==='M'?'V':type==='V'?'M':type;
}
export const at=(guide,t)=>add(guide.origin,mul(guide.dir,t));
function guideSet(kind,origins,dirs,ray,paper){
 const guides=[];
 let lo=ray?0:-Infinity,hi=Infinity;
 for(let i=0;i<origins.length;i++){
  const origin=origins[i],dir=dirs[i],clipped=clip(origin,dir,ray,'U',paper);
  if(!clipped)return null;
  lo=Math.max(lo,dot(sub(clipped.a,origin),dir));
  hi=Math.min(hi,dot(sub(clipped.b,origin),dir));
  guides.push({origin,dir});
 }
 if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi-lo<=EPS)return null;
 for(const g of guides)g.line=line(at(g,lo),at(g,hi),'U');
 return {kind,lo,hi,guides};
}
// For a 180° angle, offer both half-planes if they fit the paper.
export function angleGuideSets(a,vertex,b,parts,paper=getPaper()){
 if(!inside(a,paper)||!inside(vertex,paper)||!inside(b,paper))return [];
 const u=unit(sub(a,vertex)),v=unit(sub(b,vertex));
 if(!u||!v)return [];
 const angle=Math.atan2(cross(u,v),dot(u,v));
 if(Math.abs(angle)<1e-7)return [];
 const n=normalizeParts(parts),start=Math.atan2(u.y,u.x);
 const angles=Math.abs(Math.abs(angle)-Math.PI)<1e-7?[Math.PI,-Math.PI]:[angle];
 return angles.map(theta=>{
  const dirs=Array.from({length:n-1},(_,i)=>{
   const t=start+theta*(i+1)/n;return pt(Math.cos(t),Math.sin(t));
  });
  return guideSet('angle',dirs.map(()=>vertex),dirs,true,paper);
 }).filter(Boolean);
}
export function perpendicularGuideSet(a,b,parts,paper=getPaper()){
 if(!inside(a,paper)||!inside(b,paper))return null;
 const dir=unit(sub(b,a));if(!dir)return null;
 const n=normalizeParts(parts),origins=Array.from({length:n-1},(_,i)=>lerp(a,b,(i+1)/n));
 return guideSet('perp',origins,origins.map(()=>normal(dir)),false,paper);
}
// Preserve the signed common interval when a base point is moved. Shift it
// into the available interval first; shorten only when its length cannot fit.
export function fitPerpendicularRange(set,start,end){
 if(!Number.isFinite(start))return [undefined,undefined];
 if(!Number.isFinite(end))return [clamp(start,set.lo,set.hi),undefined];
 const width=Math.min(Math.abs(end-start),set.hi-set.lo);
 const low=clamp(Math.min(start,end),set.lo,Math.max(set.lo,set.hi-width));
 return start<=end?[low,low+width]:[low+width,low];
}
export function nearestGuide(sets,p){
 let best=null,d=Infinity;
 for(const set of sets)for(const guide of set.guides){
  const n=lineDist(p,guide.line);
  if(n<d-EPS){d=n;best={set,guide};}
 }
 return best;
}
export function offsetOnGuide(set,guide,p){
 return clamp(dot(sub(p,guide.origin),guide.dir),set.lo,set.hi);
}
export function generateMultiLines(set,from,to,type,alternating){
 if(!set||!Number.isFinite(from)||!Number.isFinite(to))return [];
 const a=clamp(from,set.lo,set.hi),b=clamp(to,set.lo,set.hi);
 if(Math.abs(a-b)<=EPS)return [];
 return set.guides.map((guide,i)=>line(at(guide,a),at(guide,b),foldType(type,alternating,i)));
}
