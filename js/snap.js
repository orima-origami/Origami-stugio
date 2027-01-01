// Snap candidates are expressed in paper coordinates. The tolerance is in
// screen CSS pixels, so zooming never changes the physical hit radius.
import {state,gridSnapEnabled,currentGridDomains,visibleLines,visibleLineEntries,visibleBoundary,visiblePoint} from './state.js?v=2.9.6';
import {SIZE,EPS,pt,dist,add,sub,lerp,project,lineDist,intersection,param,inside,bound,boundary,contentBounds,validWorkPoint,workPaper,clip} from './geometry.js?v=2.9.6';

import {nearestDomainPoint,domainCrossings,domainContains,domainsAt,nearbyDomainCrossings} from './paper-grid.js?v=2.9.6';

import {buildSpatialIndex,pointBox,around} from './spatial-index.js?v=2.9.6';

// Keep a few recent immutable sources, including the active drag targets.
// A settings or paper change must invalidate even unchanged crease arrays.
const vertexCaches=[],lineContexts=[],vertexIndexes=new WeakMap();
function recent(cache,source,extra,create){
 const paper=state.papers,settings=state.paperSettings;
 const i=cache.findIndex(c=>c.source===source&&c.paper===paper&&c.settings===settings&&c.extra===extra);
 if(i>=0){const [entry]=cache.splice(i,1);cache.unshift(entry);return entry.value;}
 const value=create();cache.unshift({source,paper,settings,extra,value});
 if(cache.length>3)cache.pop();
 return value;
}
function lineContext(source=state.lines){
 return recent(lineContexts,source,null,()=>{
  const entries=visibleLineEntries(source),lines=entries.map(e=>e.line),edges=visibleBoundary();
  return {entries,lines,edges,index:buildSpatialIndex(lines),edgeIndex:buildSpatialIndex(edges)};
 });
}
function linesNear(source,p,radius,includeBoundary=true){
 const c=lineContext(source),box=around(p,radius);
 const lines=c.index.query(box,EPS).map(i=>c.lines[i]);
 if(includeBoundary)for(const i of c.edgeIndex.query(box,EPS))lines.push(c.edges[i]);
 return lines;
}
function verticesNear(source,p,radius){
 const vertices=vertexData(source);
 let index=vertexIndexes.get(vertices);
 if(!index){index=buildSpatialIndex(vertices,v=>pointBox(v.p));vertexIndexes.set(vertices,index);}
 return index.query(around(p,radius),EPS).map(i=>vertices[i]);
}

const priority={endpoint:0,intersection:0,'boundary-intersection':0,corner:0,'grid-line':1,grid:2,line:3};
const candidate=(p,kind)=>({p:pt(p.x,p.y),kind});
export const snapRadius=()=>state.snapTolerance/Math.max(state.zoom,1e-9);

