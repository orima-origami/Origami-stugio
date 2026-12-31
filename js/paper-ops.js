// Atomic convex-piece operations. Geometry remains in world coordinates;
// material grid frames travel with each piece. Touching pieces are independent
// until a successful full-edge join.
import {EPS,MAX_PAPERS,pt,add,sub,mul,dot,cross,dist,unit,normal,lerp,inside,normalizePaper,normalizePapers,clip,clipSegment,intersection,param,segments,sameLine,validWorkPoint,paperCenter,rotate} from './geometry.js?v=2.7.10';
import {overlapLength} from './topology.js?v=2.7.10';
import {planMirrorPlacement} from './edit-transform.js?v=2.7.10';
import {defaultPaperGrids,normalizePaperGrids,restrictGrids,rigidGrids,joinedGrids,MIN_GRID_SCALE,MAX_GRID_SCALE} from './paper-grid.js?v=2.7.10';
const fail=reason=>({ok:false,reason});
export const pieceEdge=(papers,ref)=>{
 const p=papers[ref?.piece],i=ref?.edge;
 return p&&Number.isInteger(i)&&i>=0&&i<p.length?{a:p[i],b:p[(i+1)%p.length]}:null;
};
const validFactor=k=>Number.isFinite(k)&&k>=MIN_GRID_SCALE&&k<=MAX_GRID_SCALE;
export function matchingFactor(papers,target,source){
 if(!target||!source||target.piece===source.piece)return null;
 const a=pieceEdge(papers,target),b=pieceEdge(papers,source);
 return a&&b&&dist(b.a,b.b)>EPS?dist(a.a,a.b)/dist(b.a,b.b):null;
}
function pushPoint(points,p){if(!points.length||dist(points.at(-1),p)>EPS)points.push(p);}
function half(paper,origin,dir,sign){
 const side=p=>sign*cross(dir,sub(p,origin)),out=[];
 for(let i=0;i<paper.length;i++){
  const a=paper[i],b=paper[(i+1)%paper.length],x=side(a),y=side(b);
  if(x>=-EPS)pushPoint(out,a);
  if(x>EPS&&y<-EPS||x<-EPS&&y>EPS)pushPoint(out,lerp(a,b,x/(x-y)));
 }
 if(out.length>1&&dist(out[0],out.at(-1))<=EPS)out.pop();
 return normalizePaper(out);
}
export function splitPiece(papers,lines,index,a,b,{grids=defaultPaperGrids(papers)}={}){
 if(papers.length>=MAX_PAPERS)return fail('limit');
 const sheet=papers[index];if(!validWorkPoint(a)||!validWorkPoint(b))return fail('cut');const dir=unit(sub(b,a));
 if(!sheet||!dir)return fail('cut');
 const one=half(sheet,a,dir,1),two=half(sheet,a,dir,-1),cut=clip(a,dir,false,'U',sheet);
 if(!one||!two||!cut)return fail('cut');
 const next=[...papers.slice(0,index),one,two,...papers.slice(index+1)];
 if(!normalizePapers(next))return fail('shape');
 const nextLines=lines.flatMap(l=>{const p=intersection(l,cut);return p?segments(l,[param(p,l)]):[l];});
 const nextGrids=normalizePaperGrids([...grids.slice(0,index),restrictGrids(grids[index],one),restrictGrids(grids[index],two),...grids.slice(index+1)],next);
 if(!nextGrids)return fail('gridLimit');
 return {ok:true,papers:next,lines:nextLines,index,cut,grids:nextGrids,paperSources:[...papers.slice(0,index).map((_,i)=>i),index,index,...papers.slice(index+1).map((_,i)=>i+index+1)]};
}
// Partition each crease at actual boundaries, transporting only the
// portion on the selected piece. A shared boundary crease is retained on
// both pieces when separated. Free construction lines remain stationary.
function transportLines(papers,lines,index,convert,autoSplit){
 const stationary=[],moving=[];
 for(const l of lines){
  if(!clipSegment(l,papers[index])){stationary.push(l);continue;}
  const cuts=[];
  for(const paper of papers){const c=clipSegment(l,paper);if(c)cuts.push(param(c.a,l),param(c.b,l));}
  for(const part of segments(l,cuts)){
   const m=lerp(part.a,part.b,.5);
   if(inside(m,papers[index])){
    moving.push({a:convert(part.a),b:convert(part.b),type:part.type});
    if(papers.some((p,i)=>i!==index&&inside(m,p)))stationary.push(part);
   }else stationary.push(part);
  }
 }
 if(moving.some(l=>!validWorkPoint(l.a)||!validWorkPoint(l.b)))return fail('limit');
 if(moving.some(l=>dist(l.a,l.b)<EPS))return fail('scale');
 if(!moving.length)return {ok:true,lines:stationary,placed:[]};
 // Do not silently overwrite a separately drawn incompatible crease.
 if(moving.some((a,i)=>stationary.some(b=>a.type!==b.type&&overlapLength(a,b)>EPS)||moving.slice(0,i).some(b=>a.type!==b.type&&overlapLength(a,b)>EPS)))return fail('conflict');
 const r=planMirrorPlacement(stationary,moving,{allowOutside:true,autoSplit});
 return r.ok?{ok:true,lines:r.lines,placed:moving}:fail('conflict');
}
export function movePiece(papers,lines,index,offset,{autoSplit=false,grids=defaultPaperGrids(papers)}={}){
 if(!papers[index]||!offset||(!Number.isFinite(offset.x)||!Number.isFinite(offset.y))||dist(offset,pt(0,0))<=EPS)return fail('noop');
 const convert=p=>add(p,offset),moved=papers[index].map(convert);
 const next=papers.map((p,i)=>i===index?moved:p);
 if(!normalizePapers(next))return fail('overlap');
 const r=transportLines(papers,lines,index,convert,autoSplit);
 if(!r.ok)return r;
 const nextGrids=normalizePaperGrids(grids.map((set,i)=>i===index?rigidGrids(set,papers[index],convert,0):set),next);
 return nextGrids?{...r,papers:next,index,grids:nextGrids}:fail('gridLimit');
}
// Copy material only: retain the complete original crease geometry, and
// duplicate the portion of each crease inside the chosen sheet. A shared
// boundary belongs to both sheets; unrelated free construction stays put.
export function copyPiece(papers,lines,index,offset,{autoSplit=false,grids=defaultPaperGrids(papers)}={}){
 if(papers.length>=MAX_PAPERS)return fail('limit');
 if(!papers[index]||!offset||!Number.isFinite(offset.x)||!Number.isFinite(offset.y)||dist(offset,pt(0,0))<=EPS)return fail('noop');
 const convert=p=>add(p,offset),copied=papers[index].map(convert);
 if(copied.some(p=>!validWorkPoint(p)))return fail('limit');
 const next=[...papers,copied];
 if(!normalizePapers(next))return fail('overlap');
 const placed=lines.map(l=>clipSegment(l,papers[index])).filter(Boolean).map(l=>({a:convert(l.a),b:convert(l.b),type:l.type}));
 if(placed.some(l=>!validWorkPoint(l.a)||!validWorkPoint(l.b)))return fail('limit');
 if(placed.some((a,i)=>lines.some(b=>a.type!==b.type&&overlapLength(a,b)>EPS)||placed.slice(0,i).some(b=>a.type!==b.type&&overlapLength(a,b)>EPS)))return fail('conflict');
 const nextGrids=normalizePaperGrids([...grids,rigidGrids(grids[index],papers[index],convert,0)],next);
 if(!nextGrids)return fail('gridLimit');
 const r=placed.length?planMirrorPlacement(lines,placed,{allowOutside:true,autoSplit}):{ok:true,lines};
 return r.ok?{ok:true,papers:next,lines:r.lines,index:next.length-1,grids:nextGrids,placed,paperSources:[...papers.map((_,i)=>i),index]}:fail('conflict');
}

