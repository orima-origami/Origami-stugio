// Remove only redundant degree-two vertices of the ORIGINAL fold geometry.
// The geometric epsilon is in paper coordinates, not the pointer hit radius.
// A crossing through a segment's interior counts as a junction even when
// automatic intersection splitting is disabled.
import {EPS,validWorkPoint,dist,sub,dot,lineDist,line} from './geometry.js?v=2.7.10';

const sides=['a','b'];
const opposite=s=>s==='a'?'b':'a';
const fail=reason=>({ok:false,reason});

export function inspectMergePoint(source,p,{protectedEdges=[]}={}){
 if(!validWorkPoint(p))return fail('missing');
 if(protectedEdges.some(l=>lineDist(p,l)<=EPS))return fail('junction');
 const ends=[];
 for(let i=0;i<source.length;i++){
  const l=source[i];
  if(p.x<Math.min(l.a.x,l.b.x)-EPS||p.x>Math.max(l.a.x,l.b.x)+EPS||
     p.y<Math.min(l.a.y,l.b.y)-EPS||p.y>Math.max(l.a.y,l.b.y)+EPS)continue;
  const atA=dist(p,l.a)<=EPS,atB=dist(p,l.b)<=EPS;
  if(atA&&atB)return fail('junction');
  if(atA||atB){
   const side=atA?'a':'b';
   ends.push({index:i,side,joined:l[side],outer:l[opposite(side)]});
   if(ends.length>2)return fail('junction');
  }else if(lineDist(p,l)<=EPS)return fail('junction');
 }
 if(ends.length!==2)return fail('endpoint');
 const [a,b]=ends,first=source[a.index],second=source[b.index];
 if(first.type!==second.type)return fail('attribute');
 if(dist(a.joined,b.joined)>EPS)return fail('junction');
 // Near-equal coordinates can arise from independent geometric operations.
 // Protect incidence at either original endpoint, not just the deduped pick.
 if(dist(a.joined,b.joined)>0){
  for(let i=0;i<source.length;i++){
   if(i===a.index||i===b.index)continue;
   if(lineDist(a.joined,source[i])<=EPS||lineDist(b.joined,source[i])<=EPS)return fail('junction');
  }
 }
 // Opposite directions along one straight segment, not a corner, a U-turn,
 // a duplicate or two segments overlapping in the same direction.
 const merged=line(a.outer,b.outer,first.type);
 if(dist(a.outer,b.outer)<=EPS||dot(sub(a.outer,p),sub(b.outer,p))>=0||
    lineDist(a.joined,merged)>EPS||lineDist(b.joined,merged)>EPS||
    lineDist(p,merged)>EPS)return fail('angle');
 return {ok:true,ends,indices:[a.index,b.index],merged};
}

// Apply each disjoint group at its first original index. Retain untouched
// geometry and correctly remap selected indices after removing segments.
function applyGroups(source,groups,selection){
 if(!groups.length)return fail('noMerge');
 const selected=new Set(selection),replacements=new Map(),removed=new Set();
 let removedPoints=0;
 for(const group of groups){
  const first=group.indices.reduce((min,i)=>Math.min(min,i),Infinity);
  replacements.set(first,group);
  for(const i of group.indices)removed.add(i);
  removedPoints+=group.indices.length-1;
 }
 const lines=[],nextSelection=[];
 for(let i=0;i<source.length;i++){
  const group=replacements.get(i);
  if(group){
   if(group.indices.some(j=>selected.has(j)))nextSelection.push(lines.length);
   lines.push(group.merged);
  }else if(!removed.has(i)){
   if(selected.has(i))nextSelection.push(lines.length);
   lines.push(source[i]);
  }
 }
 return {ok:true,lines,selection:nextSelection,removedPoints,mergedCount:groups.length};
}

export function mergeAtPoint(source,p,options={}){
 const result=inspectMergePoint(source,p,options);
 return result.ok?applyGroups(source,[result],result.indices):result;
}

// Group compatible adjacent SELECTED segments. Classify every possible
// connection against the entire original drawing, so unselected branches
// or crossing lines protect their vertices. Multiple disjoint chains are
// committed once and retain unmergeable selected segments.
export function mergeSelectedLines(source,selection,{protectedEdges=[]}={}){
 const selected=new Set([...selection].filter(i=>Number.isInteger(i)&&i>=0&&i<source.length));
 if(selected.size<2)return fail('noMerge');
 const adjacency=new Map(),seenLinks=new Set(),checkedEnds=new Set();
 const add=(end,other)=>{
  if(!adjacency.has(end.index))adjacency.set(end.index,[]);
  adjacency.get(end.index).push({side:end.side,index:other.index});
 };
 for(const i of selected){
  for(const side of sides){
   if(checkedEnds.has(i+':'+side))continue;
   if(protectedEdges.some(l=>lineDist(source[i][side],l)<=EPS))continue;
   const r=inspectMergePoint(source,source[i][side]);
   if(!r.ok||!r.indices.every(j=>selected.has(j)))continue;
   const [a,b]=r.ends;
   checkedEnds.add(a.index+':'+a.side);checkedEnds.add(b.index+':'+b.side);
   const key=Math.min(a.index,b.index)+':'+Math.max(a.index,b.index);
   if(seenLinks.has(key))continue;
   seenLinks.add(key);add(a,b);add(b,a);
  }
 }
 const visited=new Set(),groups=[];
 for(const start of adjacency.keys()){
  if(visited.has(start))continue;
  const indices=[],stack=[start];visited.add(start);
  const outer=[];let linkCount=0;
  while(stack.length){
   const i=stack.pop(),links=adjacency.get(i)||[];
   indices.push(i);linkCount+=links.length;
   const linked=new Set(links.map(l=>l.side));
   // Ambiguous duplicate connections are conservatively rejected.
   if(linked.size!==links.length)outer.push(null);
   for(const side of sides)if(!linked.has(side))outer.push(source[i][side]);
   for(const l of links)if(!visited.has(l.index)){visited.add(l.index);stack.push(l.index);}
  }
  if(indices.length<2||linkCount!==2*(indices.length-1)||outer.length!==2||outer.some(p=>!p))continue;
  const merged=line(outer[0],outer[1],source[start].type);
  if(dist(merged.a,merged.b)<=EPS)continue;
  // Pairwise epsilon alone could accumulate tiny deviations down a long
  // chain. Validate every original endpoint against the whole result.
  if(indices.some(i=>source[i].type!==merged.type||sides.some(side=>lineDist(source[i][side],merged)>EPS)))continue;
  groups.push({indices,merged});
 }
 return applyGroups(source,groups,selected);
}
