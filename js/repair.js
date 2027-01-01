// Single-crease local remedies, including explicitly labelled partial repairs. A solution at the chosen vertex
// is NOT a proof of global flat-foldability or of the remote endpoint.
import {EPS,KAWASAKI_TOLERANCE,pt,dist,sub,clip,line,lineDist,intersection,project,param} from './geometry.js?v=2.9.5';
import {pointBuckets} from './spatial-index.js?v=2.9.5';
import {overlapLength} from './topology.js?v=2.9.5';
const TAU=2*Math.PI;
export const DEFAULT_REPAIR_WIDTH=6;
export function normalizeRepairWidth(value,fallback=DEFAULT_REPAIR_WIDTH){
 return Number.isFinite(value)?Math.max(2,Math.min(12,Math.round(value))):fallback;
}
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
// Hit the exact displayed candidate, including the segment interior and
// its endpoint marker. Endpoints take priority. Do not select an arbitrary
// ray where candidates share the start; short rays remain selectable via
// their endpoints. The radius is in paper coordinates (fixed CSS hit area).
export function pickRepairCandidate(candidates,raw,radius){
 let hit=null,best=radius;
 for(const candidate of candidates){
  const d=dist(raw,candidate.b);
  if(d<=best&&d<dist(raw,candidate.a)&&(!hit||d<best)){hit=candidate;best=d;}
 }
 if(hit)return hit;
 for(const candidate of candidates){
  const length=dist(candidate.a,candidate.b),t=param(raw,candidate);
  if(t<=0||t>=1||t*length<=radius||dist(raw,candidate.a)<=radius)continue;
  const d=lineDist(raw,candidate);
  if(d<=best&&(!hit||d<best)){hit=candidate;best=d;}
 }
 return hit;
}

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