// Uniform similarity about the material sheet's area centroid (or an
// explicitly supplied pivot). No independent X/Y deformation: fold angles
// are preserved. A plan always validates against the unmodified document.
export function transformPiece(papers,lines,index,{factor=1,degrees=0,pivot,autoSplit=false,grids=defaultPaperGrids(papers)}={}){
 const source=papers[index];
 if(!source)return fail('shape');
 if(!validFactor(factor)||!Number.isFinite(degrees))return fail('scale');
 const angle=((degrees%360)+360)%360;
 if(Math.abs(factor-1)<1e-12&&Math.min(angle,360-angle)<1e-10)return fail('noop');
 const center=pivot??paperCenter(source);
 if(!validWorkPoint(center))return fail('shape');
 const convert=p=>add(center,mul(sub(rotate(p,center,angle),center),factor)),moved=source.map(convert);
 if(moved.some(p=>!validWorkPoint(p)))return fail('limit');
 if(!normalizePaper(moved))return fail('shape');
 const next=papers.map((p,i)=>i===index?moved:p),reject=reason=>({ok:false,reason,moved});
 if(!normalizePapers(next))return reject('overlap');
 const r=transportLines(papers,lines,index,convert,autoSplit);
 if(!r.ok)return reject(r.reason);
 const nextGrids=normalizePaperGrids(grids.map((set,i)=>i===index?rigidGrids(set,source,convert,angle*Math.PI/180,factor):set),next);
 if(!nextGrids)return reject('gridLimit');
 return {...r,papers:next,index,grids:nextGrids,moved,factor,degrees:angle};
}
export function scalePieceToEdge(papers,lines,target,source,options={}){
 const factor=matchingFactor(papers,target,source);
 if(factor===null)return fail('join');
 return transformPiece(papers,lines,source.piece,{...options,factor,degrees:0});
}

