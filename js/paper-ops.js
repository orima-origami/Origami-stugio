// Atomic convex-piece operations. Coordinates remain in the global reference
// grid and each piece has its own exterior. Touching pieces are independent
// until a successful full-edge join.
import {EPS,MAX_PAPERS,pt,add,sub,mul,dot,cross,dist,unit,normal,lerp,inside,normalizePaper,normalizePapers,clip,clipSegment,intersection,param,segments,sameLine,validWorkPoint} from './geometry.js?v=2.6.4';
import {overlapLength} from './topology.js?v=2.6.4';
import {planMirrorPlacement} from './edit-transform.js?v=2.6.4';
const fail=reason=>({ok:false,reason});
const edge=(paper,index)=>({a:paper[index],b:paper[(index+1)%paper.length]});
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
export function splitPiece(papers,lines,index,a,b){
 if(papers.length>=MAX_PAPERS)return fail('limit');
 const sheet=papers[index];if(!validWorkPoint(a)||!validWorkPoint(b))return fail('cut');const dir=unit(sub(b,a));
 if(!sheet||!dir)return fail('cut');
 const one=half(sheet,a,dir,1),two=half(sheet,a,dir,-1),cut=clip(a,dir,false,'U',sheet);
 if(!one||!two||!cut)return fail('cut');
 const next=[...papers.slice(0,index),one,two,...papers.slice(index+1)];
 if(!normalizePapers(next))return fail('shape');
 const nextLines=lines.flatMap(l=>{const p=intersection(l,cut);return p?segments(l,[param(p,l)]):[l];});
 return {ok:true,papers:next,lines:nextLines,index,cut};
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
 if(!moving.length)return {ok:true,lines:stationary,placed:[]};
 // Do not silently overwrite a separately drawn incompatible crease.
 if(moving.some((a,i)=>stationary.some(b=>a.type!==b.type&&overlapLength(a,b)>EPS)||moving.slice(0,i).some(b=>a.type!==b.type&&overlapLength(a,b)>EPS)))return fail('conflict');
 const r=planMirrorPlacement(stationary,moving,{allowOutside:true,autoSplit});
 return r.ok?{ok:true,lines:r.lines,placed:moving}:fail('conflict');
}
export function movePiece(papers,lines,index,offset,{autoSplit=false}={}){
 if(!papers[index]||!offset||(!Number.isFinite(offset.x)||!Number.isFinite(offset.y))||dist(offset,pt(0,0))<=EPS)return fail('noop');
 const convert=p=>add(p,offset),moved=papers[index].map(convert);
 const next=papers.map((p,i)=>i===index?moved:p);
 if(!normalizePapers(next))return fail('overlap');
 const r=transportLines(papers,lines,index,convert,autoSplit);
 return r.ok?{...r,papers:next,index}:r;
}
// Full equal-length edges, opposing directions: rigid transform, no scaling.
export function joinPieces(papers,lines,target,source,{autoSplit=false}={}){
 if(!target||!source||target.piece===source.piece||!papers[target.piece]||!papers[source.piece])return fail('join');
 const fixed=papers[target.piece],move=papers[source.piece],a=edge(fixed,target.edge),b=edge(move,source.edge);
 if(!a.a||!b.a||Math.abs(dist(a.a,a.b)-dist(b.a,b.b))>EPS)return fail('length');
 const u=unit(sub(b.b,b.a)),v=unit(sub(a.a,a.b));if(!u||!v)return fail('length');
 const convert=p=>{const r=sub(p,b.a);return add(a.b,add(mul(v,dot(u,r)),mul(normal(v),cross(u,r))));};
 const moved=move.map(convert);
 // Snap the paired vertices exactly to the stationary edge.
 moved[source.edge]=a.b;moved[(source.edge+1)%moved.length]=a.a;
 const path=(paper,i)=>Array.from({length:paper.length},(_,k)=>paper[(i+1+k)%paper.length]);
 const merged=normalizePaper([...path(fixed,target.edge),...path(moved,source.edge).slice(1,-1)]);
 if(!merged)return fail('concave');
 const positioned=papers.map((p,i)=>i===source.piece?moved:p);
 if(!normalizePapers(positioned))return fail('overlap');
 const next=papers.flatMap((p,i)=>i===source.piece?[]:i===target.piece?[merged]:[p]);
 if(!normalizePapers(next))return fail('overlap');
 const r=transportLines(papers,lines,source.piece,convert,autoSplit);
 if(!r.ok)return r;
 return {...r,papers:next,index:target.piece-(source.piece<target.piece?1:0)};
}
