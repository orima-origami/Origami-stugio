// Snap candidates are expressed in paper coordinates. The tolerance is in
// screen CSS pixels, so zooming never changes the physical hit radius.
import {state,currentGridDomains,visibleLines,visibleLineEntries,visibleBoundary,visiblePoint} from './state.js?v=2.7.4';
import {SIZE,EPS,pt,dist,add,sub,lerp,project,lineDist,intersection,param,inside,bound,boundary,contentBounds,validWorkPoint,workPaper,clip} from './geometry.js?v=2.7.4';

import {nearestDomainPoint,domainCrossings,domainContains,domainsAt} from './paper-grid.js?v=2.7.4';

const vertexCaches=[{},{}];
const priority={endpoint:0,intersection:0,'boundary-intersection':0,corner:0,'grid-line':1,grid:2,line:3};
const candidate=(p,kind)=>({p:pt(p.x,p.y),kind});
export const snapRadius=()=>state.snapTolerance/Math.max(state.zoom,1e-9);

// Cache and deduplicate vertices by a tolerance-aware spatial hash.
export function vertexData(source=state.lines,includeBoundary=true){
  const cache=vertexCaches[Number(includeBoundary)],paper=state.papers,settings=state.paperSettings;
  if(cache.source===source&&cache.paper===paper&&cache.settings===settings)return cache.vertices;
  const original=source;source=visibleLines(source);
  const points=[], buckets=new Map(), step=EPS;
  const key=(x,y)=>x+','+y;
  function insert(p,kind){
    if(!validWorkPoint(p)||!visiblePoint(p))return;
    const x=Math.floor(p.x/step),y=Math.floor(p.y/step);
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      const list=buckets.get(key(x+dx,y+dy))||[];
      if(list.some(v=>dist(v.p,p)<EPS))return;
    }
    const v=candidate(p,kind),k=key(x,y);
    if(!buckets.has(k))buckets.set(k,[]);
    buckets.get(k).push(v);points.push(v);
  }
  const edges=includeBoundary?visibleBoundary():[];
  for(const l of edges)insert(l.a,'corner');
  // Real finite paper edges intersect real finite creases. Derive these
  // points, never store them as persistent vertices or imaginary extensions.
  const box=l=>({l,x0:Math.min(l.a.x,l.b.x),x1:Math.max(l.a.x,l.b.x),y0:Math.min(l.a.y,l.b.y),y1:Math.max(l.a.y,l.b.y)});
  const edgeBoxes=edges.map(box);
  const creaseBoxes=source.map(box);
  for(const a of creaseBoxes)for(const b of edgeBoxes){
   if(a.x1<b.x0-EPS||b.x1<a.x0-EPS||a.y1<b.y0-EPS||b.y1<a.y0-EPS)continue;
   const p=intersection(a.l,b.l);
   if(p){insert(p,'boundary-intersection');continue;}
   // Collinear overlap has no unique crossing; only its real end
   // contacts count, not arbitrary points along the shared segment.
   for(const q of [a.l.a,a.l.b])if(lineDist(q,b.l)<=EPS)insert(q,'boundary-intersection');
  }
  for(const l of source){insert(l.a,'endpoint');insert(l.b,'endpoint');}
  // A bounding box sweep skips pairs that cannot intersect.
  const boxes=creaseBoxes.sort((a,b)=>a.x0-b.x0);
  for(let i=0;i<boxes.length;i++){
    const a=boxes[i];
    for(let j=i+1;j<boxes.length&&boxes[j].x0<=a.x1+EPS;j++){
      const b=boxes[j];
      if(b.y0>a.y1+EPS||a.y0>b.y1+EPS)continue;
      const p=intersection(a.l,b.l);if(p)insert(p,'intersection');
    }
  }
  Object.assign(cache,{source:original,paper,settings,vertices:points});return points;
}
export function nearestLine(raw,includeBoundary=false){
  let best=12/Math.max(state.zoom,1e-9),index=-1;
  const entries=visibleLineEntries(),edges=includeBoundary?visibleBoundary():[];
  let target=null;
  for(const e of [...entries,...edges.map((line,i)=>({line,index:state.lines.length+i}))]){
   const d=lineDist(raw,e.line);if(d<best){best=d;index=e.index;target=e.line;}
  }
  return index<0?null:{index,line:state.lines[index]||target};
}
const vertexKinds=new Set(['endpoint','intersection','boundary-intersection','corner']);
function preference(c,mode=state.snapPriority){
 if(mode==='vertex')return vertexKinds.has(c.kind)?0:1;
 if(mode==='grid')return ['grid','grid-line'].includes(c.kind)?0:1;
 if(mode==='line')return c.kind==='line'||c.kind==='grid-line'||c.fromLine?0:1;
 return 0;
}
function preferred(raw,candidates,radius){
 if(state.snapPriority==='balanced')return nearest(raw,candidates,radius);
 const eligible=candidates.filter(c=>dist(raw,c.p)<=radius);
 if(!eligible.length)return null;
 const rank=eligible.reduce((min,c)=>Math.min(min,preference(c)),Infinity);
 return nearest(raw,eligible.filter(c=>preference(c)===rank),radius);
}
function nearest(raw,candidates,radius){
  let best=null,d=Infinity;
  for(const c of candidates){
    const n=dist(raw,c.p);
    if(n>radius)continue;
    if(n<d-EPS||(Math.abs(n-d)<=EPS&&(priority[c.kind]??9)<(priority[best?.kind]??9))){best=c;d=n;}
  }
  return best;
}
// Grid snapping follows only the real reference grid (or its optional
// extension). In an enlarged blank margin never clamp to a fabricated grid.
function gridPoint(raw){
 const domains=currentGridDomains(),local=state.gridAlways?domainsAt(raw,domains):[];
 // A narrow piece with no lattice point must not jump into a distant
 // neighboring sheet simply because "always grid" is enabled.
 return nearestDomainPoint(raw,local.length?local:domains,state.grid);
}
const inGrid=p=>domainContains(p,currentGridDomains());
function gridCrossings(l,p,radius){return domainCrossings(l,p,radius,currentGridDomains(),state.grid);}
export function snapOnLineInfo(raw,l){
  const p=project(raw,l);
  if(!state.snap)return {p,kind:'free'};
  const radius=snapRadius(),cs=[];
  if(state.snapVertices){
    for(const v of vertexData()){
      if(dist(v.p,p)<=radius+EPS&&lineDist(v.p,l)<EPS)cs.push(candidate(project(v.p,l),v.kind));
    }
  }
  if(state.snapLines){
    for(const m of [...visibleLines(),...visibleBoundary()]){
      const q=intersection(l,m);
      if(q&&dist(q,p)<=radius+EPS)cs.push({...candidate(project(q,l),m.type==='B'||l.type==='B'?'boundary-intersection':'intersection'),fromLine:true});
    }
  }
  if(state.snapGrid)cs.push(...gridCrossings(l,p,radius));
  return preferred(p,cs,radius)||{p,kind:'guide'};
}
// Grab an exact feature rather than a free midpoint between grid points.
// Snapping an arbitrary midpoint to the lattice shifts the real endpoints.
export function translationAnchor(raw,l){
  const p=project(raw,l);
  if(!state.snap)return p;
  const candidates=[candidate(l.a,'endpoint'),candidate(l.b,'endpoint')];
  if(state.snapVertices)for(const v of vertexData())if(v.kind==='boundary-intersection'&&lineDist(v.p,l)<=EPS)candidates.push(candidate(project(v.p,l),v.kind));
  if(state.snapGrid){
    for(const c of gridCrossings(l,p,dist(l.a,l.b)+EPS)){
      const g=gridPoint(c.p);if(g&&dist(c.p,g.p)<=EPS)candidates.push(c);
    }
  }
  return nearest(p,candidates,Infinity).p;
}
export function snapPointInfo(raw,{source=state.lines,preferGrid=false}={}){
  const area=workPaper(state.allowOutside);
  if(!state.snap)return {p:bound(raw,area),kind:'free'};
  const radius=snapRadius(),cs=[],projections=[];
  if(state.snapVertices){
    const v=nearest(raw,vertexData(source).filter(v=>inside(v.p,area)),radius);
    // A very close real vertex takes precedence over the grid.
    if(state.snapPriority==='balanced'&&v&&dist(raw,v.p)<=Math.min(radius,5/state.zoom))return v;
    if(v)cs.push(v);
  }
  const grid=state.snapGrid?gridPoint(raw):null;
  if(grid)cs.push(grid);
  if(state.snapLines){
    for(const l of [...visibleLines(source),...visibleBoundary()]){
      const p=project(raw,l);
      if(dist(raw,p)>radius||!inside(p,area))continue;
      projections.push({...candidate(p,'line'),targetLine:l});
      if(state.snapGrid)cs.push(...gridCrossings(l,p,radius).map(c=>({...c,targetLine:l})));
    }
  }
  if(state.snapPriority!=='balanced'){
    const result=preferred(raw,[...cs,...(preferGrid&&grid&&state.gridAlways&&inGrid(raw)?[]:projections)],radius);
    if(result)return result;
  }
  const exact=nearest(raw,cs,radius);
  if(exact)return exact;
  // Always-grid translation does not fall back to an arbitrary projection.
  if(preferGrid&&grid&&state.gridAlways&&inGrid(raw))return grid;
  const projection=nearest(raw,projections,radius);
  if(projection)return projection;
  // Preserve V2.0 grid workflow: when grid snapping is enabled,
  // even a tap far from a grid point goes to the nearest grid point.
  return grid&&state.gridAlways&&inGrid(raw)?grid:{p:bound(raw,area),kind:'free'};
}
// Angle snap applies only to the second point of a two-point crease.
export function snapDrawPoint(raw,origin){
 if(!state.snap||!state.angleSnap||!origin)return snapPoint(raw);
 const step=state.angleStep*Math.PI/180,d=sub(raw,origin);
 if(dist(raw,origin)<EPS)return snapPoint(raw);
 const angle=Math.round(Math.atan2(d.y,d.x)/step)*step;
 const ray=clip(origin,pt(Math.cos(angle),Math.sin(angle)),true,state.attribute,workPaper(state.allowOutside));
 const result=ray?snapOnLineInfo(raw,ray):{p:origin,kind:'guide'};
 state.snapTarget={...result,kind:result.kind==='guide'?'angle':result.kind,angle:((Math.round(angle*180/Math.PI*10)/10)%360+360)%360};
 return result.p;
}
export function snapPoint(raw,options){
  const result=snapPointInfo(raw,options);state.snapTarget=result;return result.p;
}
export function snapOnLine(raw,l){
  const result=snapOnLineInfo(raw,l);state.snapTarget=result;return result.p;
}

