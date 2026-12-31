import {getPaper,setPaper,samePaper,getPapers,setPapers,getPaperIndex,selectPaperIndex,samePapers,normalizePapers,checkTheorems} from './geometry.js?v=2.7.2';
import {defaultPaperGrids,normalizePaperGrids,sameGridSets,restrictGrids,gridDomainsFor} from './paper-grid.js?v=2.7.2';
export const copy=x=>JSON.parse(JSON.stringify(x));
// Keep frame metadata tied to the exact immutable paper collection. Direct
// geometry reset (e.g. old tests/new projects) starts with the original grid.
let gridOwner=null,gridSets=null,domainCache={};
function deepFreeze(v){if(v&&typeof v==='object'){Object.values(v).forEach(deepFreeze);Object.freeze(v);}return v;}
function installGrids(grids){gridOwner=getPapers();gridSets=deepFreeze(grids);domainCache={};}
function getGrids(){if(gridOwner!==getPapers())installGrids(defaultPaperGrids(getPapers()));return gridSets;}
export function restorePaperGrids(raw){
 const grids=normalizePaperGrids(raw,getPapers());if(!grids)throw Error('用紙グリッドのデータが不正です');
 installGrids(grids);
}
export function currentGridDomains(all=false){
 const papers=state.papers,grids=state.paperGrids,mode=state.gridMode,extended=state.gridExtended;
 const index=all||state.allowOutside?-1:state.activePaperIndex,key=[index,mode,extended].join(':');
 if(domainCache.papers!==papers||domainCache.grids!==grids)domainCache={papers,grids,values:{}};
 return domainCache.values[key]??=(gridDomainsFor(papers,mode==='fixed'?defaultPaperGrids(papers):grids,extended,index===-1?undefined:[index]));
}
export const state={
 get paper(){return getPaper();},set paper(value){setPaper(value);},get papers(){return getPapers();},get paperGrids(){return getGrids();},gridMode:'paper',preservePaperShape:true,get activePaperIndex(){return getPaperIndex();},gridExtended:false,allowOutside:true,
 lines:[], selected:new Set(), undo:[], redo:[], tool:'draw', attribute:'M', pending:null, marks:[], analysisModes:[], analysisReports:{},
 projectId:null, projectName:'無題', grid:16, showGrid:true, snap:true,
 autoSplit:false, overwriteLines:true, alternateFolds:true, angleParts:3, perpParts:3, showConstructionPoints:true, showVertices:true, snapVertices:true, snapGrid:true, snapLines:true, gridAlways:true, snapTolerance:12, snapPriority:"balanced", showSnapTarget:true, angleSnap:false, angleStep:45, snapTarget:null, inputMode:'auto', lastPenAt:-Infinity, penDown:false,
 rangeTypes:['M','V','U'], rangeExpand:false, rangeHit:'cross', rangeMode:'replace', rangeRevision:0, chainSameType:false, chainMode:"straight", moveRangeOnly:false,
 measure:true, dimensions:true, exact:true, zoom:1, baseZoom:1, offset:{x:0,y:0}
};
// Analysis is a session overlay, not part of the saved crease geometry or
// undo history. Watch selected theorems until explicitly cleared. The marks
// are recalculated once per committed geometry, never per pointer movement.
let analysisCache=null;
export function refreshAnalysis(){
 const modes=state.analysisModes;
 if(!modes.length)return state.analysisReports;
 const key=modes.join(',');
 if(analysisCache?.lines===state.lines&&analysisCache.papers===state.papers&&analysisCache.key===key)return state.analysisReports;
 state.analysisReports=checkTheorems(state.lines,modes,state.papers);
 state.marks=modes.flatMap(mode=>state.analysisReports[mode].bad.map(p=>({...p,mode,color:mode==='M'?'#ff6600':'#9c36e0'})));
 analysisCache={lines:state.lines,papers:state.papers,key};
 return state.analysisReports;
}
export function enableAnalysis(mode){
 if(!['M','K'].includes(mode))return false;
 if(!state.analysisModes.includes(mode))state.analysisModes=['M','K'].filter(m=>m===mode||state.analysisModes.includes(m));
 refreshAnalysis();return true;
}
export function clearAnalysis(){
 state.analysisModes=[];state.analysisReports={};state.marks=[];analysisCache=null;
}
const snapshot=()=>({lines:copy(state.lines),paper:copy(state.paper),papers:copy(state.papers),paperGrids:copy(state.paperGrids),activePaperIndex:state.activePaperIndex});
export function record(){state.undo.push(snapshot());if(state.undo.length>100)state.undo.shift();state.redo=[];}
export function replaceLines(next,selection=[]){record();state.lines=next;state.selected=new Set(selection);state.pending=null;refreshAnalysis();}
export function choosePaper(index){
 if(index===state.activePaperIndex)return true;
 if(!selectPaperIndex(index))return false;
 state.pending=null;state.rangeRevision++;return true;
}
export function replaceDocument(papers,lines=state.lines,index=state.activePaperIndex,grids=undefined){
 const normalized=normalizePapers(papers);
 if(!normalized||index<0||index>=normalized.length)return false;
 const nextGrids=normalizePaperGrids(grids??(normalized.length===state.papers.length?state.paperGrids:undefined),normalized);
 if(!nextGrids)return false;
 if(samePapers(normalized,state.papers)&&lines===state.lines&&sameGridSets(nextGrids,state.paperGrids))return false;
 record();setPapers(normalized,index);installGrids(nextGrids);state.lines=lines;state.selected.clear();state.pending=null;refreshAnalysis();state.rangeRevision++;return true;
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
  const grids=normalizePaperGrids(entry.paperGrids,papers)||defaultPaperGrids(papers);
  if(!samePapers(papers,state.papers)||index!==state.activePaperIndex||!sameGridSets(grids,state.paperGrids)){setPapers(papers,index);installGrids(grids);}
 }
 state.selected.clear();state.pending=null;refreshAnalysis();state.rangeRevision++;return true;
}
export const selectedLines=()=>[...state.selected].map(i=>state.lines[i]).filter(Boolean);
