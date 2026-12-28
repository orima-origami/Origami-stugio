export const copy=x=>JSON.parse(JSON.stringify(x));
export const state={
 lines:[], selected:new Set(), undo:[], redo:[], tool:'draw', attribute:'M', pending:null, marks:[],
 projectId:null, projectName:'無題', grid:16, showGrid:true, snap:true,
 autoSplit:false, overwriteLines:true, alternateFolds:true, angleParts:3, perpParts:3, showConstructionPoints:true, showVertices:true, snapVertices:true, snapGrid:true, snapLines:true, gridAlways:true, snapTolerance:12, snapTarget:null, inputMode:'auto', lastPenAt:-Infinity, penDown:false,
 rangeTypes:['M','V','U'], rangeExpand:false, rangeHit:'cross', rangeMode:'replace', rangeRevision:0, chainSameType:false, moveRangeOnly:false,
 measure:true, dimensions:true, exact:true, zoom:1, baseZoom:1, offset:{x:0,y:0}
};
export function record(){state.undo.push(copy(state.lines));if(state.undo.length>100)state.undo.shift();state.redo=[];}
export function replaceLines(next,selection=[]){record();state.lines=next;state.selected=new Set(selection);state.pending=null;state.marks=[];}
export function history(direction){const from=direction==='undo'?state.undo:state.redo,to=direction==='undo'?state.redo:state.undo;if(!from.length)return false;to.push(copy(state.lines));state.lines=from.pop();state.selected.clear();state.pending=null;state.marks=[];return true;}
export const selectedLines=()=>[...state.selected].map(i=>state.lines[i]).filter(Boolean);