// Cache and deduplicate vertices by a tolerance-aware spatial hash.
export function vertexData(source=state.lines,includeBoundary=true){
  return recent(vertexCaches,source,includeBoundary,()=>computeVertices(source,includeBoundary));
}
function computeVertices(source,includeBoundary){
  const context=lineContext(source);source=context.lines;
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
  const edges=includeBoundary?context.edges:[];
  for(const l of edges)insert(l.a,'corner');
  for(const l of source){insert(l.a,'endpoint');insert(l.b,'endpoint');}
  // Real finite paper edges intersect real finite creases. Derive these
  // points, never store them as persistent vertices or imaginary extensions.
  if(includeBoundary)for(let i=0;i<source.length;i++)for(const j of context.edgeIndex.query(context.index.boxes[i],EPS)){
   const a=source[i],b=edges[j],p=intersection(a,b);
   if(p){insert(p,'boundary-intersection');continue;}
   // Collinear overlap has no unique crossing; only its real end contacts.
   for(const q of [a.a,a.b])if(lineDist(q,b)<=EPS)insert(q,'boundary-intersection');
  }
  // A bounding box sweep skips pairs that cannot intersect.
  // Preserve the old x-sweep order (including exact ties) so coincident
  // candidates keep their original identity; the tree prunes both axes.
  const sorted=source.map((l,i)=>({l,i,box:context.index.boxes[i]})).sort((a,b)=>a.box.x0-b.box.x0);
  const index=buildSpatialIndex(sorted,x=>x.box);
  for(let i=0;i<sorted.length;i++){
    for(const j of index.query(index.boxes[i],EPS)){
      if(j<=i)continue;
      const p=intersection(sorted[i].l,sorted[j].l);if(p)insert(p,'intersection');
    }
  }
  return points;
}
export function nearestLine(raw,includeBoundary=false){
  let best=12/Math.max(state.zoom,1e-9),index=-1;
  const c=lineContext(),box=around(raw,best);
  let target=null;
  const entries=c.index.query(box,EPS).map(i=>c.entries[i]);
  if(includeBoundary)for(const i of c.edgeIndex.query(box,EPS))entries.push({line:c.edges[i],index:state.lines.length+i});
  for(const e of entries){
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
export function snapOnLineInfo(raw,l,{featuresOnly=false,exclude=null}={}){
  const p=project(raw,l);
  if(!state.snap)return {p,kind:'free'};
  const radius=snapRadius(),cs=[];
  if(state.snapVertices){
    for(const v of verticesNear(state.lines,p,radius+EPS)){
      if(dist(v.p,p)<=radius+EPS&&lineDist(v.p,l)<EPS)cs.push(candidate(project(v.p,l),v.kind));
    }
  }
  if(state.snapLines){
    const c=lineContext(),pad=(Math.max(c.index.maxSpan,c.edgeIndex.maxSpan)+dist(l.a,l.b))*2e-8+EPS;
    for(const m of linesNear(state.lines,p,radius+pad)){
      const q=intersection(l,m);
      if(q&&dist(q,p)<=radius+EPS)cs.push({...candidate(project(q,l),m.type==='B'||l.type==='B'?'boundary-intersection':'intersection'),fromLine:true,...(featuresOnly?{targetLine:m}:{})});
    }
  }
  if(gridSnapEnabled())cs.push(...gridCrossings(l,p,radius));
  const acceptable=c=>!exclude||dist(c.p,exclude)>EPS;
  const exact=preferred(p,cs.filter(acceptable),radius);
  if(exact)return exact;
  if(!featuresOnly)return {p,kind:'guide'};
  if(gridSnapEnabled()&&state.gridAlways&&inGrid(p)){
   const candidates=nearbyDomainCrossings(l,p,currentGridDomains(),state.grid).filter(acceptable);
   const near=nearest(p,candidates,Infinity);if(near)return near;
  }
  return {p:null,kind:'unavailable'};
}
// Grab an exact feature rather than a free midpoint between grid points.
// Snapping an arbitrary midpoint to the lattice shifts the real endpoints.
export function translationAnchor(raw,l){
  const p=project(raw,l);
  if(!state.snap)return p;
  const candidates=[candidate(l.a,'endpoint'),candidate(l.b,'endpoint')];
  if(state.snapVertices)for(const v of vertexData())if(v.kind==='boundary-intersection'&&lineDist(v.p,l)<=EPS)candidates.push(candidate(project(v.p,l),v.kind));
  if(gridSnapEnabled()){
    for(const c of gridCrossings(l,p,dist(l.a,l.b)+EPS)){
      const g=gridPoint(c.p);if(g&&dist(c.p,g.p)<=EPS)candidates.push(c);
    }
  }
  return nearest(p,candidates,Infinity).p;
}
export function snapPointInfo(raw,{source=state.lines,preferGrid=false,featuresOnly=false}={}){
  const area=workPaper(state.allowOutside);
  if(!state.snap)return {p:bound(raw,area),kind:'free'};
  const radius=snapRadius(),cs=[],projections=[];
  if(state.snapVertices){
    const v=nearest(raw,verticesNear(source,raw,radius).filter(v=>inside(v.p,area)),radius);
    // A very close real vertex takes precedence over the grid.
    if(state.snapPriority==='balanced'&&v&&dist(raw,v.p)<=Math.min(radius,5/state.zoom))return v;
    if(v)cs.push(v);
  }
  const grid=gridSnapEnabled()?gridPoint(raw):null;
  if(grid)cs.push(grid);
  if(state.snapLines){
    for(const l of linesNear(source,raw,radius)){
      const p=project(raw,l);
      if(dist(raw,p)>radius||!inside(p,area))continue;
      if(!featuresOnly)projections.push({...candidate(p,'line'),targetLine:l});
      if(gridSnapEnabled())cs.push(...gridCrossings(l,p,radius).map(c=>({...c,targetLine:l})));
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
  return grid&&state.gridAlways&&inGrid(raw)?grid:featuresOnly?{p:null,kind:'unavailable'}:{p:bound(raw,area),kind:'free'};
}
// A deliberate repair-vertex pick is independent of ordinary grid/snap
// preferences. No arbitrary point along a crease is a vertex candidate.
// Include real paper corners/edge intersections so they can report that
// they are outside the interior-vertex theorem domain.
export function repairVertexInfo(raw){
 const radius=12/Math.max(state.zoom,1e-9),area=workPaper(state.allowOutside);
 return nearest(raw,verticesNear(state.lines,raw,radius).filter(v=>inside(v.p,area)),radius);
}
// Two-point drawing accepts only concrete features while snap is enabled.
// Other construction tools retain their original guide/projection behavior.
// A directly targeted real vertex takes precedence over the angle increment.
export function snapDrawPoint(raw,origin){
 const use=result=>{state.snapTarget=result.p?result:null;return result.p;};
 if(!state.snap||!state.angleSnap||!origin)return use(snapPointInfo(raw,{featuresOnly:true}));
 const area=workPaper(state.allowOutside),radius=snapRadius();
 if(state.snapVertices){
  const vertex=nearest(raw,verticesNear(state.lines,raw,radius).filter(v=>inside(v.p,area)),radius);
  if(vertex)return use(vertex);
 }
 if(dist(raw,origin)<EPS)return use({p:origin,kind:'free'});
 const step=state.angleStep*Math.PI/180,d=sub(raw,origin);
 const angle=Math.round(Math.atan2(d.y,d.x)/step)*step;
 const ray=clip(origin,pt(Math.cos(angle),Math.sin(angle)),true,state.attribute,area);
 if(!ray)return use({p:null,kind:'unavailable'});
 // A real segment directly hit by the pointer is a deliberate length
 // reference: use its finite intersection with the angular ray, not the
 // arbitrary orthogonal projection onto that segment or the ray.
 let hit=null;
 if(state.snapLines){
  const reach=Math.min(radius,8/Math.max(state.zoom,1e-9));
  for(const l of linesNear(state.lines,raw,reach)){
   const distance=lineDist(raw,l);
   if(distance>reach)continue;
   const q=intersection(ray,l);
   if(!q||dist(q,origin)<=EPS)continue;
   const p=project(q,ray),error=dist(raw,p);
   if(!hit||distance<hit.distance-EPS||Math.abs(distance-hit.distance)<=EPS&&error<hit.error-EPS)
    hit={p,kind:l.type==='B'?'boundary-intersection':'intersection',targetLine:l,distance,error};
  }
 }
 const result=hit?{p:hit.p,kind:hit.kind,targetLine:hit.targetLine}:snapOnLineInfo(raw,ray,{featuresOnly:true,exclude:origin});
 return use({...result,angle:((Math.round(angle*180/Math.PI*10)/10)%360+360)%360});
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
  const grid=gridSnapEnabled()?gridPoint(desired):null;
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
