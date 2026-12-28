// Snap candidates are expressed in paper coordinates. The tolerance is in
// screen CSS pixels, so zooming never changes the physical hit radius.
import {state} from './state.js?v=2.5.15';
import {SIZE,EPS,pt,dist,add,sub,lerp,project,lineDist,intersection,param,inside,bound,boundary} from './geometry.js?v=2.5.15';

const borders=boundary();
let cacheSource=null,cacheVertices=[];
const priority={endpoint:0,intersection:0,corner:0,'grid-line':1,grid:2,line:3};
const candidate=(p,kind)=>({p:bound(p),kind});
export const snapRadius=()=>state.snapTolerance/Math.max(state.zoom,1e-9);

// Cache and deduplicate vertices by a tolerance-aware spatial hash.
export function vertexData(source=state.lines){
  if(cacheSource===source)return cacheVertices;
  const points=[], buckets=new Map(), step=EPS;
  const key=(x,y)=>x+','+y;
  function insert(p,kind){
    if(!inside(p))return;
    const x=Math.floor(p.x/step),y=Math.floor(p.y/step);
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      const list=buckets.get(key(x+dx,y+dy))||[];
      if(list.some(v=>dist(v.p,p)<EPS))return;
    }
    const v=candidate(p,kind),k=key(x,y);
    if(!buckets.has(k))buckets.set(k,[]);
    buckets.get(k).push(v);points.push(v);
  }
  for(const l of borders)insert(l.a,'corner');
  for(const l of source){insert(l.a,'endpoint');insert(l.b,'endpoint');}
  // A bounding box sweep skips pairs that cannot intersect.
  const boxes=source.map(l=>({l,x0:Math.min(l.a.x,l.b.x),x1:Math.max(l.a.x,l.b.x),y0:Math.min(l.a.y,l.b.y),y1:Math.max(l.a.y,l.b.y)})).sort((a,b)=>a.x0-b.x0);
  for(let i=0;i<boxes.length;i++){
    const a=boxes[i];
    for(let j=i+1;j<boxes.length&&boxes[j].x0<=a.x1+EPS;j++){
      const b=boxes[j];
      if(b.y0>a.y1+EPS||a.y0>b.y1+EPS)continue;
      const p=intersection(a.l,b.l);if(p)insert(p,'intersection');
    }
  }
  cacheSource=source;cacheVertices=points;return points;
}
export function nearestLine(raw,includeBoundary=false){
  let best=12/Math.max(state.zoom,1e-9),index=-1;
  const source=includeBoundary?[...state.lines,...borders]:state.lines;
  source.forEach((l,i)=>{const d=lineDist(raw,l);if(d<best){best=d;index=i;}});
  return index<0?null:{index,line:source[index]};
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
function gridPoint(raw){
  const step=SIZE/state.grid;
  return candidate(pt(Math.round(raw.x/step)*step,Math.round(raw.y/step)*step),'grid');
}
// Calculate only grid crossings near the projected cursor.
function gridCrossings(l,p,radius){
  const d=sub(l.b,l.a),step=SIZE/state.grid,cs=[];
  for(const k of ['x','y']){
    if(Math.abs(d[k])<EPS)continue;
    const min=Math.max(0,Math.ceil((p[k]-radius-EPS)/step));
    const max=Math.min(state.grid,Math.floor((p[k]+radius+EPS)/step));
    for(let i=min;i<=max;i++){
      const t=(i*step-l.a[k])/d[k];
      if(t>=-1e-9&&t<=1+1e-9)cs.push(candidate(lerp(l.a,l.b,Math.max(0,Math.min(1,t))),'grid-line'));
    }
  }
  return cs;
}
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
    for(const m of [...state.lines,...borders]){
      const q=intersection(l,m);
      if(q&&dist(q,p)<=radius+EPS)cs.push(candidate(project(q,l),'intersection'));
    }
  }
  if(state.snapGrid)cs.push(...gridCrossings(l,p,radius));
  return nearest(p,cs,radius)||{p,kind:'guide'};
}
// Grab an exact feature rather than a free midpoint between grid points.
// Snapping an arbitrary midpoint to the lattice shifts the real endpoints.
export function translationAnchor(raw,l){
  const p=project(raw,l);
  if(!state.snap)return p;
  const candidates=[candidate(l.a,'endpoint'),candidate(l.b,'endpoint')];
  if(state.snapGrid){
    for(const c of gridCrossings(l,p,SIZE*2)){
      if(dist(c.p,gridPoint(c.p).p)<=EPS)candidates.push(c);
    }
  }
  return nearest(p,candidates,Infinity).p;
}
export function snapPointInfo(raw,{source=state.lines,preferGrid=false}={}){
  if(!state.snap)return {p:bound(raw),kind:'free'};
  const radius=snapRadius(),cs=[],projections=[];
  if(state.snapVertices){
    const v=nearest(raw,vertexData(source),radius);
    // A very close real vertex takes precedence over the grid.
    if(v&&dist(raw,v.p)<=Math.min(radius,5/state.zoom))return v;
    if(v)cs.push(v);
  }
  if(state.snapGrid)cs.push(gridPoint(raw));
  if(state.snapLines){
    for(const l of [...source,...borders]){
      const p=project(raw,l);
      if(dist(raw,p)>radius)continue;
      projections.push(candidate(p,'line'));
      if(state.snapGrid)cs.push(...gridCrossings(l,p,radius));
    }
  }
  const exact=nearest(raw,cs,radius);
  if(exact)return exact;
  // Always-grid translation does not fall back to an arbitrary projection.
  if(preferGrid&&state.snapGrid&&state.gridAlways)return gridPoint(raw);
  const projection=nearest(raw,projections,radius);
  if(projection)return projection;
  // Preserve V2.0 grid workflow: when grid snapping is enabled,
  // even a tap far from a grid point goes to the nearest grid point.
  return state.snapGrid&&state.gridAlways?gridPoint(raw):{p:bound(raw),kind:'free'};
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
  const range=(lo,hi)=>[
    Math.max(0,Math.floor(lo/step)),Math.min(16,Math.floor(hi/step))
  ];
  for(const item of items){
    const b=bounds(item),[x0,x1]=range(b.x0,b.x1),[y0,y1]=range(b.y0,b.y1);
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){
      const key=x+':'+y;
      if(!buckets.has(key))buckets.set(key,[]);
      buckets.get(key).push(item);
    }
  }
  return (p,r)=>{
    const [x0,x1]=range(p.x-r,p.x+r),[y0,y1]=range(p.y-r,p.y+r),hits=new Set();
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
  if(!state.snap||!inside(desired))return {offset,snap};
  const radius=snapRadius();
  const grid=state.snapGrid?gridPoint(desired):null;
  const gridActive=!!grid&&(state.gridAlways||dist(grid.p,desired)<=radius);
  if(gridActive){offset=sub(grid.p,anchor);snap=grid;}
  if(!state.snapLines&&!state.snapVertices)return {offset,snap};
  if(state.snapLines&&!context.lineQuery){
    context.lineQuery=snapBins([...targets,...borders],l=>({
      x0:Math.min(l.a.x,l.b.x),x1:Math.max(l.a.x,l.b.x),
      y0:Math.min(l.a.y,l.b.y),y1:Math.max(l.a.y,l.b.y)
    }));
  }
  if(state.snapVertices&&!context.vertexQuery){
    context.vertexQuery=snapBins(vertexData(targets),v=>({x0:v.p.x,x1:v.p.x,y0:v.p.y,y1:v.p.y}));
  }
  let bestVertex=null,bestLine=null;
  const step=SIZE/state.grid;
  const onAxis=n=>Math.abs(n-Math.round(n/step)*step)<=EPS;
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
        if(d>radius)continue;
        const next={d,correction:d,offset:sub(v.p,feature),snap:v};
        if(better(bestVertex,next))bestVertex=next;
      }
    }
    if(state.snapLines){
      for(const l of context.lineQuery(rawPoint,radius)){
        const projected=project(rawPoint,l),d=dist(rawPoint,projected);
        if(d>radius)continue;
        if(!gridActive){
          const next={rank:0,d,correction:d,offset:sub(projected,feature),snap:{p:projected,kind:'line'}};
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
          const xGrid=onAxis(c.p.x),yGrid=onAxis(c.p.y);
          // A horizontal-only selection must not be pulled off its row
          // by the vertical-grid crossing of a slanted target, and vice
          // versa. Parallel off-grid lines intentionally allow alignment
          // to their fixed coordinate (the other axis remains on-grid).
          const diagonal=Math.abs(l.a.x-l.b.x)>=EPS&&Math.abs(l.a.y-l.b.y)>=EPS;
          if(state.gridAlways&&diagonal&&
            ((context.horizontalOnly&&!yGrid)||(context.verticalOnly&&!xGrid)))continue;
          // True lattice intersections win over single-axis crossings.
          // For horizontal/vertical sources, keep their row/column if
          // there is a suitable crossing. For mixed/diagonal selections
          // the closest of equally valid crossings wins.
          const rank=xGrid&&yGrid?0:1+
            Number(context.horizontal&&!yGrid)+Number(context.vertical&&!xGrid);
          const next={rank,d:rawDistance,correction:gridDistance,offset:sub(c.p,feature),snap:c};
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
  const chosen=vertexWins?bestVertex:bestLine;
  return chosen?{offset:chosen.offset,snap:chosen.snap}:{offset,snap};
}
