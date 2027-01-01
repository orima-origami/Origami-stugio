import {DEFAULT_FAVORITES} from './workspace-ui.js?v=2.9.8';
import {EPS,getPaper,setPaper,samePaper,getPapers,setPapers,getPaperIndex,selectPaperIndex,samePapers,normalizePapers,checkTheorems,boundary,sameLine,dist} from './geometry.js?v=2.9.8';
import {defaultPaperGrids,normalizePaperGrids,sameGridSets,restrictGrids,gridDomainsFor} from './paper-grid.js?v=2.9.8';
import {defaultPaperSettings,normalizePaperSettings,samePaperSettings,hasProtected,protectedMaterialUnchanged,protectedLine,pointVisible,visibleEntries} from './paper-settings.js?v=2.9.8';
import {splitBoundaryIntersections} from './topology.js?v=2.9.8';
import {pointBuckets,buildSpatialIndex,pointBox,around} from './spatial-index.js?v=2.9.8';
import {repairCandidates,repairImpact,multiRepairCandidates,mixedRepairCandidates,prioritizeRepairGroups,geometryRepairCandidates,prioritizeGeometryAlternatives,prepareRepairEdit,repairSegments,REPAIR_OPTION_DEFAULTS} from './repair.js?v=2.9.8';
export const copy=x=>JSON.parse(JSON.stringify(x));
// Keep frame metadata tied to the exact immutable paper collection. Direct
// geometry reset (e.g. old tests/new projects) starts with the original grid.
let gridOwner=null,gridSets=null,domainCache={},settingsOwner=null,settingsSets=null,visibleCache={},selectCache={};
function deepFreeze(v){if(v&&typeof v==='object'){Object.values(v).forEach(deepFreeze);Object.freeze(v);}return v;}
function installGrids(grids){gridOwner=getPapers();gridSets=deepFreeze(grids);domainCache={};}
function getGrids(){if(gridOwner!==getPapers())installGrids(defaultPaperGrids(getPapers()));return gridSets;}
export function restorePaperGrids(raw){
 const grids=normalizePaperGrids(raw,getPapers());if(!grids)throw Error('用紙グリッドのデータが不正です');
 installGrids(grids);
}
function installSettings(settings){settingsOwner=getPapers();settingsSets=deepFreeze(settings);domainCache={};}
function getSettings(){if(settingsOwner!==getPapers())installSettings(defaultPaperSettings(getPapers()));return settingsSets;}
export function restorePaperSettings(raw){const settings=normalizePaperSettings(raw,getPapers());if(!settings)throw Error('用紙設定が不正です');installSettings(settings);}
export const paperEditable=i=>!!state.paperSettings[i]?.visible&&!state.paperSettings[i].locked;
export const visiblePapers=()=>state.papers.filter((_,i)=>state.paperSettings[i].visible);
export const visibleBoundary=()=>visiblePapers().flatMap(p=>boundary(p));
export const canChangeLines=lines=>protectedMaterialUnchanged(state.lines,lines,state.papers,state.paperSettings);
export const visiblePoint=p=>pointVisible(p,state.papers,state.paperSettings);
export function visibleLineEntries(source=state.lines){
 if(visibleCache.source===source&&visibleCache.papers===state.papers&&visibleCache.settings===state.paperSettings)return visibleCache.entries;
 const entries=visibleEntries(source,state.papers,state.paperSettings);
 visibleCache={source,papers:state.papers,settings:state.paperSettings,entries,lines:entries.map(x=>x.line)};
 return entries;
}
export function visibleLines(source=state.lines){
 if(state.paperSettings.every(s=>s.visible))return source;
 visibleLineEntries(source);return visibleCache.lines;
}
export function selectableLine(index){
 if(!hasProtected(state.paperSettings))return !!state.lines[index];
 if(selectCache.lines!==state.lines||selectCache.papers!==state.papers||selectCache.settings!==state.paperSettings)selectCache={lines:state.lines,papers:state.papers,settings:state.paperSettings,allowed:new Map()};
 if(!selectCache.allowed.has(index))selectCache.allowed.set(index,!!state.lines[index]&&!protectedLine(state.lines[index],state.papers,state.paperSettings));
 return selectCache.allowed.get(index);
}
export function changePaperSettings(index,patch){
 if(!state.paperSettings[index])return false;
 const next=state.paperSettings.map((s,i)=>i===index?{...s,...patch}:s),normalized=normalizePaperSettings(next,state.papers);
 if(!normalized||samePaperSettings(normalized,state.paperSettings))return false;
 record();installSettings(normalized);state.pending=null;state.selected.clear();state.rangeRevision++;return true;
}
// Leave the stored grid preferences intact while the visible grid is OFF.
export const gridSnapEnabled=()=>state.showGrid&&state.snapGrid;
export function currentGridDomains(all=false){
 const papers=state.papers,grids=state.paperGrids,mode=state.gridMode,extended=state.gridExtended;
 const index=all||state.allowOutside?-1:state.activePaperIndex,key=[index,mode,extended].join(':');
 const indices=papers.map((_,i)=>i).filter(i=>(index===-1||i===index)&&state.paperSettings[i].visible);
 if(domainCache.papers!==papers||domainCache.grids!==grids)domainCache={papers,grids,values:{}};
 return domainCache.values[key]??=(gridDomainsFor(papers,mode==='fixed'?defaultPaperGrids(papers):grids,extended,indices));
}
export const state={
 get paper(){return getPaper();},set paper(value){setPaper(value);},get papers(){return getPapers();},get paperGrids(){return getGrids();},get paperSettings(){return getSettings();},gridMode:'paper',preservePaperShape:true,get activePaperIndex(){return getPaperIndex();},gridExtended:false,allowOutside:true,
 lines:[], selected:new Set(), undo:[], redo:[], tool:'draw', attribute:'M', pending:null, marks:[], analysisModes:[], analysisReports:{}, repairSuggestions:false,...REPAIR_OPTION_DEFAULTS,
 projectId:null, projectName:'無題', grid:16, showGrid:true, snap:true,
 autoSplit:false, overwriteLines:true, alternateFolds:true, angleParts:3, perpParts:3, showConstructionPoints:true, showVertices:true, snapVertices:true, snapGrid:true, snapLines:true, gridAlways:true, snapTolerance:12, snapPriority:"balanced", showSnapTarget:true, angleSnap:true, angleStep:45, snapTarget:null, inputMode:'auto', lastPenAt:-Infinity, penDown:false,
 rangeTypes:['M','V','U'], rangeExpand:false, rangeHit:'cross', rangeMode:'replace', rangeRevision:0, chainSameType:false, chainMode:"straight", moveRangeOnly:false,
 favorites:[...DEFAULT_FAVORITES],showFavorites:true,panelLayout:'normal',showLoupe:true,loupeZoom:3,
 measure:true, dimensions:true, exact:true, zoom:1, baseZoom:1, offset:{x:0,y:0}
};
// Analysis is a session overlay, not part of the saved crease geometry or
// undo history. Watch selected theorems until explicitly cleared. The marks
// are recalculated once per committed geometry, never per pointer movement.
let analysisCache=null;
export function refreshAnalysis(force=false){
 const modes=state.analysisModes;
 if(!modes.length)return state.analysisReports;
 const indices=state.papers.map((_,i)=>i).filter(i=>state.paperSettings[i].visible);
 const key=modes.join(',')+'|'+indices.join(',');
 if(!force&&analysisCache?.lines===state.lines&&analysisCache.papers===state.papers&&analysisCache.key===key&&analysisCache.marks===state.marks&&analysisCache.reports===state.analysisReports)return state.analysisReports;
 state.analysisReports=checkTheorems(state.lines,modes,indices.map(i=>state.papers[i]),{sheetIndices:indices});
 state.marks=modes.flatMap(mode=>state.analysisReports[mode].bad.map(p=>({...p,mode,color:mode==='M'?'#ff6600':'#9c36e0'})));
 analysisCache={lines:state.lines,papers:state.papers,key,marks:state.marks,reports:state.analysisReports};
 return state.analysisReports;
}
export function enableAnalysis(mode){
 if(!['M','K','both'].includes(mode))return false;
 if(mode==='both')state.analysisModes=['M','K'];
 else if(!state.analysisModes.includes(mode))state.analysisModes=['M','K'].filter(m=>m===mode||state.analysisModes.includes(m));
 refreshAnalysis();return true;
}
// UI toggles are separate from enableAnalysis(), which is idempotent and
// used by repair mode. Turning a theorem off must not change crease history.
function stopRepairForAnalysis(){
 if(state.repairSuggestions&&['repair','draw'].includes(state.tool)){
  state.pending=null;state.snapTarget=null;state.rangeRevision++;
 }
 state.repairSuggestions=false;
}
export function toggleAnalysis(mode){
 if(!['M','K','both'].includes(mode))return null;
 const active=mode==='both'?state.analysisModes.length===2:state.analysisModes.includes(mode);
 if(!active){enableAnalysis(mode);return true;}
 if(mode==='both'){clearAnalysis();return false;}
 const next=state.analysisModes.filter(m=>m!==mode);
 if(!next.length){clearAnalysis();return false;}
 state.analysisModes=next;stopRepairForAnalysis();
 refreshAnalysis(true);return false;
}
export function clearAnalysis(){
 stopRepairForAnalysis();
 state.analysisModes=[];state.analysisReports={};state.marks=[];analysisCache=null;
}
// The suggestion mode is a session-only analysis overlay. It is not saved
// as an input preference or restored into a different project.
export function toggleRepairSuggestions(){
 state.repairSuggestions=!state.repairSuggestions;
 if(state.repairSuggestions)enableAnalysis('both');
 return state.repairSuggestions;
}
let repairIndexCache=null,repairPlanCache=null,repairChoice=0,displayRepairCache=null;
function repairIndex(){
 if(!state.repairSuggestions)return null;
 const report=refreshAnalysis().M;if(!report)return null;
 if(repairIndexCache?.report!==report)repairIndexCache={report,index:buildSpatialIndex(report.details,d=>pointBox(d.point))};
 return repairIndexCache;
}
function allowedRepairVertex(d){return paperEditable(d.sheetIndex)&&(state.allowOutside||d.sheetIndex===state.activePaperIndex);}
function nearestRepairDetail(p,radius){
 const cache=repairIndex();if(!p||!cache)return null;
 let hit=null,best=radius;
 for(const i of cache.index.query(around(p,radius),EPS)){
  const detail=cache.report.details[i];
  if(!state.allowOutside&&detail.sheetIndex!==state.activePaperIndex)continue;
  const d=dist(p,detail.point);
  if(d<=best&&(!hit||d<best)){hit=detail;best=d;}
 }
 return hit;
}
// Pick any analyzed real vertex, not just marked violations. The caller
// compares against all visible geometry vertices before confirming the point.
export function repairOrigin(raw){return nearestRepairDetail(raw,12/Math.max(state.zoom,1e-9))?.point??null;}
const emptyRepair=Object.freeze({reason:'inactive',candidates:Object.freeze([])});
export function currentRepairPlan(){
 const origin=['draw','repair'].includes(state.tool)&&state.pending?.points?.[0];
 if(!origin||!state.repairSuggestions){repairChoice=0;return emptyRepair;}
 const cache=repairIndex();if(!cache)return emptyRepair;
 const optionKey=Object.keys(REPAIR_OPTION_DEFAULTS).map(k=>Number(state[k])).join('');
 const options={allowAdd:state.repairAdd,allowFlip:state.repairFlip&&state.overwriteLines,allowOverwrite:state.overwriteLines,allowMixed:state.repairMixed,allowDelete:state.repairDelete,allowAngle:state.repairAngle};
 if(repairPlanCache?.report===cache.report&&repairPlanCache.origin===origin&&repairPlanCache.settings===state.paperSettings&&repairPlanCache.active===state.activePaperIndex&&repairPlanCache.outside===state.allowOutside&&repairPlanCache.overwrite===state.overwriteLines&&repairPlanCache.autoSplit===state.autoSplit&&repairPlanCache.optionKey===optionKey)return repairPlanCache.plan;
 const detail=nearestRepairDetail(origin,EPS);
 let plan;
 if(detail&&!allowedRepairVertex(detail))plan={reason:'protected',candidates:[]};
 else plan=repairCandidates(detail,detail?state.papers[detail.sheetIndex]:null,state.lines,options);
 if(detail&&allowedRepairVertex(detail)&&plan.reason!=='valid'){
  const before=state.analysisReports;
  const indices=state.papers.map((_,i)=>i).filter(i=>state.paperSettings[i].visible);
  const sheets=indices.map(i=>state.papers[i]),edges=visibleBoundary();
  const verify=proposals=>{
   const candidates=[];
   for(const candidate of proposals){
    const edit=prepareRepairEdit(state.lines,candidate,{
     overwrite:state.overwriteLines,autoSplit:state.autoSplit,boundaryEdges:edges});
    if(!edit.ok||!canChangeLines(edit.lines))continue;
    const after=checkTheorems(edit.lines,['M','K'],sheets,{sheetIndices:indices});
    const local=after.M.details.find(d=>d.sheetIndex===detail.sheetIndex&&dist(d.point,detail.point)<=EPS);
    // Deleting a T branch can leave a continuous, unsplit straight
    // crease. Its former intersection is then absent from the graph:
    // geometryRepairCandidates already verified the two remaining rays.
    const erasedVertex=!local&&repairSegments(candidate).some(l=>l.kind==='delete');
    if(!erasedVertex&&(!local||local.maekawa!=='pass'||(!candidate.partial&&local.kawasaki!=='pass')))continue;
    const partial=!erasedVertex&&local.kawasaki!=='pass';
    candidates.push({...candidate,partial,impact:repairImpact(before,after)});
   }
   return candidates;
  };
  let candidates=verify(plan.candidates);
  // Keep the old single-line UX whenever a complete one-step repair exists.
  // Otherwise offer complete multi-line groups first, preserving any useful
  // partial single-reversal alternatives in the navigator.
  if(!candidates.some(c=>!c.partial)){
   const paper=state.papers[detail.sheetIndex];
   const groups=prioritizeRepairGroups(verify([
    ...multiRepairCandidates(detail,paper,state.lines,options),
    ...(options.allowAdd&&options.allowFlip&&options.allowMixed?mixedRepairCandidates(detail,paper,state.lines,options):[])
   ]));
   if(groups.length)candidates=[...groups,...candidates];
  }
  // Geometry-changing options are opt-in and offered even when a simple
  // addition or reversal is available. Do not silently hide these choices.
  if(options.allowDelete||options.allowAngle){
   const geometric=verify(geometryRepairCandidates(detail,state.papers[detail.sheetIndex],state.lines,options));
   if(geometric.length)candidates=[...prioritizeGeometryAlternatives([...candidates.filter(c=>!c.partial),...geometric]),...candidates.filter(c=>c.partial)];
  }
  const reason=candidates.some(c=>c.segments)?'group':candidates.length?(candidates.every(c=>c.partial)?'partial':'ready'):plan.candidates.length?'noSingle':plan.reason;
  plan={reason,candidates};
 }
 if(plan.reason==='noSingle'&&!options.allowAdd&&!options.allowFlip&&!options.allowDelete&&!options.allowAngle)plan={...plan,reason:'disabled'};
 if(plan.reason==='noSingle'&&detail?.kawasaki==='fail'&&detail.degree%2===0&&!options.allowAngle&&!options.allowDelete)plan={...plan,reason:'needsGeometry'};
 repairChoice=0;
 repairPlanCache={report:cache.report,origin,settings:state.paperSettings,active:state.activePaperIndex,outside:state.allowOutside,overwrite:state.overwriteLines,autoSplit:state.autoSplit,optionKey,plan};
 return plan;
}
// Only one alternative group is exposed to drawing/hit testing at a time.
// A cached derived plan keeps pointer movement cheap and stable.
export function displayedRepairPlan(){
 const plan=currentRepairPlan();
 if(plan.reason!=='group')return plan;
 const index=Math.min(repairChoice,plan.candidates.length-1);
 if(displayRepairCache?.plan===plan&&displayRepairCache.index===index)return displayRepairCache.display;
 const candidate=plan.candidates[index];
 const display={reason:candidate.partial?'partial':candidate.segments?'group':'ready',candidates:[candidate],index,total:plan.candidates.length};
 displayRepairCache={plan,index,display};
 return display;
}
export function stepRepairChoice(delta){
 const plan=currentRepairPlan();
 if(plan.reason!=='group')return false;
 const next=Math.max(0,Math.min(plan.candidates.length-1,repairChoice+delta));
 if(next===repairChoice)return false;
 repairChoice=next;return true;
}
const snapshot=()=>({lines:copy(state.lines),paper:copy(state.paper),papers:copy(state.papers),paperGrids:copy(state.paperGrids),paperSettings:copy(state.paperSettings),activePaperIndex:state.activePaperIndex});
export function record(){state.undo.push(snapshot());if(state.undo.length>100)state.undo.shift();state.redo=[];}
export function replaceLines(next,selection=[]){if(!protectedMaterialUnchanged(state.lines,next,state.papers,state.paperSettings))return false;record();state.lines=next;state.selected=new Set(selection.filter(selectableLine));state.pending=null;refreshAnalysis(true);return true;}
export function choosePaper(index){
 if(index===state.activePaperIndex)return true;
 if(!selectPaperIndex(index))return false;
 state.pending=null;state.rangeRevision++;return true;
}
export function replaceDocument(papers,lines=state.lines,index=state.activePaperIndex,grids=undefined,settings=undefined){
 const normalized=normalizePapers(papers);
 if(!normalized||index<0||index>=normalized.length)return false;
 const nextGrids=normalizePaperGrids(grids??(normalized.length===state.papers.length?state.paperGrids:undefined),normalized);
 if(!nextGrids)return false;
 const prior=state.paperSettings,nextSettings=normalizePaperSettings(settings??(normalized.length===state.papers.length?prior:undefined),normalized);
 if(!nextSettings)return false;
 // Only edits involving changed geometry introduce new boundary splits.
 if(state.autoSplit&&!samePapers(normalized,state.papers)){
  const oldEdges=visibleBoundary(),edges=normalized.flatMap((p,i)=>nextSettings[i].visible?boundary(p):[]);
  const added=edges.filter(e=>!oldEdges.some(old=>sameLine(e,old)));
  const changed=[];
  if(lines!==state.lines){
   const previous=pointBuckets(EPS);
   state.lines.forEach((l,i)=>{previous.add(l.a,i);previous.add(l.b,i);});
   lines.forEach((l,i)=>{if(!previous.near(l.a).some(j=>l.type===state.lines[j].type&&sameLine(l,state.lines[j])))changed.push(i);});
  }
  lines=splitBoundaryIntersections(lines,changed,edges,added);
 }
 // Protected sheets must stay physically unchanged, as must their material.
 if(!protectedMaterialUnchanged(state.lines,lines,state.papers,prior))return false;
 for(let i=0;i<prior.length;i++)if(!paperEditable(i)){
  const j=normalized.findIndex(p=>samePaper(p,state.papers[i]));
  if(j<0||!sameGridSets([nextGrids[j]],[state.paperGrids[i]])||!samePaperSettings([nextSettings[j]],[prior[i]]))return false;
 }
 if(samePapers(normalized,state.papers)&&lines===state.lines&&sameGridSets(nextGrids,state.paperGrids)&&samePaperSettings(nextSettings,prior))return false;
 record();setPapers(normalized,index);installGrids(nextGrids);installSettings(nextSettings);state.lines=lines;state.selected.clear();state.pending=null;refreshAnalysis();state.rangeRevision++;return true;
}
export function replacePaper(paper){
 if(samePaper(paper,state.paper))return false;
 const index=state.activePaperIndex;
 const grids=state.paperGrids.map((set,i)=>i===index?restrictGrids(set,paper):set);
 return replaceDocument(state.papers.map((p,i)=>i===index?paper:p),state.lines,index,grids);
}
export function history(direction){
 const from=direction==='undo'?state.undo:state.redo,to=direction==='undo'?state.redo:state.undo;if(!from.length)return false;
 to.push(snapshot());const entry=from.pop();state.lines=Array.isArray(entry)?entry:entry.lines;
 if(!Array.isArray(entry)){
  const papers=entry.papers||[entry.paper],index=entry.activePaperIndex||0;
  const grids=normalizePaperGrids(entry.paperGrids,papers)||defaultPaperGrids(papers),settings=normalizePaperSettings(entry.paperSettings,papers)||defaultPaperSettings(papers);
  if(!samePapers(papers,state.papers)||index!==state.activePaperIndex||!sameGridSets(grids,state.paperGrids)||!samePaperSettings(settings,state.paperSettings)){setPapers(papers,index);installGrids(grids);installSettings(settings);}
 }
 state.selected.clear();state.pending=null;refreshAnalysis();state.rangeRevision++;return true;
}
export const selectedLines=()=>[...state.selected].map(i=>state.lines[i]).filter(Boolean);
