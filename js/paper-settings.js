// Independent paper access flags and material masking. The drawing itself
// stays in world coordinates; visibility never deletes or clips saved lines.
import {EPS,dist,clipSegment,inside,lerp,param,segments,paperBounds,signedArea} from './geometry.js?v=2.7.10';
import {samePattern} from './topology.js?v=2.7.10';
export const defaultPaperSettings=papers=>papers.map(()=>({visible:true,locked:false}));
export function normalizePaperSettings(raw,papers){
 if(raw===undefined)return defaultPaperSettings(papers);
 if(!Array.isArray(raw)||raw.length!==papers.length||raw.some(r=>!r||typeof r.visible!=='boolean'||typeof r.locked!=='boolean'))return null;
 return raw.map(r=>({visible:r.visible,locked:r.locked}));
}
export const samePaperSettings=(a,b)=>a===b||JSON.stringify(a)===JSON.stringify(b);
export const hasProtected=settings=>settings.some(s=>!s.visible||s.locked);
export const materialLines=(lines,paper)=>lines.map(l=>clipSegment(l,paper)).filter(Boolean);
export function protectedMaterialUnchanged(before,after,papers,settings){
 if(!hasProtected(settings)||before===after)return true;
 return papers.every((p,i)=>settings[i].visible&&!settings[i].locked||
  samePattern(materialLines(before,p),materialLines(after,p)));
}
export function protectedLine(l,papers,settings){
 return papers.some((p,i)=>(settings[i].locked||!settings[i].visible)&&!!clipSegment(l,p));
}
export function pointVisible(p,papers,settings){
 return !papers.some((q,i)=>!settings[i].visible&&inside(p,q))||papers.some((q,i)=>settings[i].visible&&inside(p,q));
}
export function visibleEntries(lines,papers,settings){
 if(settings.every(s=>s.visible))return lines.map((line,index)=>({line,index}));
 const out=[];
 lines.forEach((line,index)=>{
  const hidden=papers.filter((p,i)=>!settings[i].visible&&clipSegment(line,p));
  if(!hidden.length){out.push({line,index});return;}
  const cuts=papers.flatMap(p=>{const q=clipSegment(line,p);return q?[param(q.a,line),param(q.b,line)]:[];});
  for(const part of segments(line,cuts))if(pointVisible(lerp(part.a,part.b,.5),papers,settings))out.push({line:part,index});
 });
 return out;
}
export function paperDimensions(paper,unit=1){
 const b=paperBounds(paper),edges=paper.map((p,i)=>dist(p,paper[(i+1)%paper.length])*unit);
 return {width:(b.x1-b.x0)*unit,height:(b.y1-b.y0)*unit,area:Math.abs(signedArea(paper))*unit*unit,edges,perimeter:edges.reduce((a,b)=>a+b,0)};
}