// A gesture-local spatial index: only actual current destination geometry is
// inserted. The moving selection is removed by the caller, so erased or
// moving-away segments cannot be considered. Fixed buckets avoid scanning
// the entire drawing for each selected endpoint on every pointer move.
function snapBins(items,bounds){
  const step=SIZE/16, buckets=new Map();
  const b=contentBounds(items.map(item=>{const q=bounds(item);return{a:pt(q.x0,q.y0),b:pt(q.x1,q.y1)};})),large=[],range=(lo,hi,k)=>[
    Math.max(Math.floor(b[k+'0']/step),Math.floor(lo/step)),Math.min(Math.floor(b[k+'1']/step),Math.floor(hi/step))
  ];
  for(const item of items){
    const b=bounds(item),[x0,x1]=range(b.x0,b.x1,'x'),[y0,y1]=range(b.y0,b.y1,'y');
    if((x1-x0+1)*(y1-y0+1)>4096){large.push(item);continue;}
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){
      const key=x+':'+y;
      if(!buckets.has(key))buckets.set(key,[]);
      buckets.get(key).push(item);
    }
  }
  return (p,r)=>{
    const [x0,x1]=range(p.x-r,p.x+r,'x'),[y0,y1]=range(p.y-r,p.y+r,'y'),hits=new Set(large);
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)
      for(const item of buckets.get(x+':'+y)||[])hits.add(item);
    return hits;
  };
}
export function createTranslationSnapContext(anchor,moving,targets){
  const features=[],seen=new Set();
  for(const p of [anchor,...moving.flatMap(l=>[l.a,l.b])]){
    const key=Math.round(p.x/EPS)+':'+Math.round(p.y/EPS);
    if(!seen.has(key)){seen.add(key);features.push(p);}
  }
  // When possible, keep horizontal creases on a horizontal grid line
  // and vertical creases on a vertical grid line. Count each direction
  // once so automatic subdivision cannot bias the preference.
  const horizontal=moving.some(l=>Math.abs(l.a.y-l.b.y)<EPS);
  const vertical=moving.some(l=>Math.abs(l.a.x-l.b.x)<EPS);
  const horizontalOnly=moving.length>0&&moving.every(l=>Math.abs(l.a.y-l.b.y)<EPS);
  const verticalOnly=moving.length>0&&moving.every(l=>Math.abs(l.a.x-l.b.x)<EPS);
  return {anchor,features,targets,horizontal,vertical,horizontalOnly,verticalOnly,lineQuery:null,vertexQuery:null};
}
// Whole-pattern translation. A contact at ANY selected endpoint translates
// every selected segment by the same vector. The grab anchor stays exact,
// avoiding the half-grid error. While the grid is active, only actual
// vertices or intersections of a finite crease with grid lines are eligible.
// An arbitrary orthogonal projection can knock BOTH coordinates off-grid.
export function translationSnap(context,rawOffset){
  const {anchor,features,targets}=context,desired=add(anchor,rawOffset);
  let offset=rawOffset,snap={p:desired,kind:'free'};
  if(!state.snap||!inside(desired,workPaper(state.allowOutside)))return {offset,snap};
  const radius=snapRadius();
  const grid=state.snapGrid?gridPoint(desired):null;
  const gridActive=!!grid&&(state.gridAlways&&inGrid(desired)||dist(grid.p,desired)<=radius);
  if(gridActive){offset=sub(grid.p,anchor);snap=grid;}
  if(!state.snapLines&&!state.snapVertices)return {offset,snap};
  if(state.snapLines&&!context.lineQuery){
    context.lineQuery=snapBins([...visibleLines(targets),...visibleBoundary()],l=>({
      x0:Math.min(l.a.x,l.b.x),x1:Math.max(l.a.x,l.b.x),
      y0:Math.min(l.a.y,l.b.y),y1:Math.max(l.a.y,l.b.y)
    }));
  }
  if(state.snapVertices&&!context.vertexQuery){
    context.vertexQuery=snapBins(vertexData(targets),v=>({x0:v.p.x,x1:v.p.x,y0:v.p.y,y1:v.p.y}));
  }
  let bestVertex=null,bestLine=null;

  const betterLine=(old,next)=>!old||next.rank<old.rank||
    (next.rank===old.rank&&better(old,next));
  // Distance to the user's unconstrained drag determines which existing
  // object attracts the pattern, not the position after a grid jump.
  const better=(old,next)=>!old||next.d<old.d-EPS||
    (Math.abs(next.d-old.d)<=EPS&&next.correction<old.correction-EPS);
  for(const feature of features){
    const rawPoint=add(feature,rawOffset);
    if(state.snapVertices){
      for(const v of context.vertexQuery(rawPoint,radius)){
        const d=dist(rawPoint,v.p);
        if(d>radius||!inside(v.p,workPaper(state.allowOutside)))continue;
        const next={d,correction:d,offset:sub(v.p,feature),snap:v};
        if(better(bestVertex,next))bestVertex=next;
      }
    }
    if(state.snapLines){
      for(const l of context.lineQuery(rawPoint,radius)){
        const projected=project(rawPoint,l),d=dist(rawPoint,projected);
        if(d>radius||!inside(projected,workPaper(state.allowOutside)))continue;
        if(!gridActive){
          const next={rank:0,d,correction:d,offset:sub(projected,feature),snap:{p:projected,kind:'line',targetLine:l}};
          if(betterLine(bestLine,next))bestLine=next;
          continue;
        }
        const gridFeature=add(feature,offset);
        // Check crossings near the raw gesture and near the already
        // rounded feature. The latter preserves normal always-grid motion
        // even when the cursor is halfway between two lattice points.
        // Require proximity to the real segment BEFORE considering either.
        const crossings=[
          ...gridCrossings(l,rawPoint,radius),
          ...gridCrossings(l,gridFeature,radius)
        ];
        for(const c of crossings){
          const rawDistance=dist(rawPoint,c.p),gridDistance=dist(gridFeature,c.p);
          if(rawDistance>radius+EPS&&gridDistance>radius+EPS)continue;
          const {x:xGrid,y:yGrid,both,aligned}=c.gridAxes;
          // A horizontal-only selection must not be pulled off its row
          // by the vertical-grid crossing of a slanted target, and vice
          // versa. Parallel off-grid lines intentionally allow alignment
          // to their fixed coordinate (the other axis remains on-grid).
          const diagonal=Math.abs(l.a.x-l.b.x)>=EPS&&Math.abs(l.a.y-l.b.y)>=EPS;
          if(aligned&&state.gridAlways&&diagonal&&
            ((context.horizontalOnly&&!yGrid)||(context.verticalOnly&&!xGrid)))continue;
          // True lattice intersections win over single-axis crossings.
          // For horizontal/vertical sources, keep their row/column if
          // there is a suitable crossing. For mixed/diagonal selections
          // the closest of equally valid crossings wins.
          const rank=both?0:1+(aligned?Number(context.horizontal&&!yGrid)+Number(context.vertical&&!xGrid):0);
          const next={rank,d:rawDistance,correction:gridDistance,offset:sub(c.p,feature),snap:{...c,targetLine:l}};
          if(betterLine(bestLine,next))bestLine=next;
        }
        // No precise crossing nearby: leave the ordinary grid fallback.
        // Never project a grid-constrained gesture to an arbitrary point.
      }
    }
  }
  // Close real vertices take priority; otherwise the nearest finite segment
  // may snap to a valid crossing (or freely to the line with grid inactive).
  const vertexWins=bestVertex&&(!bestLine||bestVertex.d<=Math.min(radius,5/state.zoom)||bestVertex.d<=bestLine.d+EPS);
  let chosen=vertexWins?bestVertex:bestLine;
  if(state.snapPriority==='vertex')chosen=bestVertex||bestLine;
  if(state.snapPriority==='line')chosen=bestLine||bestVertex;
  if(state.snapPriority==='grid'&&gridActive)return {offset,snap};
  if(state.snapPriority==='nearest'){
    const gridCandidate=gridActive?{d:dist(desired,grid.p),offset,snap}:null;
    chosen=[bestVertex,bestLine,gridCandidate].filter(Boolean).sort((a,b)=>a.d-b.d)[0];
  }
  return chosen?{offset:chosen.offset,snap:chosen.snap}:{offset,snap};
}
