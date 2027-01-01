import {buildSpatialIndex,pointBuckets} from './spatial-index.js?v=2.9.7';
// Coordinates use a fixed 600×600 reference grid, y downward.
// The sheet is an independent convex polygon.
export const SIZE=600, EPS=1e-4;
export const pt=(x,y)=>({x,y}), add=(a,b)=>pt(a.x+b.x,a.y+b.y), sub=(a,b)=>pt(a.x-b.x,a.y-b.y), mul=(a,k)=>pt(a.x*k,a.y*k);
export const dot=(a,b)=>a.x*b.x+a.y*b.y, cross=(a,b)=>a.x*b.y-a.y*b.x, norm=a=>Math.hypot(a.x,a.y), dist=(a,b)=>norm(sub(a,b)), normal=a=>pt(-a.y,a.x);
export const unit=a=>norm(a)>EPS?mul(a,1/norm(a)):null;
export const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)), lerp=(a,b,t)=>add(a,mul(sub(b,a),t));
export const MAX_PAPER_COORD=6000, MAX_PAPER_VERTICES=32;
export const rectPaper=(x0=0,y0=0,x1=SIZE,y1=SIZE)=>[pt(x0,y0),pt(x1,y0),pt(x1,y1),pt(x0,y1)];
// Work-area coordinates are bounded for predictable precision; paper is independent.
export const MAX_WORK_COORD=MAX_PAPER_COORD;
export const workRect=Object.freeze(rectPaper(-MAX_WORK_COORD,-MAX_WORK_COORD,MAX_WORK_COORD,MAX_WORK_COORD).map(Object.freeze));
export const validWorkPoint=p=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.x)<=MAX_WORK_COORD+EPS&&Math.abs(p.y)<=MAX_WORK_COORD+EPS;
export const workPaper=(outside=false)=>outside?workRect:activePaper;
export function contentBounds(lines,paper=activePapers){
 const b=paperBounds(paper);
 for(const l of lines)for(const p of [l.a,l.b]){
  b.x0=Math.min(b.x0,p.x);b.x1=Math.max(b.x1,p.x);b.y0=Math.min(b.y0,p.y);b.y1=Math.max(b.y1,p.y);
 }
 return b;
}
const defaultPaper=Object.freeze(rectPaper().map(Object.freeze));
let activePaper=defaultPaper,activePapers=Object.freeze([defaultPaper]),activeIndex=0;
export const MAX_PAPERS=16;
export const getPapers=()=>activePapers;
export const getPaperIndex=()=>activeIndex;
export const asPapers=paper=>Array.isArray(paper?.[0])?paper:[paper];
export function selectPaperIndex(index){if(!Number.isInteger(index)||index<0||index>=activePapers.length)return false;activeIndex=index;activePaper=activePapers[index];return true;}
export const getPaper=()=>activePaper;
export const signedArea=paper=>paper.reduce((sum,p,i)=>sum+cross(p,paper[(i+1)%paper.length]),0)/2;
export function paperBounds(paper=activePapers){
 paper=asPapers(paper).flat();
 const xs=paper.map(p=>p.x),ys=paper.map(p=>p.y);
 return {x0:Math.min(...xs),x1:Math.max(...xs),y0:Math.min(...ys),y1:Math.max(...ys)};
}
// All points are left of every directed edge (clockwise in screen coordinates).
// Allow collinear subdivisions; reject concave, repeated or crossed outlines.
export function normalizePaper(raw){
 if(raw===undefined)return rectPaper();
 if(!Array.isArray(raw)||raw.length<3||raw.length>MAX_PAPER_VERTICES)return null;
 if(raw.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||Math.abs(p.x)>MAX_PAPER_COORD||Math.abs(p.y)>MAX_PAPER_COORD))return null;
 const paper=raw.map(p=>pt(p.x,p.y)),area=signedArea(paper);
 if(Math.abs(area)<EPS)return null;
 if(area<0)paper.reverse();
 for(let i=0;i<paper.length;i++){
  const a=paper[i],b=paper[(i+1)%paper.length],d=unit(sub(b,a));
  if(!d||paper.some((q,j)=>j>i&&dist(q,a)<=EPS))return null;
  if(paper.some(q=>cross(d,sub(q,a))<-EPS))return null;
  const c=paper[(i+2)%paper.length],next=unit(sub(c,b));
  if(!next||Math.abs(cross(d,next))<1e-10&&dot(d,next)<0)return null;
 }
 return paper;
}
// Convex separating-axis test: contact along an edge or point is allowed.
export function papersOverlap(a,b){
 for(const p of [a,b])for(let i=0;i<p.length;i++){
  const n=unit(normal(sub(p[(i+1)%p.length],p[i])));if(!n)continue;
  const aa=a.map(x=>dot(x,n)),bb=b.map(x=>dot(x,n));
  if(Math.min(Math.max(...aa),Math.max(...bb))-Math.max(Math.min(...aa),Math.min(...bb))<=EPS)return false;
 }
 return true;
}
export function normalizePapers(raw){
 if(!Array.isArray(raw)||raw.length<1||raw.length>MAX_PAPERS)return null;
 if(raw.some(p=>!Array.isArray(p)))return null;
 const papers=raw.map(normalizePaper);if(papers.some(p=>!p))return null;
 for(let i=0;i<papers.length;i++)for(let j=0;j<i;j++)if(papersOverlap(papers[i],papers[j]))return null;
 return papers;
}
export function setPapers(raw,index=0){
 const papers=normalizePapers(raw);if(!papers||!Number.isInteger(index)||index<0||index>=papers.length)throw Error('用紙の外周・重複・選択が不正です');
 activePapers=Object.freeze(papers.map(p=>Object.freeze(p.map(Object.freeze))));
 selectPaperIndex(index);return activePapers;
}
export function setPaper(raw){return setPapers([raw===undefined?rectPaper():raw])[0];}
export function samePapers(a,b){return a===b||a.length===b.length&&a.every((p,i)=>samePaper(p,b[i]));}
export function samePaper(a,b){
 return a===b||a.length===b.length&&a.every((p,i)=>dist(p,b[i])<EPS);
}
export const isDefaultPaper=paper=>samePaper(paper,defaultPaper);
export function paperCenter(paper=activePaper){
 let x=0,y=0,area=0;
 for(let i=0;i<paper.length;i++){const a=paper[i],b=paper[(i+1)%paper.length],k=cross(a,b);area+=k;x+=(a.x+b.x)*k;y+=(a.y+b.y)*k;}
 return pt(x/(3*area),y/(3*area));
}
export function inside(p,paper=activePapers,tolerance=EPS){
 if(Array.isArray(paper?.[0]))return paper.some(q=>inside(p,q,tolerance));
 if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))return false;
 for(let i=0;i<paper.length;i++){
  const a=paper[i],d=sub(paper[(i+1)%paper.length],a);
  if(cross(d,sub(p,a))<-tolerance*norm(d))return false;
 }
 return true;
}
export function boundary(paper=activePapers){return asPapers(paper).flatMap(q=>q.map((a,i)=>({a,b:q[(i+1)%q.length],type:'B'})));}
export function onBoundary(p,paper=activePapers){return boundary(paper).some(l=>lineDist(p,l)<=EPS);}
export function bound(p,paper=activePapers){
 if(inside(p,paper,0))return pt(p.x,p.y);
 let best=null,d=Infinity;
 for(const edge of boundary(paper)){const q=project(p,edge),n=dist(p,q);if(n<d){best=q;d=n;}}
 return best;
}
export const line=(a,b,type='M',paper)=>({a:paper?bound(a,paper):pt(a.x,a.y),b:paper?bound(b,paper):pt(b.x,b.y),type});
// Draft shape validation is atomic: existing creases never move or truncate.
export function validatePaperChange(raw,lines,{allowOutside=false}={}){
 const paper=normalizePaper(raw);
 if(!paper||!Array.isArray(raw)||signedArea(raw)<=EPS)return {ok:false,reason:'shape'};
 if(!allowOutside&&lines.some(l=>!inside(l.a,paper)||!inside(l.b,paper)))return {ok:false,reason:'outside'};
 return {ok:true,paper};
}
export function movePaperVertex(paper,index,p){
 return paper.map((q,i)=>i===index?pt(p.x,p.y):q);
}
export function movePaperEdge(paper,index,offset){
 const a=paper[index],b=paper[(index+1)%paper.length],n=unit(normal(sub(b,a)));
 if(!n||!Number.isFinite(offset))return paper;
 return paper.map((p,i)=>i===index||i===(index+1)%paper.length?add(p,mul(n,offset)):p);
}
// Positive homotheties preserve every angle and edge-length ratio.
// Anchor an edge drag at the midpoint of its opposite support face (or
// opposite vertex); anchor a vertex drag at the farthest outline vertex.
export function paperEdgeLock(paper,index){
 const a=paper[index],d=unit(sub(paper[(index+1)%paper.length],a));
 if(!d)return null;
 const n=normal(d),height=Math.max(...paper.map(p=>dot(sub(p,a),n)));
 if(height<=EPS)return null;
 const far=paper.filter(p=>height-dot(sub(p,a),n)<=EPS);
 const lo=Math.min(...far.map(p=>dot(sub(p,a),d))),hi=Math.max(...far.map(p=>dot(sub(p,a),d)));
 return {pivot:add(add(a,mul(n,height)),mul(d,(lo+hi)/2)),n,height};
}
export function paperVertexLock(paper,index){
 const a=paper[index],pivot=paper.reduce((best,p)=>dist(a,p)>dist(a,best)?p:best),span=dist(a,pivot);
 return span>EPS?{pivot,axis:unit(sub(a,pivot)),span}:null;
}
export function scaleOutline(paper,pivot,factor){
 if(!Number.isFinite(factor)||factor<=0)return null;
 const next=paper.map(p=>add(pivot,mul(sub(p,pivot),factor)));
 return normalizePaper(next)?next:null;
}
// The grid is a fixed coordinate system, independent of the sheet.
export function gridBounds(paper=activePapers,extended=false){
 const b=paperBounds(paper);
 return extended?b:{x0:Math.max(0,b.x0),x1:Math.min(SIZE,b.x1),y0:Math.max(0,b.y0),y1:Math.min(SIZE,b.y1)};
}
export function gridAreaContains(p,extended=false,paper=activePapers){
 return inside(p,paper)&&(extended||p.x>=-EPS&&p.x<=SIZE+EPS&&p.y>=-EPS&&p.y<=SIZE+EPS);
}
export function gridSegments(axis,value,extended=false,paper=activePapers){return asPapers(paper).map(p=>gridSegment(axis,value,extended,p)).filter(Boolean);}
export function gridSegment(axis,value,extended=false,paper=activePaper){
 const b=gridBounds(paper,extended);
 if(b.x0>b.x1||b.y0>b.y1)return null;
 const a=axis==='x'?pt(value,b.y0):pt(b.x0,value),z=axis==='x'?pt(value,b.y1):pt(b.x1,value);
 if(axis==='x'&&(value<b.x0-EPS||value>b.x1+EPS)||axis==='y'&&(value<b.y0-EPS||value>b.y1+EPS))return null;
 return clipSegment({a,b:z,type:'U'},paper);
}
export const equal=(a,b)=>dist(a,b)<EPS;
export const sameLine=(a,b)=>(equal(a.a,b.a)&&equal(a.b,b.b))||(equal(a.a,b.b)&&equal(a.b,b.a));
export function param(p,l){const d=sub(l.b,l.a),q=dot(d,d);return q<EPS*EPS?0:dot(sub(p,l.a),d)/q;}
export const project=(p,l)=>lerp(l.a,l.b,clamp(param(p,l)));
export const lineDist=(p,l)=>dist(p,project(p,l));
export function intersection(l,m){const r=sub(l.b,l.a),s=sub(m.b,m.a),det=cross(r,s);if(Math.abs(det)<1e-10)return null;const q=sub(m.a,l.a),t=cross(q,s)/det,u=cross(q,r)/det;return t>=-1e-8&&t<=1+1e-8&&u>=-1e-8&&u<=1+1e-8?lerp(l.a,l.b,clamp(t)):null;}
// Clip a parameter interval against the convex sheet's half-planes.
function clipInterval(p,d,lo,hi,paper){
 for(let i=0;i<paper.length;i++){
  const a=paper[i],edge=unit(sub(paper[(i+1)%paper.length],a));
  const c=cross(edge,sub(p,a)),s=cross(edge,d);
  if(Math.abs(s)<1e-12){if(c<-EPS)return null;continue;}
  const t=-c/s;if(s>0)lo=Math.max(lo,t);else hi=Math.min(hi,t);
  if(hi<lo)return null;
 }
 return [lo,hi];
}
export function clip(p,dir,ray=false,type='M',paper=activePaper){
 const d=unit(dir);if(!d)return null;
 const range=clipInterval(p,d,ray?0:-Infinity,Infinity,paper);
 if(!range||range[1]-range[0]<=EPS)return null;
 return line(add(p,mul(d,range[0])),add(p,mul(d,range[1])),type,paper);
}
export function clipSegment(l,paper=activePaper){
 const d=sub(l.b,l.a);
 const range=clipInterval(l.a,d,0,1,paper);
 if(!range||norm(d)*(range[1]-range[0])<=EPS)return null;
 return line(lerp(l.a,l.b,range[0]),lerp(l.a,l.b,range[1]),l.type,paper);
}
export function bisector(a,b,c){const u=unit(sub(a,b)),v=unit(sub(c,b));if(!u||!v||norm(sub(u,v))<1e-7)return null;const sum=add(u,v);return norm(sum)<1e-7?{origin:b,dir:normal(u),straight:true}:{origin:b,dir:sum,straight:false};}
export function perpBisector(a,b,type,paper=activePaper){return clip(lerp(a,b,.5),normal(sub(b,a)),false,type,paper);}
export function reflect(p,a,b){const d=sub(b,a),q=dot(d,d);return q<EPS*EPS?p:sub(mul(add(a,mul(d,dot(sub(p,a),d)/q)),2),p);}
export function rotate(p,c,degrees){const a=degrees*Math.PI/180,d=sub(p,c);return add(c,pt(d.x*Math.cos(a)-d.y*Math.sin(a),d.x*Math.sin(a)+d.y*Math.cos(a)));}
export function splitParams(l,source,index=-1){const ts=[];const push=p=>{if(p&&lineDist(p,l)<EPS){const t=param(p,l);if(t>0&&t<1)ts.push(t);}};source.forEach((m,i)=>{if(i!==index){push(intersection(l,m));push(m.a);push(m.b);}});return ts;}
export function segments(l,ts,paper){const length=dist(l.a,l.b);if(length<EPS)return [];const sorted=[0,...ts.filter(t=>Number.isFinite(t)&&t>0&&t<1),1].sort((a,b)=>a-b);const keep=[0];for(const t of sorted.slice(1,-1))if((t-keep.at(-1))*length>EPS&&(1-t)*length>EPS)keep.push(t);keep.push(1);return keep.slice(1).map((t,i)=>line(lerp(l.a,l.b,keep[i]),lerp(l.a,l.b,t),l.type,paper));}
export function splitAll(source,paper,extra=[]){
 const candidates=extra.length?[...source,...extra]:source;
 const spatial=buildSpatialIndex(candidates),result=[],endpoints=pointBuckets(EPS);
 // intersection() accepts parameters within 1e-8 of either end. Retain
 // that allowance even for long lines and preserve the old pair order.
 const pad=EPS+spatial.maxSpan*4e-8;
 source.forEach((l,i)=>{
  const ts=[];
  const push=p=>{if(p&&lineDist(p,l)<EPS){const t=param(p,l);if(t>0&&t<1)ts.push(t);}};
  for(const j of spatial.query(spatial.boxes[i],pad)){
   if(i===j)continue;const m=candidates[j];
   push(intersection(l,m));push(m.a);push(m.b);
  }
  for(const part of segments(l,ts,paper)){
   if(endpoints.near(part.a).some(j=>result[j].type===part.type&&sameLine(result[j],part)))continue;
   const n=result.length;result.push(part);endpoints.add(part.a,n);endpoints.add(part.b,n);
  }
 });
 return result;
}
export function graph(source,{aux=false,border=false,paper=activePapers}={}){
 if(Array.isArray(paper?.[0])){
  const points=[],edges=[];
  for(const sheet of paper){
   const g=graph(source,{aux,border,paper:sheet}),offset=points.length;
   for(const p of g.points)points.push(p);
   for(const e of g.edges)edges.push({...e,a:e.a+offset,b:e.b+offset});
  }
  return {points,edges};
 }
 const all=splitAll([...source.filter(l=>aux||l.type!=='U').map(l=>clipSegment(l,paper)).filter(Boolean),...(border?boundary(paper):[])]);
 const points=[],edges=[],buckets=pointBuckets(EPS),edgeMap=new Map();
 const id=p=>{
  let i=buckets.near(p).find(j=>equal(p,points[j]));
  if(i===undefined){i=points.length;points.push(p);buckets.add(p,i);}
  return i;
 };
 for(const l of all){
  const a=id(l.a),b=id(l.b);if(a===b)continue;
  const key=Math.min(a,b)+':'+Math.max(a,b),e=edgeMap.get(key);
  if(e){if(l.type==='B'||e.type==='B'){e.type='B';e.conflict=false;}else if(e.type!==l.type)e.conflict=true;}
  else{const edge={a,b,type:l.type,conflict:false};edges.push(edge);edgeMap.set(key,edge);}
 }
 return {points,edges};
}
// Read-only local flat-foldability analysis. The graph resolves crossings and
// collinear overlaps without modifying source creases or the undo history.
// Angular tolerance is the historical 1e-4 rad (approximately 0.00573°).
export const KAWASAKI_TOLERANCE=1e-4;
export function checkTheorems(source,modes=['M','K'],paper=activePapers,{sheetIndices}={}){
 const details=[],conflicts=[];
 const results=Object.fromEntries(modes.map(mode=>[mode,{bad:[],checked:[],undetermined:[],conflict:false,details,conflicts}]));
 if(!modes.length||!paper.length)return results;
 const folds=source.filter(l=>l.type==='M'||l.type==='V');
 for(const [index,sheet] of asPapers(paper).entries()){
  const sheetIndex=sheetIndices?.[index]??index,outline=boundary(sheet);
  // Creases drawn exactly along a sheet edge are not interior folding rays.
  const relevant=folds.filter(l=>{
   const c=clipSegment(l,sheet);
   return c&&!outline.some(e=>lineDist(c.a,e)<=EPS&&lineDist(c.b,e)<=EPS);
  });
  const g=graph(relevant,{paper:sheet}),adj=g.points.map(()=>[]);
  for(const e of g.edges){
   adj[e.a].push(e);adj[e.b].push(e);
   if(e.conflict){
    const a=g.points[e.a],b=g.points[e.b];
    conflicts.push({sheetIndex,a,b,point:lerp(a,b,.5)});
   }
  }
  for(let i=0;i<g.points.length;i++){
   const p=g.points[i],es=adj[i];
   if(!es.length||outline.some(e=>lineDist(p,e)<=EPS))continue;
   const rays=es.map(e=>{
    const q=sub(g.points[e.a===i?e.b:e.a],p);
    return {angle:(Math.atan2(q.y,q.x)+2*Math.PI)%(2*Math.PI),type:e.conflict?'?':e.type,end:g.points[e.a===i?e.b:e.a]};
   }).sort((a,b)=>a.angle-b.angle);
   const degree=rays.length,mountain=rays.filter(r=>r.type==='M').length,valley=rays.filter(r=>r.type==='V').length,ambiguous=degree-mountain-valley;
   const sectors=rays.map((r,j)=>(j===degree-1?rays[0].angle+2*Math.PI:rays[j+1].angle)-r.angle);
   const even=degree%2===0;
   const alternating=even?[sectors.reduce((sum,a,j)=>sum+(j%2===0?a:0),0),sectors.reduce((sum,a,j)=>sum+(j%2===1?a:0),0)]:null;
   const delta=mountain-valley;
   const possible=[-2,2].some(target=>Math.abs(target-delta)<=ambiguous&&(target-delta+ambiguous)%2===0);
   const maekawa=possible?(ambiguous?'unknown':'pass'):'fail';
   const kawasaki=even&&Math.abs(alternating[0]-Math.PI)<KAWASAKI_TOLERANCE?'pass':'fail';
   details.push({point:p,sheetIndex,degree,mountain,valley,ambiguous,rays,sectors,alternating,maekawa,kawasaki});
   for(const mode of modes){
    const r=results[mode],verdict=mode==='M'?maekawa:kawasaki;
    if(verdict==='unknown'){r.undetermined.push(p);continue;}
    r.checked.push(p);if(verdict==='fail')r.bad.push(p);
   }
  }
 }
 for(const mode of modes)results[mode].conflict=conflicts.length>0;
 return results;
}
export function checkTheorem(source,mode,paper=activePapers){return checkTheorems(source,[mode],paper)[mode];}
