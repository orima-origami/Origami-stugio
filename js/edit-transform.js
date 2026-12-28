// Pure geometric transforms and atomic placement. Never clamp before validating.
import {SIZE,EPS,pt,add,sub,mul,dist,inside,line,rotate,reflect,sameLine} from './geometry.js?v=2.5.12';
import {prepareGeometryEdit,prepareOverwrite,samePattern} from './topology.js?v=2.5.12';
export const EDIT_TOOLS=['copy','move','mirror','rotate','rotateMove'];
export const MAX_COPIES=36;
export function gridOffset(x,y,grid){
 if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isInteger(grid)||grid<1)return null;
 return pt(x*SIZE/grid,-y*SIZE/grid);
}
export function transformLines(source,{kind,offset,axis,center,angle,count=1}){
 if(!source.length)return {ok:false,reason:'empty',lines:[]};
 if(!EDIT_TOOLS.includes(kind))return {ok:false,reason:'invalid',lines:[]};
 const n=kind==='copy'||kind==='rotate'?count:1;
 if(!Number.isInteger(n)||n<1||n>MAX_COPIES)return {ok:false,reason:'invalid',lines:[]};
 if(n>1&&source.length*n>4000)return {ok:false,reason:'limit',lines:[]};
 let convert;
 if(kind==='copy'||kind==='move'){
  if(!offset||!Number.isFinite(offset.x)||!Number.isFinite(offset.y)||dist(offset,pt(0,0))<EPS)return {ok:false,reason:'invalid',lines:[]};
  convert=(p,k)=>add(p,mul(offset,k));
 }else if(kind==='mirror'){
  if(!axis||!inside(axis.a)||!inside(axis.b)||dist(axis.a,axis.b)<EPS)return {ok:false,reason:'invalid',lines:[]};
  convert=p=>reflect(p,axis.a,axis.b);
 }else{
  if(!inside(center)||!Number.isFinite(angle)||Math.abs(angle)<EPS||Math.abs(angle)%360<EPS)return {ok:false,reason:'invalid',lines:[]};
  convert=(p,k)=>rotate(p,center,(angle%360)*k);
 }
 const lines=[];
 for(let k=1;k<=n;k++)for(const l of source)lines.push({a:convert(l.a,k),b:convert(l.b,k),type:l.type});
 return lines.some(l=>!inside(l.a)||!inside(l.b))?{ok:false,reason:'outside',lines}:{ok:true,lines};
}
export function planPlacement(original,indices,transformed,{move=false,overwrite=false,autoSplit=false}={}){
 if(!transformed.length)return {ok:false,reason:'empty'};
 if(transformed.some(l=>!inside(l.a)||!inside(l.b)||dist(l.a,l.b)<EPS))return {ok:false,reason:'outside'};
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
 const r=prepareGeometryEdit(input,changed,{autoSplit,selection:selected});
 if(!r.ok)return {ok:false,reason:'conflict'};
 if(samePattern(original,r.lines))return {ok:false,reason:'noop'};
 return {...r,overwrittenCount,placedCount:added.length};
}
