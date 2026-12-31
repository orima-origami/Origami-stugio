// A material lattice has a similarity coordinate frame and (after a join) an
// optional convex region. The canvas lattice is a separate fixed reference.
// All visible segments, snap points and reflection axes share these domains.
import {SIZE,EPS,pt,add,sub,mul,dot,cross,dist,lerp,inside,normalizePaper,signedArea,gridBounds,gridAreaContains,gridSegment,lineDist,papersOverlap} from './geometry.js?v=2.7.10';
export const MAX_GRID_REGIONS=64;
export const MAX_GRID_DIVISION=256;
export const MIN_GRID_SCALE=.01,MAX_GRID_SCALE=100;
export const frameScale=f=>f.scale??1;
export const frameDivision=(f,fallback)=>f?.division??fallback;
const divisionField=n=>n==null?{}:{division:n};
const scaleValid=n=>Number.isFinite(n)&&n>=MIN_GRID_SCALE&&n<=MAX_GRID_SCALE;
const scaleField=n=>Math.abs(n-1)<1e-12?{}:{scale:n};
const ORIGIN_LIMIT=1e7;
const turn=Math.PI*2;
const wrap=a=>Math.abs(a)<1e-12?0:a>=-Math.PI&&a<Math.PI?a:((a+Math.PI)%turn+turn)%turn-Math.PI;
const trig=n=>Math.abs(n)<1e-12?0:Math.abs(Math.abs(n)-1)<1e-12?Math.sign(n):n;
export const defaultFrame=()=>({origin:pt(0,0),angle:0,mask:null});
export const defaultPaperGrids=papers=>papers.map(()=>[defaultFrame()]);
function basis(frame){return [trig(Math.cos(frame.angle)),trig(Math.sin(frame.angle))];}
export function toGrid(p,frame){
 const [c,s]=basis(frame),q=sub(p,frame.origin);
 const k=frameScale(frame);return pt((c*q.x+s*q.y)/k,(-s*q.x+c*q.y)/k);
}
export function fromGrid(p,frame){
 const [c,s]=basis(frame);return add(frame.origin,mul(pt(c*p.x-s*p.y,s*p.x+c*p.y),frameScale(frame)));
}
function sameFrame(a,b){
 return dist(a.origin,b.origin)<EPS&&Math.abs(wrap(a.angle-b.angle))<1e-10&&Math.abs(frameScale(a)-frameScale(b))<1e-10&&a.division===b.division;
}
// Intersect two convex polygons. Remove near-duplicate and redundant
// collinear vertices so a cut/intersection does not accumulate extra points.
export function intersectRegion(a,b){
 let out=a.map(p=>pt(p.x,p.y));
 for(let i=0;i<b.length&&out.length;i++){
  const base=b[i],edge=sub(b[(i+1)%b.length],base),len=Math.hypot(edge.x,edge.y);
  if(len<=EPS)continue;
  const side=p=>cross(edge,sub(p,base))/len,src=out;out=[];
  const push=p=>{if(!out.length||dist(out.at(-1),p)>EPS)out.push(p);};
  for(let j=0;j<src.length;j++){
   const p=src[j],q=src[(j+1)%src.length],x=side(p),y=side(q);
   if(x>=-EPS)push(p);
   if((x>EPS&&y<-EPS)||(x<-EPS&&y>EPS))push(lerp(p,q,x/(x-y)));
  }
  if(out.length>1&&dist(out[0],out.at(-1))<=EPS)out.pop();
 }
 let changed=true;
 while(changed&&out.length>3){
  changed=false;
  for(let i=0;i<out.length;i++){
   const a=out[(i+out.length-1)%out.length],b=out[i],c=out[(i+1)%out.length];
   if(lineDist(b,{a,b:c})<=EPS){out.splice(i,1);changed=true;break;}
  }
 }
 return out.length>=3&&signedArea(out)>EPS?out:null;
}
export function normalizePaperGrids(raw,papers){
 if(raw===undefined)return defaultPaperGrids(papers);
 if(!Array.isArray(raw)||raw.length!==papers.length)return null;
 let count=0;const result=[];
 for(const set of raw){
  if(!Array.isArray(set)||(count+=set.length)>MAX_GRID_REGIONS)return null;
  if(set.length>1&&set.some(r=>r?.mask==null))return null;
  const regions=[];
  for(const r of set){
   if(!r||!r.origin||![r.origin.x,r.origin.y,r.angle].every(Number.isFinite)||Math.abs(r.origin.x)>ORIGIN_LIMIT||Math.abs(r.origin.y)>ORIGIN_LIMIT)return null;
   const scale=r.scale===undefined?1:r.scale;if(!scaleValid(scale))return null;
   if(r.division!==undefined&&(!Number.isInteger(r.division)||r.division<1||r.division>MAX_GRID_DIVISION))return null;
   const mask=r.mask==null?null:normalizePaper(r.mask);
   if(r.mask!=null&&!mask)return null;
   if(mask&&regions.some(q=>q.mask&&papersOverlap(q.mask,mask)))return null;
   regions.push({origin:pt(r.origin.x,r.origin.y),angle:wrap(r.angle),mask,...scaleField(scale),...divisionField(r.division)});
  }
  result.push(regions);
 }
 return result;
}
export const sameGridSets=(a,b)=>a===b||JSON.stringify(a)===JSON.stringify(b);
// For a simple whole-sheet lattice the cut keeps its original frame, not
// a new origin at the cut. Composite grids keep only their material regions.
export function restrictGrids(set,paper){
 if(set.length===1&&set[0].mask===null)return set;
 const clipped=set.flatMap(r=>{
  const mask=r.mask?intersectRegion(r.mask,paper):paper;
  return mask?[{...r,mask}]:[];
 });
 if(clipped.length===1&&Math.abs(signedArea(clipped[0].mask)-signedArea(paper))<=EPS)clipped[0]={...clipped[0],mask:null};
 return clipped;
}
export function rigidGrids(set,paper,convert,angle,scale=1){
 return restrictGrids(set,paper).map(r=>({origin:convert(r.origin),angle:wrap(r.angle+angle),mask:r.mask?r.mask.map(convert):null,...scaleField(frameScale(r)*scale),...divisionField(r.division)}));
}
export function joinedGrids(fixedSet,fixedPaper,movingSet,movedPaper){
 if(fixedSet.length===1&&movingSet.length===1&&!fixedSet[0].mask&&!movingSet[0].mask&&sameFrame(fixedSet[0],movingSet[0]))return fixedSet;
 const masked=(set,paper)=>restrictGrids(set,paper).map(r=>({...r,mask:r.mask||paper}));
 return [...masked(fixedSet,fixedPaper),...masked(movingSet,movedPaper)];
}
// In the local frame the existing convex/grid clipping routines apply
// unchanged, even when the sheet was rotated while joining.
export function gridDomainsFor(papers,sets,extended=false,indices=papers.map((_,i)=>i)){
 const domains=[];
 for(const i of indices){
  const paper=papers[i];if(!paper)continue;
  for(const frame of sets[i]||[]){
   const region=frame.mask?intersectRegion(frame.mask,paper):paper;
   if(!region)continue;
   const local=region.map(p=>toGrid(p,frame)),bounds=gridBounds(local,extended);
   if(bounds.x0>bounds.x1+EPS||bounds.y0>bounds.y1+EPS)continue;
   domains.push({frame,local,bounds,extended,piece:i});
  }
 }
 return domains;
}
const containsLocal=(p,d)=>gridAreaContains(p,d.extended,d.local);
export const domainsAt=(raw,domains)=>domains.filter(d=>containsLocal(toGrid(raw,d.frame),d));
export const domainContains=(raw,domains)=>domainsAt(raw,domains).length>0;
const latticeBounds=(d,step,k)=>[Math.ceil((d.bounds[k+'0']-EPS)/step),Math.floor((d.bounds[k+'1']+EPS)/step)];
const domainStep=(d,division)=>{
 const base=SIZE/frameDivision(d.frame,division),b=d.bounds;
 return base*Math.max(1,Math.ceil(Math.max(b.x1-b.x0,b.y1-b.y0)/(base*4096)));
};
const clampInt=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
export function gridLineAt(d,k,value){
 const l=gridSegment(k,value,d.extended,d.local);
 return l?{a:fromGrid(l.a,d.frame),b:fromGrid(l.b,d.frame),type:'U'}:null;
}
export function* gridLines(domains,division){
 for(const d of domains)for(const k of ['x','y']){
  const step=domainStep(d,division);
  const [lo,hi]=latticeBounds(d,step,k);
  for(let i=lo;i<=hi;i++){const l=gridLineAt(d,k,i*step);if(l)yield l;}
 }
}
export function nearestDomainPoint(raw,domains,division){
 let best=null,bestDistance=Infinity;
 for(const d of domains){
  const step=domainStep(d,division);
  const q=toGrid(raw,d.frame),[x0,x1]=latticeBounds(d,step,'x'),[y0,y1]=latticeBounds(d,step,'y');
  if(x0>x1||y0>y1)continue;
  const ix=clampInt(Math.round(q.x/step),x0,x1),iy=clampInt(Math.round(q.y/step),y0,y1);
  for(const dx of [0,-1,1])for(const dy of [0,-1,1]){
   const x=ix+dx,y=iy+dy;if(x<x0||x>x1||y<y0||y>y1)continue;
   const p=pt(x*step,y*step);if(!containsLocal(p,d))continue;
   const world=fromGrid(p,d.frame),distance=dist(raw,world);
   if(distance<bestDistance-EPS){best={p:world,kind:'grid'};bestDistance=distance;}
  }
 }
 return best;
}
function axisFlags(p,d,step){
 const near=n=>Math.abs(n-Math.round(n/step)*step)<=EPS;
 const x=near(p.x),y=near(p.y),[c,s]=basis(d.frame);
 const aligned=c===0||s===0;
 return {both:x&&y,aligned,x:aligned&&(s===0?x:y),y:aligned&&(s===0?y:x)};
}
export function domainCrossings(line,raw,radius,domains,division){
 const cs=[];
 for(const d of domains){
  const step=domainStep(d,division),localRadius=radius/frameScale(d.frame);
  const a=toGrid(line.a,d.frame),b=toGrid(line.b,d.frame),p=toGrid(raw,d.frame),delta=sub(b,a);
  for(const k of ['x','y']){
   if(Math.abs(delta[k])<EPS)continue;
   const [lo,hi]=latticeBounds(d,step,k);
   const min=Math.max(lo,Math.ceil((p[k]-localRadius-EPS)/step)),max=Math.min(hi,Math.floor((p[k]+localRadius+EPS)/step));
   for(let i=min;i<=max;i++){
    const t=(i*step-a[k])/delta[k];
    if(t<-1e-9||t>1+1e-9)continue;
    const local=lerp(a,b,Math.max(0,Math.min(1,t)));
    if(!containsLocal(local,d))continue;
    // Keep exact points on the original crease, without roundoff from
    // transforming a projected point back from a rotated frame.
    cs.push({p:lerp(line.a,line.b,Math.max(0,Math.min(1,t))),kind:'grid-line',gridAxes:axisFlags(local,d,step)});
   }
  }
 }
 return cs;
}
// Keep always-grid angle snapping local. Along a straight line one of the
// two grid axes crosses at least every sqrt(2) grid spacings.
export function nearbyDomainCrossings(line,raw,domains,division){
 const candidates=[];
 for(const d of domainsAt(raw,domains)){
  const limit=2*domainStep(d,division)*frameScale(d.frame)+EPS;
  for(const c of domainCrossings(line,raw,limit,[d],division)){
   if(dist(raw,c.p)<=limit)candidates.push(c);
  }
 }
 return candidates;
}
export function nearestDomainAxis(raw,domains,division,zoom,orientation='both'){
 const limit=12/Math.max(zoom,1e-9);let best=null,bestDistance=limit;
 for(const d of domains){
  const step=domainStep(d,division);
  const q=toGrid(raw,d.frame);
  // A visible axis can only be picked in or near its own region. As with
  // the fixed grid, do not invent a line in blank space.
  for(const k of ['x','y']){
   if(k==='x'&&orientation==='horizontal'||k==='y'&&orientation==='vertical')continue;
   const [lo,hi]=latticeBounds(d,step,k);
   if(lo>hi)continue;
   const l=gridLineAt(d,k,clampInt(Math.round(q[k]/step),lo,hi)*step);
   if(!l)continue;
   const distance=lineDist(raw,l);
   if(distance<bestDistance-EPS){best=l;bestDistance=distance;}
  }
 }
 return best;
}
export function roundInFrame(raw,frame,division){
 const step=SIZE/frameDivision(frame,division),q=toGrid(raw,frame);
 return fromGrid(pt(Math.round(q.x/step)*step,Math.round(q.y/step)*step),frame);
}
