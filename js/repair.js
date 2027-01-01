// Single- and multi-crease local remedies, including explicitly labelled partial repairs. A solution at the chosen vertex
// is NOT a proof of global flat-foldability or of the remote endpoint.
import {EPS,KAWASAKI_TOLERANCE,pt,dist,sub,clip,line,lineDist,intersection,project,param} from './geometry.js?v=2.9.6';
import {pointBuckets} from './spatial-index.js?v=2.9.6';
import {overlapLength} from './topology.js?v=2.9.6';
const TAU=2*Math.PI;
export const REPAIR_WIDTH=4;
export const MAX_REPAIR_GROUPS=12;
export const MAX_REPAIR_LINES=4;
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
export function repairCandidates(detail,paper,source,{allowFlip=true}={}){
 if(!detail)return {reason:'notVertex',candidates:[]};
 if(detail.ambiguous&&(!allowFlip||detail.ambiguous!==1||detail.degree%2))return {reason:'conflict',candidates:[]};
 if(detail.maekawa==='pass'&&detail.kawasaki==='pass')return {reason:'valid',candidates:[]};
 const {point:origin,rays}=detail,delta=detail.mountain-detail.valley,candidates=[];
 if(rays.length%2===1){
  const types=['M','V'].filter(type=>Math.abs(delta+(type==='M'?1:-1))===2);
  for(const angle of insertionAngles(rays))for(const type of types){
   const endpoint=firstEndpoint(origin,angle,paper,source,type);
   if(!endpoint)continue;
   const a=line(origin,endpoint,type),d=sub(a.b,a.a),actualAngle=(Math.atan2(d.y,d.x)+TAU)%TAU;
   if(!locallyValid([...rays,{angle:actualAngle,type}]))continue;
   if(source.some(l=>(!allowFlip||l.type==='M'||l.type==='V')&&overlapLength(a,l)>EPS))continue;
   candidates.push({...a,kind:'add'});
  }
 }else if(allowFlip&&detail.maekawa!=='pass'){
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
// Fully valid groups of 2–4 folds, considered only when no complete single
// suggestion survives the actual-edit check. Mixed addition/reversal search
// is deliberately deferred. Additional rays stop at actual fold features.
export function multiRepairCandidates(detail,paper,source,{allowFlip=true}={}){
 if(!detail||detail.ambiguous||detail.maekawa==='pass'&&detail.kawasaki==='pass')return [];
 const {point:origin,rays}=detail,delta=detail.mountain-detail.valley;
 const result=[],seen=new Set();
 function accept(segments,updated){
  if(result.length>=MAX_REPAIR_GROUPS||!locallyValid(updated))return;
  const key=segments.map(l=>[Math.round(angleOf(l)*1e6),l.type].join(':')).sort().join('|');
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
 const seeds=seedDirections(rays);
 const sourceAngles=rays.map(r=>r.angle);
 // Cache clipping by direction, not assignment; rays of different types
 // hit the same geometric endpoint. Bound attempts even for high degree.
 const endpointCache=new Map();
 const candidateSegment=(a,type)=>{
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
// Hit only the displayed group. Endpoints take priority and the shared
// origin never applies a candidate. Return the actual hit member for hover.
export function pickRepairHit(candidates,raw,radius){
 const entries=candidates.flatMap(candidate=>repairSegments(candidate).map(segment=>({candidate,segment})));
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
