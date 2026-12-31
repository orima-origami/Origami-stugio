// Pure geometric transforms and atomic placement. Never clamp before validating.
import {SIZE,EPS,pt,add,sub,mul,dist,inside,line,rotate,reflect,sameLine,param,clamp,lerp,gridBounds,gridSegments,lineDist,workPaper} from './geometry.js?v=2.7.10';
import {prepareGeometryEdit,prepareOverwrite,samePattern,overlapLength} from './topology.js?v=2.7.10';
export const EDIT_TOOLS=['copy','move','mirror','rotate','rotateMove'];
export const MAX_COPIES=36;
export function gridOffset(x,y,grid){
 if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isInteger(grid)||grid<1)return null;
 return pt(x*SIZE/grid,-y*SIZE/grid);
}
export function transformLines(source,{kind,offset,axis,center,angle,count=1,allowOutside=false}){
 if(!source.length)return {ok:false,reason:'empty',lines:[]};
 if(!EDIT_TOOLS.includes(kind))return {ok:false,reason:'invalid',lines:[]};
 const n=kind==='copy'||kind==='rotate'?count:1;
 if(!Number.isInteger(n)||n<1||n>MAX_COPIES)return {ok:false,reason:'invalid',lines:[]};
 if(n>1&&source.length*n>4000)return {ok:false,reason:'limit',lines:[]};
 const area=workPaper(allowOutside);
 let convert;
 if(kind==='copy'||kind==='move'){
  if(!offset||!Number.isFinite(offset.x)||!Number.isFinite(offset.y)||dist(offset,pt(0,0))<EPS)return {ok:false,reason:'invalid',lines:[]};
  convert=(p,k)=>add(p,mul(offset,k));
 }else if(kind==='mirror'){
  if(!axis||!inside(axis.a,area)||!inside(axis.b,area)||dist(axis.a,axis.b)<EPS)return {ok:false,reason:'invalid',lines:[]};
  convert=p=>reflect(p,axis.a,axis.b);
 }else{
  if(!inside(center,area)||!Number.isFinite(angle)||Math.abs(angle)<EPS||Math.abs(angle)%360<EPS)return {ok:false,reason:'invalid',lines:[]};
  convert=(p,k)=>rotate(p,center,(angle%360)*k);
 }
 const lines=[];
 for(let k=1;k<=n;k++)for(const l of source)lines.push({a:convert(l.a,k),b:convert(l.b,k),type:l.type});
 return lines.some(l=>!inside(l.a,area)||!inside(l.b,area))?{ok:false,reason:'outside',lines}:{ok:true,lines};
}
export function planPlacement(original,indices,transformed,{move=false,overwrite=false,autoSplit=false,allowOutside=false,boundaryEdges=[]}={}){
 if(!transformed.length)return {ok:false,reason:'empty'};
 if(transformed.some(l=>!inside(l.a,workPaper(allowOutside))||!inside(l.b,workPaper(allowOutside))||dist(l.a,l.b)<EPS))return {ok:false,reason:'outside'};
 const moved=new Set(indices);
 const base=move?original.filter((_,i)=>!moved.has(i)):[...original];
 const result=[...base],added=[];
 for(const raw of transformed){
  const l=line(raw.a,raw.b,raw.type);
  const prior=added.find(i=>sameLine(result[i],l));
  if(prior!==undefined){
   if(result[prior].type!==l.type)return {ok:false,reason:'conflict'};
   continue; // rotation by a full turn or a symmetric duplicate
  }
  if(!overwrite){
   const hits=base.filter(x=>sameLine(x,l));
   if(hits.length){
    if(move||hits.some(x=>x.type!==l.type))return {ok:false,reason:'conflict'};
    continue; // exact same-attribute duplicates do not create new lines
   }
  }
  added.push(result.length);result.push(l);
 }
 if(!added.length)return {ok:false,reason:'noop'};
 let input=result,changed=added,selected=added,overwrittenCount=0;
 if(overwrite){
  const r=prepareOverwrite(input,changed,{selection:selected});
  if(!r.ok)return {ok:false,reason:'conflict'};
  input=r.lines;changed=r.changed;selected=r.selection;overwrittenCount=r.overwrittenCount;
 }
 const r=prepareGeometryEdit(input,changed,{autoSplit,selection:selected,boundaryEdges});
 if(!r.ok)return {ok:false,reason:'conflict'};
 if(samePattern(original,r.lines))return {ok:false,reason:'noop'};
 return {...r,overwrittenCount,placedCount:added.length};
}

