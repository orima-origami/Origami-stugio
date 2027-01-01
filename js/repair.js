// Single- and multi-crease local remedies, including explicitly labelled partial repairs. A solution at the chosen vertex
// is NOT a proof of global flat-foldability or of the remote endpoint.
import {EPS,KAWASAKI_TOLERANCE,pt,dist,sub,clip,line,lineDist,intersection,project,param,lerp,clamp} from './geometry.js?v=2.9.8';
import {pointBuckets} from './spatial-index.js?v=2.9.8';
import {overlapLength,prepareCreaseEdit} from './topology.js?v=2.9.8';
const TAU=2*Math.PI;
export const REPAIR_WIDTH=4;
export const MAX_REPAIR_GROUPS=12;
export const MAX_REPAIR_LINES=4;
export const REPAIR_OPTION_DEFAULTS=Object.freeze({repairAdd:true,repairFlip:true,repairMixed:true,repairDelete:false,repairAngle:false});
// A new ray in gap i splits it into x and gap(i)-x. Start the alternating
// sum from the left bounding ray: sum = x + oppositeGapSum = pi.
// Rotating the start one place exchanges the two complementary gap sums.
export function insertionAngles(rays){
 const n=rays.length;if(!n||n%2===0)return [];
 const sorted=rays.map(r=>r.angle).sort((a,b)=>a-b);
 const gaps=sorted.map((a,i)=>(i===n-1?sorted[0]+TAU:sorted[i+1])-a);
 const result=[];let alternating=gaps.reduce((s,a,i)=>s+(i%2===1?a:0),0);
 for(let i=0;i<n;i++){
  const x=Math.PI-alternating;
  // A coincident ray is an overlap, not an additional folding direction.
  if(x>1e-8&&gaps[i]-x>1e-8)result.push((sorted[i]+x)%TAU);
  alternating=TAU-gaps[i]-alternating;
 }
 return result;
}
export function locallyValid(rays){
 if(!rays.length||rays.length%2||rays.some(r=>!['M','V'].includes(r.type)))return false;
 const sorted=[...rays].sort((a,b)=>a.angle-b.angle);
 const delta=sorted.reduce((sum,r)=>sum+(r.type==='M'?1:-1),0);
 if(Math.abs(delta)!==2)return false;
 if(sorted.some((r,i)=>((sorted[(i+1)%sorted.length].angle-r.angle+TAU)%TAU)<1e-8))return false;
 let sum=0;for(let i=0;i<sorted.length;i+=2)sum+=sorted[i+1].angle-sorted[i].angle;
 return Math.abs(sum-Math.PI)<KAWASAKI_TOLERANCE;
}
// End a new ray at the first actual folding feature or sheet outline.
// A collinear segment further along the ray is also a stop, not an
// invitation to overwrite its attribute. Auxiliary lines are not folds.
function firstEndpoint(origin,angle,paper,source,type){
 const ray=clip(origin,pt(Math.cos(angle),Math.sin(angle)),true,type,paper);
 if(!ray)return null;
 let end=ray.b,distance=dist(origin,end);
 for(const l of source){
  if(!['M','V'].includes(l.type))continue;
  const hit=intersection(ray,l);
  const points=hit?[hit]:[l.a,l.b].filter(p=>lineDist(p,ray)<EPS);
  for(const p of points){
   const q=project(p,ray),d=dist(origin,q);
   if(d>EPS&&d<distance-EPS&&param(q,ray)>0&&param(q,ray)<1){end=q;distance=d;}
  }
 }
 return distance>EPS?end:null;
}
const opposite=type=>type==='M'?'V':'M';
// Return distinct candidate segments. Additions satisfy both local tests;
// a flip may fix Maekawa alone if angles still violate Kawasaki. Do not
// label an intermediate improvement as a complete solution.
export function repairCandidates(detail,paper,source,{allowFlip=true,allowAdd=true,allowOverwrite=allowFlip}={}){
 if(!detail)return {reason:'notVertex',candidates:[]};
 if(detail.ambiguous&&(!allowFlip||detail.ambiguous!==1||detail.degree%2))return {reason:'conflict',candidates:[]};
 if(detail.maekawa==='pass'&&detail.kawasaki==='pass')return {reason:'valid',candidates:[]};
 const {point:origin,rays}=detail,delta=detail.mountain-detail.valley,candidates=[];
 if(rays.length%2===1&&allowAdd){
  const types=['M','V'].filter(type=>Math.abs(delta+(type==='M'?1:-1))===2);
  for(const angle of insertionAngles(rays))for(const type of types){
   const endpoint=firstEndpoint(origin,angle,paper,source,type);
   if(!endpoint)continue;
   const a=line(origin,endpoint,type),d=sub(a.b,a.a),actualAngle=(Math.atan2(d.y,d.x)+TAU)%TAU;
   if(!locallyValid([...rays,{angle:actualAngle,type}]))continue;
   if(source.some(l=>(!allowOverwrite||l.type==='M'||l.type==='V')&&overlapLength(a,l)>EPS))continue;
   candidates.push({...a,kind:'add'});
  }
 }else if(rays.length%2===0&&allowFlip&&detail.maekawa!=='pass'){
  for(const [i,r] of rays.entries()){
   // Resolve a single actual overlap by selecting its M/V assignment;
   // other rays cannot remove the ambiguous assignment.
   if(detail.ambiguous&&r.type!=='?')continue;
   if(!r.end||dist(origin,r.end)<EPS)continue;
   for(const type of r.type==='?'?['M','V']:[opposite(r.type)]){
    const updated=rays.map((ray,j)=>j===i?{...ray,type}:ray);
    if(updated.some(ray=>!['M','V'].includes(ray.type)))continue;
    if(Math.abs(updated.reduce((sum,ray)=>sum+(ray.type==='M'?1:-1),0))!==2)continue;
    const partial=detail.kawasaki!=='pass';
    if(!partial&&!locallyValid(updated))continue;
    const a=line(origin,r.end,type);
    candidates.push({...a,kind:'flip',...(partial?{partial:true}:{}),...(r.type==='?'?{resolvesOverlap:true}:{})});
   }
  }
 }
 return {reason:candidates.length?(candidates.every(c=>c.partial)?'partial':'ready'):detail.ambiguous?'conflict':'noSingle',candidates};
}
// A group is an atomic alternative. Retain a/b/type on single suggestions.
export const repairSegments=candidate=>candidate.segments||[candidate];
const group=segments=>({kind:'group',segments});
const angleOf=l=>{const d=sub(l.b,l.a);return (Math.atan2(d.y,d.x)+TAU)%TAU;};
const normAngle=a=>(a%TAU+TAU)%TAU;
const angleDistance=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
const distinct=(a,angles)=>angles.every(b=>angleDistance(a,b)>1e-7);
// Prefer meaningful geometric directions before bounded gap samples.
// The final added direction is solved exactly by insertionAngles.
function seedDirections(rays){
 const angles=rays.map(r=>r.angle).sort((a,b)=>a-b),seeds=[];
 const push=a=>{a=normAngle(a);if(distinct(a,angles)&&distinct(a,seeds))seeds.push(a);};
 for(const a of angles)push(a+Math.PI);
 for(let i=0;i<8;i++)push(i*Math.PI/4);
 const gaps=angles.map((a,i)=>({a,gap:(i===angles.length-1?angles[0]+TAU:angles[i+1])-a})).sort((a,b)=>b.gap-a.gap);
 for(const {a,gap} of gaps)push(a+gap/2);
 for(const {a,gap} of gaps){push(a+gap/3);push(a+gap*2/3);}
 return seeds.slice(0,24);
}
// Bounded combinations, never enumerate exponential full ray assignments.
function* combinations(items,n,start=0,prefix=[]){
 if(n===0){yield prefix;return;}
 for(let i=start;i<=items.length-n;i++)yield* combinations(items,n-1,i+1,[...prefix,items[i]]);
}
function* typeAssignments(n,mountains){
 if(n===0){if(mountains===0)yield [];return;}
 if(mountains>0)for(const tail of typeAssignments(n-1,mountains-1))yield ['M',...tail];
 if(n>mountains)for(const tail of typeAssignments(n-1,mountains))yield ['V',...tail];
}
function typeCounts(n,delta){
 return [...new Set([-2,2].map(target=>(target-delta+n)/2).filter(m=>Number.isInteger(m)&&m>=0&&m<=n))];
}
// Reuse clipping across mountain/valley assignments. Bound geometry work.
function additionSegments(origin,paper,source,allowFlip){
 // Cache clipping by direction, not assignment; rays of different types
 // hit the same geometric endpoint. Bound attempts even for high degree.
 const endpointCache=new Map();
 return (a,type)=>{
  const key=Math.round(a*1e8);
  if(!endpointCache.has(key)){
   if(endpointCache.size>=160)return null;
   const p=firstEndpoint(origin,a,paper,source,'M');
   if(!p){endpointCache.set(key,null);return null;}
   const l=line(origin,p,'M');
   endpointCache.set(key,source.some(x=>(!allowFlip||x.type==='M'||x.type==='V')&&overlapLength(l,x)>EPS)?null:l);
  }
  const l=endpointCache.get(key);
  return l?{...l,type,kind:'add'}:null;
 };
}
// A candidate with both a new crease and reversal needs two kinds of edits;
// otherwise this is a pure addition or pure reversal.
export function mixedRepair(candidate){
 const segments=repairSegments(candidate);
 return segments.some(l=>l.kind==='add')&&segments.some(l=>l.kind==='flip');
}
function candidateKey(segments){
 return segments.map(l=>[Math.round(angleOf(l)*1e6),l.type,l.kind].join(':')).sort().join('|');
}
// Fully valid groups of 2–4 folds, considered only when no complete single
// suggestion survives the actual-edit check. Additional rays stop at actual
// fold features. Mixed groups are searched separately to preserve variety.
export function multiRepairCandidates(detail,paper,source,{allowFlip=true,allowAdd=true,allowOverwrite=allowFlip}={}){
 if(!detail||detail.ambiguous||detail.maekawa==='pass'&&detail.kawasaki==='pass')return [];
 const {point:origin,rays}=detail,delta=detail.mountain-detail.valley;
 const result=[],seen=new Set();
 function accept(segments,updated){
  if(result.length>=MAX_REPAIR_GROUPS||!locallyValid(updated))return;
  const key=candidateKey(segments);
  if(seen.has(key))return;
  seen.add(key);result.push(group(segments));
 }
 // Correct assignment alone if angles already satisfy Kawasaki. Do not
 // offer unnecessary extra creases in lieu of disabling overwrite.
 if(detail.kawasaki==='pass'){
  if(!allowFlip||detail.maekawa==='pass')return [];
  const count=(Math.abs(delta)-2)/2;
  const n=delta===0?1:count;
  if(!Number.isInteger(n)||n<2||n>MAX_REPAIR_LINES)return [];
  const from=delta>0?'M':'V',type=opposite(from);
  const indices=rays.map((r,i)=>r.type===from&&r.end&&dist(origin,r.end)>EPS?i:-1).filter(i=>i>=0);
  for(const ids of combinations(indices,n)){
   const segments=ids.map(i=>({...line(origin,rays[i].end,type),kind:'flip'}));
   const updated=rays.map((r,i)=>ids.includes(i)?{...r,type}:r);
   accept(segments,updated);if(result.length>=MAX_REPAIR_GROUPS)break;
  }
  return result;
 }
 if(!allowAdd)return [];
 const seeds=seedDirections(rays);
 const sourceAngles=rays.map(r=>r.angle);
 const candidateSegment=additionSegments(origin,paper,source,allowOverwrite);
 // n+k must be even. Try fewer new folds first; 2, 3 or 4.
 for(let k=2;k<=MAX_REPAIR_LINES;k++){
  if((rays.length+k)%2)continue;
  const counts=typeCounts(k,delta);if(!counts.length)continue;
  let trials=0;
  for(const prefix of combinations(seeds,k-1)){
   if(++trials>120)break;
   const odd=[...rays,...prefix.map(angle=>({angle,type:'M'}))];
   for(const final of insertionAngles(odd)){
    if(!distinct(final,[...sourceAngles,...prefix]))continue;
    const angles=[...prefix,final].sort((a,b)=>a-b);
    // Avoid clipping each assignment if the set of rays is invalid.
    for(const m of counts)for(const types of typeAssignments(k,m)){
     const segments=angles.map((a,i)=>candidateSegment(a,types[i]));
     if(segments.some(l=>!l))continue;
     accept(segments,[...rays,...segments.map(l=>({angle:angleOf(l),type:l.type}))]);
     if(result.length>=MAX_REPAIR_GROUPS)return result;
    }
   }
  }
  if(result.length)break;
 }
 return result;
}
// Search mixed operations within the same total 2–4 edit budget. Reversals
// change M-V by ±2 each, but leave the angular condition unchanged. Solve the
// final new direction exactly, then find compatible mountain/valley types.
// Only reverse a majority/minority subset of one type: reversing equal
// numbers of opposite types is redundant for this local repair.
export function mixedRepairCandidates(detail,paper,source,{allowFlip=true}={}){
 if(!allowFlip||!detail||detail.ambiguous||detail.kawasaki==='pass')return [];
 const {point:origin,rays}=detail,delta=detail.mountain-detail.valley;
 const seeds=seedDirections(rays),sourceAngles=rays.map(r=>r.angle);
 const candidateSegment=additionSegments(origin,paper,source,allowFlip);
 const result=[],seen=new Set();
 // Search fewer total operations first, retaining different directions and
 // flip locations. Cap geometry and assignment trials even for dense stars.
 let trials=0;
 for(let total=2;total<=MAX_REPAIR_LINES;total++){
  for(let k=1;k<total;k++){
   if((rays.length+k)%2)continue;
   const f=total-k,options=[];
   for(const from of ['M','V']){
    const type=opposite(from),counts=typeCounts(k,delta+(type==='M'?2:-2)*f);
    if(!counts.length)continue;
    const eligible=rays.map((r,i)=>r.type===from&&r.end&&dist(origin,r.end)>EPS?i:-1).filter(i=>i>=0);
    if(eligible.length<f)continue;
    let n=0;
    for(const ids of combinations(eligible,f)){
     if(++n>24)break;
     const flips=ids.map(i=>({...line(origin,rays[i].end,type),kind:'flip'}));
     const updated=rays.map((r,i)=>ids.includes(i)?{...r,type}:r);
     for(const m of counts)for(const types of typeAssignments(k,m))options.push({flips,updated,types});
    }
   }
   if(!options.length)continue;
   let prefixTrials=0;
   for(const prefix of combinations(seeds,k-1)){
    if(++prefixTrials>120)break;
    const odd=[...rays,...prefix.map(angle=>({angle,type:'M'}))];
    for(const final of insertionAngles(odd)){
     if(!distinct(final,[...sourceAngles,...prefix]))continue;
     const angles=[...prefix,final].sort((a,b)=>a-b);
     // Try several flip locations for each geometry, rather than spend the
     // entire candidate budget on the same new ray.
     const offset=result.length%options.length;
     let found=0;
     for(let i=0;i<options.length;i++){
      if(++trials>2400)return result;
      const {flips,updated,types}=options[(i+offset)%options.length];
      const adds=angles.map((a,j)=>candidateSegment(a,types[j]));
      if(adds.some(l=>!l))break; // Clipping does not depend on fold type.
      if(!locallyValid([...updated,...adds.map(l=>({angle:angleOf(l),type:l.type}))]))continue;
      const segments=[...adds,...flips],key=candidateKey(segments);
      if(seen.has(key))continue;
      seen.add(key);result.push(group(segments));found++;
      if(result.length>=MAX_REPAIR_GROUPS)return result;
      if(found>=3)break;
     }
    }
   }
  }
  // For the shortest successful operation count also try other geometric
  // arrangements, but no larger mixed group is needed.
  if(result.length)break;
 }
 return result;
}
// Rank only verified complete groups. New violation marks matter first;
// then minimize edits, then prefer more resolved marks. Keep at least one
// pure and one mixed option when both are available within the budget.
export function prioritizeRepairGroups(groups){
 const score=(a,b)=>a.impact.newMarks.length-b.impact.newMarks.length
  ||repairSegments(a).length-repairSegments(b).length
  ||b.impact.resolvedMarks.length-a.impact.resolvedMarks.length
  ||repairSegments(a).filter(l=>l.kind==='add').length-repairSegments(b).filter(l=>l.kind==='add').length;
 const ranked=[...groups].sort(score),chosen=ranked.slice(0,MAX_REPAIR_GROUPS);
 for(const mixed of [false,true]){
  if(chosen.some(g=>mixedRepair(g)===mixed))continue;
  const missing=ranked.find(g=>mixedRepair(g)===mixed);
  if(missing)chosen[chosen.length-1]=missing;
 }
 return chosen.sort(score);
}
// Subtract exactly the analyzed incident interval, not the entire source
// stroke. The source may be unsplit, reversed or made of several pieces.
// Only real folding material of the specified attribute is removed.
export function subtractRepairRay(source,target){
 const length=dist(target.a,target.b);
 if(length<EPS||!['M','V'].includes(target.type))return null;
 const result=[],coverage=[];
 for(const l of source){
  if(l.type!==target.type||overlapLength(l,target)<=EPS){result.push(l);continue;}
  const size=dist(l.a,l.b);
  const lo=clamp(Math.min(param(target.a,l),param(target.b,l))),hi=clamp(Math.max(param(target.a,l),param(target.b,l)));
  const p=lerp(l.a,l.b,lo),q=lerp(l.a,l.b,hi);
  coverage.push([Math.min(param(p,target),param(q,target)),Math.max(param(p,target),param(q,target))]);
  if(lo*size>EPS)result.push(line(l.a,p,l.type));
  if((1-hi)*size>EPS)result.push(line(q,l.b,l.type));
 }
 coverage.sort((a,b)=>a[0]-b[0]);let end=0;
 for(const [lo,hi] of coverage){
  if((lo-end)*length>EPS)return null;
  end=Math.max(end,hi);
 }
 return (1-end)*length<=EPS?result:null;
}
// The exact same transformation is used for forecasting and committing.
// Remainders are part of the base, so removing a ray cannot provoke
// incidental overwrites or auto-splits of unrelated historical edges.
export function prepareRepairEdit(source,candidate,options={}){
 const edits=repairSegments(candidate);let base=source;
 for(const l of edits){
  const target=l.kind==='delete'?l:l.kind==='angle'?l.previous:null;
  if(!target)continue;
  base=subtractRepairRay(base,target);
  if(!base)return {ok:false};
 }
 const angles=edits.filter(l=>l.kind==='angle');
 // Relocated creases may not overwrite unrelated material, including guides.
 if(angles.some(l=>base.some(b=>overlapLength(l,b)>EPS)))return {ok:false};
 const additions=edits.filter(l=>l.kind!=='delete').map(l=>line(l.a,l.b,l.type));
 return prepareCreaseEdit(base,[...base,...additions],[],options);
}
export function geometryRepair(candidate){
 return repairSegments(candidate).some(l=>l.kind==='delete'||l.kind==='angle');
}
// Expose the former angle location separately for drawing and hit testing;
// it is not a second edit and must not count towards the operation total.
export function repairDisplaySegments(candidate){
 return repairSegments(candidate).flatMap(l=>l.kind==='angle'?[{...l.previous,kind:'angle-old'},l]:[l]);
}
// Search modest geometric changes only: one/two adjacent deletions or
// one rotated incident ray. An optional one-ray reversal may accompany
// either, if the resulting angular arrangement and assignment both pass.
// Never erase the whole vertex; at least two real rays must remain.
export function geometryRepairCandidates(detail,paper,source,{allowDelete=false,allowAngle=false,allowFlip=false,allowMixed=true}={}){
 if(!detail||detail.ambiguous||detail.maekawa==='pass'&&detail.kawasaki==='pass')return [];
 const {point:origin,rays}=detail;
 const deletions=[],rotations=[],seen=new Set();
 const asRay=r=>line(origin,r.end,r.type);
 const usable=r=>r.end&&dist(origin,r.end)>EPS&&['M','V'].includes(r.type);
 function accept(dest,edits,updated){
  if(dest.length>=MAX_REPAIR_GROUPS||!locallyValid(updated))return;
  const key=edits.map(l=>[l.kind,l.type,Math.round(angleOf(l)*1e7),l.previous?Math.round(angleOf(l.previous)*1e7):''].join(':')).sort().join('|');
  if(seen.has(key))return;
  seen.add(key);dest.push(group(edits));
 }
 function addWithOptionalFlip(dest,edits,updated,eligible){
  if(locallyValid(updated)){accept(dest,edits,updated);return;}
  if(!allowFlip||!allowMixed)return;
  let attempted=0;
  for(let i=0;i<updated.length&&dest.length<MAX_REPAIR_GROUPS;i++){
   const r=updated[i];if(!eligible.includes(r)||!usable(r))continue;
   if(++attempted>48)break;
   const type=opposite(r.type),next=updated.map((x,j)=>i===j?{...x,type}:x);
   if(locallyValid(next))accept(dest,[...edits,{...asRay(r),type,kind:'flip'}],next);
  }
 }
 if(allowDelete){
  const count=rays.length%2?1:2;
  if(rays.length-count>=2){
   const eligible=rays.map((r,i)=>usable(r)?i:-1).filter(i=>i>=0);
   let attempts=0;
   for(const ids of combinations(eligible,count)){
    if(++attempts>120||deletions.length>=MAX_REPAIR_GROUPS)break;
    const remaining=rays.filter((r,i)=>!ids.includes(i));
    const edits=ids.map(i=>({...asRay(rays[i]),kind:'delete'}));
    addWithOptionalFlip(deletions,edits,remaining,remaining);
   }
  }
 }
 if(allowAngle&&detail.kawasaki==='fail'&&rays.length>=2&&rays.length%2===0){
  // Select candidate directions mathematically, try the smallest rotations
  // first, and look for the nearest fold or sheet boundary as the new end.
  const proposals=[];
  for(const [i,r] of rays.slice(0,48).entries()){
   if(!usable(r))continue;
   const remaining=rays.filter((_,j)=>j!==i);
   for(const angle of insertionAngles(remaining)){
    const change=angleDistance(angle,r.angle);
    if(change<1e-7||!distinct(angle,remaining.map(x=>x.angle)))continue;
    proposals.push({r,remaining,angle,change});
   }
  }
  proposals.sort((a,b)=>a.change-b.change);
  const bases=new Map();
  for(const {r,remaining,angle} of proposals.slice(0,120)){
   if(rotations.length>=MAX_REPAIR_GROUPS)break;
   const previous=asRay(r);
   if(!bases.has(r))bases.set(r,subtractRepairRay(source,previous));
   const base=bases.get(r);if(!base)continue;
   const endpoint=firstEndpoint(origin,angle,paper,base,r.type);
   if(!endpoint)continue;
   const moved={...line(origin,endpoint,r.type),kind:'angle',previous};
   if(base.some(l=>overlapLength(moved,l)>EPS))continue;
   const updated=[...remaining,{angle:angleOf(moved),type:r.type,end:endpoint}];
   addWithOptionalFlip(rotations,[moved],updated,remaining);
  }
 }
 return [...deletions,...rotations];
}
// Explicitly opted-in destructive alternatives must be reachable even
// when a valid non-destructive single line or many pure groups exist.
// On equal impact and size, keep non-destructive edits ahead of them.
export function prioritizeGeometryAlternatives(candidates){
 const edits=c=>repairSegments(c);
 const score=(a,b)=>a.impact.newMarks.length-b.impact.newMarks.length
  ||edits(a).length-edits(b).length
  ||b.impact.resolvedMarks.length-a.impact.resolvedMarks.length
  ||Number(geometryRepair(a))-Number(geometryRepair(b));
 const ranked=[...candidates].sort(score),chosen=ranked.slice(0,MAX_REPAIR_GROUPS);
 const predicates=[c=>!geometryRepair(c),c=>edits(c).some(l=>l.kind==='delete'),c=>edits(c).some(l=>l.kind==='angle')];
 // Reserve one best representative of each available category.
 const reserved=predicates.map(fn=>ranked.find(fn)).filter(Boolean);
 for(const r of reserved){
  if(chosen.includes(r))continue;
  let i=chosen.length-1;while(i>=0&&reserved.includes(chosen[i]))i--;
  if(i>=0)chosen[i]=r;
 }
 return chosen.sort(score);
}
// Hit only the displayed group. Endpoints take priority and the shared
// origin never applies a candidate. Return the actual hit member for hover.
export function pickRepairHit(candidates,raw,radius){
 const entries=candidates.flatMap(candidate=>repairDisplaySegments(candidate).map(segment=>({candidate,segment})));
 let hit=null,best=radius;
 for(const entry of entries){
  const l=entry.segment,d=dist(raw,l.b);
  if(d<=best&&d<dist(raw,l.a)&&(!hit||d<best)){hit=entry;best=d;}
 }
 if(hit)return hit;
 for(const entry of entries){
  const l=entry.segment,length=dist(l.a,l.b),t=param(raw,l);
  if(t<=0||t>=1||t*length<=radius||dist(raw,l.a)<=radius)continue;
  const d=lineDist(raw,l);
  if(d<=best&&(!hit||d<best)){hit=entry;best=d;}
 }
 return hit;
}
export const pickRepairCandidate=(candidates,raw,radius)=>pickRepairHit(candidates,raw,radius)?.candidate??null;

