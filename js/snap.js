// Snap candidates are expressed in paper coordinates. The tolerance is in
// screen CSS pixels, so zooming never changes the physical hit radius.
import {state} from './state.js?v=2.5.5';
import {SIZE,EPS,pt,dist,sub,lerp,project,lineDist,intersection,param,inside,bound,boundary} from './geometry.js?v=2.5.5';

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