// Full edges, opposing directions. Optional explicit similarity transform
// fits the moving edge to the fixed one in a single atomic join.
export function joinPieces(papers,lines,target,source,{autoSplit=false,grids=defaultPaperGrids(papers),scaleToFit=false}={}){
 if(!target||!source||target.piece===source.piece||!papers[target.piece]||!papers[source.piece])return fail('join');
 const fixed=papers[target.piece],move=papers[source.piece],a=pieceEdge(papers,target),b=pieceEdge(papers,source);
 if(!a||!b)return fail('join');
 const lengthA=dist(a.a,a.b),lengthB=dist(b.a,b.b);
 if(!scaleToFit&&Math.abs(lengthA-lengthB)>EPS)return fail('length');
 const factor=scaleToFit?lengthA/lengthB:1;
 if(!validFactor(factor))return fail('scale');
 const u=unit(sub(b.b,b.a)),v=unit(sub(a.a,a.b));if(!u||!v)return fail('length');
 const convert=p=>{const r=sub(p,b.a);return add(a.b,mul(add(mul(v,dot(u,r)),mul(normal(v),cross(u,r))),factor));};
 const moved=move.map(convert);
 // Snap paired vertices precisely to the stationary edge.
 moved[source.edge]=a.b;moved[(source.edge+1)%moved.length]=a.a;
 if(moved.some(p=>!validWorkPoint(p)))return fail('limit');
 const path=(paper,i)=>Array.from({length:paper.length},(_,k)=>paper[(i+1+k)%paper.length]);
 const merged=normalizePaper([...path(fixed,target.edge),...path(moved,source.edge).slice(1,-1)]);
 if(!merged)return fail('concave');
 const positioned=papers.map((p,i)=>i===source.piece?moved:p);
 if(!normalizePapers(positioned))return fail('overlap');
 const next=papers.flatMap((p,i)=>i===source.piece?[]:i===target.piece?[merged]:[p]);
 if(!normalizePapers(next))return fail('overlap');
 const r=transportLines(papers,lines,source.piece,convert,autoSplit);
 if(!r.ok)return r;
 const movingGrids=rigidGrids(grids[source.piece],move,convert,Math.atan2(cross(u,v),dot(u,v)),factor);
 const mergedGrids=joinedGrids(grids[target.piece],fixed,movingGrids,moved);
 const nextGrids=normalizePaperGrids(grids.flatMap((set,i)=>i===source.piece?[]:i===target.piece?[mergedGrids]:[set]),next);
 if(!nextGrids)return fail('gridLimit');
 return {...r,papers:next,grids:nextGrids,index:target.piece-(source.piece<target.piece?1:0),paperSources:papers.map((_,i)=>i).filter(i=>i!==source.piece),moved,movingGrids,factor};
}