// Analyse violations by theorem AND sheet, with the geometry tolerance.
// A vertex that already fails M but starts failing K gains a K mark only.
function violationMarks(reports){
 return (reports.M||reports.K)?.details.flatMap(d=>
  ['M','K'].filter(mode=>reports[mode]&&d[mode==='M'?'maekawa':'kawasaki']==='fail')
   .map(mode=>({...d.point,sheetIndex:d.sheetIndex,mode})))||[];
}
function markLookup(marks){
 const buckets=new Map();
 for(const [i,m] of marks.entries()){
  const key=m.sheetIndex+':'+m.mode;
  if(!buckets.has(key))buckets.set(key,pointBuckets(EPS));
  buckets.get(key).add(m,i);
 }
 return m=>(buckets.get(m.sheetIndex+':'+m.mode)?.near(m)||[]).some(i=>dist(m,marks[i])<=EPS);
}
export function repairImpact(before,after){
 const old=violationMarks(before),next=violationMarks(after);
 const wasBad=markLookup(old),isBad=markLookup(next);
 return {newMarks:next.filter(m=>!wasBad(m)),resolvedMarks:old.filter(m=>!isBad(m))};
}
// Multiple candidates are alternatives, not simultaneous edits. Avoid
// stacking semitransparent rings when several predict the same violation.
export function combinedRepairMarks(candidates){
 const marks=[];
 for(const candidate of candidates)for(const m of candidate.impact?.newMarks||[]){
  if(!markLookup(marks)(m))marks.push(m);
 }
 return marks;
}