// The grid's visible horizontal/vertical lines can be full reflection axes.
// Keep the hit radius in screen pixels, independent of zoom and snap mode.
export function nearestGridAxis(raw,grid,zoom,orientation='both',extended=false){
 if(!inside(raw)||!Number.isInteger(grid)||grid<1||!['both','vertical','horizontal'].includes(orientation))return null;
 const step=SIZE/grid,limit=12/Math.max(zoom,1e-9),bounds=gridBounds(undefined,extended),options=[];
 for(const k of ['x','y']){
  if(k==='x'&&orientation==='horizontal'||k==='y'&&orientation==='vertical')continue;
  const lo=Math.ceil((bounds[k+'0']-EPS)/step),hi=Math.floor((bounds[k+'1']+EPS)/step);
  if(lo>hi)continue;
  const i=clamp(Math.round(raw[k]/step),lo,hi);
  for(const axis of gridSegments(k,i*step,extended))options.push({axis,d:lineDist(raw,axis)});
 }
 const best=options.reduce((a,b)=>!a||b.d<a.d-EPS?b:a,null);
 return best&&best.d<limit?best.axis:null;
}
// Return only the portions not already covered by collinear segments.
// The endpoints and attributes of the covering lines are left intact.
function uncovered(l,covered){
 const length=dist(l.a,l.b),intervals=[];
 for(const other of covered){
  if(overlapLength(l,other)<=EPS)continue;
  const a=param(other.a,l),b=param(other.b,l);
  intervals.push([clamp(Math.min(a,b)),clamp(Math.max(a,b))]);
 }
 if(!intervals.length)return {pieces:[l],trimmed:false};
 intervals.sort((a,b)=>a[0]-b[0]);
 const pieces=[];
 let end=0;
 function keep(a,b){
  if((b-a)*length>EPS)pieces.push(line(lerp(l.a,l.b,a),lerp(l.a,l.b,b),l.type));
 }
 for(const [a,b] of intervals){keep(end,a);end=Math.max(end,b);}
 keep(end,1);
 return {pieces,trimmed:true};
}
// Mirror only: overlap is not a placement error. Existing lines win unless
// overwrite is enabled. Within the mirrored set, earlier source lines win.
// Never append coincident geometry, even for different attributes.
export function planMirrorPlacement(original,transformed,{overwrite=false,autoSplit=false,allowOutside=false,boundaryEdges=[]}={}){
 if(!transformed.length)return {ok:false,reason:'empty'};
 if(transformed.some(l=>!inside(l.a,workPaper(allowOutside))||!inside(l.b,workPaper(allowOutside))||dist(l.a,l.b)<EPS))return {ok:false,reason:'outside'};
 const covered=overwrite?[]:[...original],pieces=[];
 let trimmedCount=0;
 for(const raw of transformed){
  const l=line(raw.a,raw.b,raw.type),r=uncovered(l,covered);
  if(r.trimmed)trimmedCount++;
  for(const piece of r.pieces){pieces.push(piece);covered.push(piece);}
 }
 const result=[...original,...pieces],added=pieces.map((_,i)=>original.length+i);
 if(!added.length)return {ok:true,unchanged:true,lines:original,selection:[],placedCount:0,trimmedCount,overwrittenCount:0,splitCount:0,previewLines:[]};
 let input=result,changed=added,selected=added,overwrittenCount=0;
 if(overwrite){
  const r=prepareOverwrite(input,changed,{selection:selected});
  if(!r.ok)return {ok:false,reason:'conflict'};
  input=r.lines;changed=r.changed;selected=r.selection;overwrittenCount=r.overwrittenCount;
 }
 const r=prepareGeometryEdit(input,changed,{autoSplit,selection:selected,boundaryEdges});
 if(!r.ok)return {ok:false,reason:'conflict'};
 const unchanged=samePattern(original,r.lines);
 return {...r,unchanged,overwrittenCount,trimmedCount,placedCount:pieces.length,previewLines:pieces};
}
