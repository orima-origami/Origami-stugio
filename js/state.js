import {getPaper,setPaper,samePaper,getPapers,setPapers,getPaperIndex,selectPaperIndex,samePapers,normalizePapers} from './geometry.js?v=2.6.5';
export const copy=x=>JSON.parse(JSON.stringify(x));
export const state={
 get paper(){return getPaper();},set paper(value){setPaper(value);},get papers(){return getPapers();},get activePaperIndex(){return getPaperIndex();},gridExtended:false,allowOutside:true,
 lines:[], selected:new Set(), undo:[], redo:[], tool:'draw', attribute:'M', pending:null, marks:[],
 projectId:null, projectName:'無題', grid:16, showGrid:true, snap:true,
 autoSplit:false, overwriteLines:true, alternateFolds:true, angleParts:3, perpParts:3, showConstructionPoints:true, showVertices:true, snapVertices:true, snapGrid:true, snapLines:true, gridAlways:true, snapTolerance:12, snapTarget:null, inputMode:'auto', lastPenAt:-Infinity, penDown:false,
 rangeTypes:['M','V','U'], rangeExpand:false, rangeHit:'cross', rangeMode:'replace', rangeRevision:0, chainSameType:false, moveRangeOnly:false,
 measure:true, dimensions:true, exact:true, zoom:1, baseZoom:1, offset:{x:0,y:0}
};
const snapshot=()=>({lines:copy(state.lines),paper:copy(state.paper),papers:copy(state.papers),activePaperIndex:state.activePaperIndex});
export function record(){state.undo.push(snapshot());if(state.undo.length>100)state.undo.shift();state.redo=[];}
export function replaceLines(next,selection=[]){record();state.lines=next;state.selected=new Set(selection);state.pending=null;state.marks=[];}
export function choosePaper(index){
 if(index===state.activePaperIndex)return true;
 if(!selectPaperIndex(index))return false;
 state.pending=null;state.rangeRevision++;return true;
}
export function replaceDocument(papers,lines=state.lines,index=state.activePaperIndex){
 const normalized=normalizePapers(papers);
 if(!normalized||index<0||index>=normalized.length)return false;
 if(samePapers(normalized,state.papers)&&lines===state.lines)return false;
 record();setPapers(normalized,index);state.lines=lines;state.selected.clear();state.pending=null;state.marks=[];state.rangeRevision++;return true;
}
export function replacePaper(paper){
 if(samePaper(paper,state.paper))return false;
 return replaceDocument(state.papers.map((p,i)=>i===state.activePaperIndex?paper:p));
}
export function history(direction){
 const from=direction==='undo'?state.undo:state.redo,to=direction==='undo'?state.redo:state.undo;if(!from.length)return false;
 to.push(snapshot());const entry=from.pop();state.lines=Array.isArray(entry)?entry:entry.lines;
 if(!Array.isArray(entry)){
  const papers=entry.papers||[entry.paper],index=entry.activePaperIndex||0;
  if(!samePapers(papers,state.papers)||index!==state.activePaperIndex)setPapers(papers,index);
 }
 state.selected.clear();state.pending=null;state.marks=[];state.rangeRevision++;return true;
}
export const selectedLines=()=>[...state.selected].map(i=>state.lines[i]).filter(Boolean);
