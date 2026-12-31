// Vertex edits deform incident creases, never the paper outline.
// Use geometric epsilon for incidence, not the screen-space hit radius.
import {EPS,dist,lineDist,validWorkPoint,inside,workPaper,pt} from './geometry.js?v=2.7.10';
import {prepareGeometryEdit} from './topology.js?v=2.7.10';

export function inspectVertex(source,origin){
 if(!validWorkPoint(origin))return {ok:false,reason:'missing'};
 const ends=[];
 for(let i=0;i<source.length;i++){
  const l=source[i],a=dist(l.a,origin)<=EPS,b=dist(l.b,origin)<=EPS;
  if(a&&b)return {ok:false,reason:'collapse'};
  if(a||b){
   if(l.type==='B')return {ok:false,reason:'boundary'};
   ends.push({index:i,side:a?'a':'b'});
  }else if(lineDist(origin,l)<=EPS)return {ok:false,reason:'unsplit'};
 }
 if(!ends.length)return {ok:false,reason:'missing'};
 // Near-identical endpoints must not conceal an additional crossing.
 const indices=new Set(ends.map(e=>e.index));
 for(const e of ends){
  const p=source[e.index][e.side];
  if(dist(p,origin)>0&&source.some((l,i)=>!indices.has(i)&&lineDist(p,l)<=EPS))return {ok:false,reason:'unsplit'};
 }
 return {ok:true,origin:pt(origin.x,origin.y),ends,source,targets:source.filter((_,i)=>!indices.has(i))};
}

export function planVertexMove(context,target,{allowOutside=false,autoSplit=false,paper=workPaper(allowOutside),boundaryEdges=[]}={}){
 if(!context?.ok)return {ok:false,reason:context?.reason||'missing'};
 if(!validWorkPoint(target)||!inside(target,paper))return {ok:false,reason:'outside'};
 if(dist(context.origin,target)<=EPS)return {ok:false,reason:'noop'};
 const lines=[...context.source],changed=[],previewLines=[];
 for(const {index,side} of context.ends){
  const l={...lines[index],[side]:pt(target.x,target.y)};
  if(dist(l.a,l.b)<=EPS)return {ok:false,reason:'collapse'};
  lines[index]=l;changed.push(index);previewLines.push(l);
 }
 const result=prepareGeometryEdit(lines,changed,{autoSplit,selection:[],boundaryEdges});
 if(!result.ok)return {...result,reason:'conflict',previewLines};
 return {...result,previewLines};
}
