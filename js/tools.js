import {setText,localizedConfirm} from './i18n.js?v=2.9.8';
import {lineIndex} from './spatial-index.js?v=2.9.8';
import {state,copy,replaceLines,selectedLines,currentGridDomains,selectableLine,canChangeLines,visibleBoundary,repairOrigin,displayedRepairPlan} from './state.js?v=2.9.8';
import {pickRepairHit,repairSegments,geometryRepair,prepareRepairEdit} from './repair.js?v=2.9.8';
import * as g from './geometry.js?v=2.9.8';
import {prepareCreaseEdit,samePattern} from './topology.js?v=2.9.8';
import {isMultiTool} from './multidivision.js?v=2.9.8';
import {clickMulti,previewMulti,applyPerpMultiRange} from './multi-tool.js?v=2.9.8';
import {nearestLine,vertexData,snapPoint,snapOnLine,snapDrawPoint,repairVertexInfo,translationAnchor,createTranslationSnapContext,translationSnap} from './snap.js?v=2.9.8';
import * as v from './view.js?v=2.9.8';
import {rangeBounds,rangeSelectionIndices,combineSelection} from './range-selection.js?v=2.9.8';
import {attributeIndices,chainIndices} from './line-selection.js?v=2.9.8';
import {inspectMergePoint,mergeAtPoint,mergeSelectedLines} from './line-merge.js?v=2.9.8';
import {inspectVertex,planVertexMove} from './vertex-edit.js?v=2.9.8';
import {$,labels,hints,status,rangeHint,rangeSelectionActive,editSourceSelecting,longPressCopy,defaultRangeMode,creaseTypeLabels,isPaperTool} from './ui.js?v=2.9.8';
const workArea=()=>g.workPaper(state.allowOutside);
const inside=p=>g.inside(p,workArea());
const clip=(p,d,ray,type)=>g.clip(p,d,ray,type,workArea());
const perpBisector=(a,b,type)=>g.perpBisector(a,b,type,workArea());
const {SIZE,EPS,pt,dist,sub,add,mul,dot,normal,lerp,line,sameLine,segments,splitParams,bisector,reflect,rotate}=g;
import {clickPaper,previewPaper} from './paper-tool.js?v=2.9.8';
import {EDIT_TOOLS as ops,gridOffset,transformLines,planPlacement,planMirrorPlacement} from './edit-transform.js?v=2.9.8';
import {nearestDomainAxis} from './paper-grid.js?v=2.9.8';
const selectedTools=['select','multi'];
const typed=l=>({...l,type:state.attribute});
const promptText=s=>status(s);
const rangeActive=()=>rangeSelectionActive(state.tool,state.pending);
const effectiveTypes=()=>state.tool==='typeSelect'?state.rangeTypes:['M','V','U'];
const constructionTools=['bisector','angleMulti','perpBisector','perpMulti','perpendicular','parallel','divide','ratio','split'];
export const persistentTool=tool=>constructionTools.includes(tool)||isEditTool(tool)||isPaperTool(tool);
function selectionHint(){
 const tool=state.tool;
 if(rangeActive()){
  const hint=tool==='multi'?'タップで個別選択・解除、空白で全解除':
   tool==='typeSelect'?'タップで全体から同属性を選択、空白タップで全解除':
   tool==='chain'?'タップで連続線分を選択':operationHint();
  const types=effectiveTypes();
  if(!types.length)return hint+'。範囲の対象属性を1つ以上選択してください';
  const details=[types.length===3?'':types.map(t=>creaseTypeLabels[t]).join('・'),(state.rangeExpand||tool==='chain')?'連続線分まで':''].filter(Boolean);
  return hint+'。'+(tool==='move'&&translationMode()==='drag'&&!state.moveRangeOnly?'空白から':'')+rangeHint(state.rangeHit,state.rangeMode)+(details.length?'（'+details.join('／')+'）':'');
 }
 return hints[tool]||'操作を取り消しました';
}
// Reset only the in-progress operation when starting another tool/edit.
function resetPending(){
 state.pending=null;state.rangeRevision++;v.clearPreview();v.renderRangeOptions();v.renderTransformOptions();
 status(selectionHint());
}
// Explicit cancellation also clears every selected crease, measurement, and highlight.
export function cancel(){
 const hadSelection=state.selected.size>0;
 state.selected.clear();state.rangeMode=defaultRangeMode(state.tool);state.moveRangeOnly=false;
 resetPending();v.renderRangeOptions();v.renderTransformOptions();
 if(isPaperTool(state.tool)){v.renderPaperOptions(true);v.renderPaperHandles();}
 v.renderSelection();v.renderMeasurements();
 if(state.tool==='mergePoint'){
  // A point-deletion operation is persistent like Move. Clear the
  // selection/gesture, not the chosen tool.
  status((hadSelection?'選択を解除しました':'操作を取り消しました')+'。'+hints.mergePoint);
 }else if(persistentTool(state.tool))status((hadSelection?'選択を解除しました':'操作を取り消しました')+'。'+selectionHint());
 else if(hadSelection)status('選択を解除しました');
}
export function setTool(tool){
 // Old cached markup may still refer to the removed standalone tool.
 if(tool==='range')tool='multi';
 if(tool==='paperSelect')tool='paperMove';
 // Re-tapping the already active two-point tool must not discard a start
 // just transferred from the analysis preview. Explicit Cancel still clears it.
 if(tool==='draw'&&state.tool==='draw'&&state.repairSuggestions&&state.pending?.repairStart)return;
 if(tool!==state.tool){
  state.moveRangeOnly=false;state.rangeMode=defaultRangeMode(tool);
  if(constructionTools.includes(tool)||isPaperTool(tool)||['draw','extend','delete','mergePoint','vertexMove','repair'].includes(tool)){
   state.selected.clear();v.renderSelection();v.renderMeasurements();
  }
 }
 else if(!rangeActive())state.rangeMode=defaultRangeMode(tool);
 state.tool=tool;resetPending();v.renderUI();
}
export function setRangeHit(hit){
 if(!['contain','cross'].includes(hit))return;
 state.rangeHit=hit;state.rangeRevision++;v.clearPreview();v.renderRangeOptions();
 if(rangeActive())status(selectionHint());
}
export function setRangeTypes(types){
 if(state.tool!=='typeSelect')return;
 state.rangeTypes=['M','V','U'].filter(type=>types.includes(type));
 state.rangeRevision++;v.clearPreview();v.renderRangeOptions();
 if(rangeActive())status(selectionHint());
}
export function toggleRangeType(type){
 if(!['M','V','U'].includes(type))return;
 setRangeTypes(state.rangeTypes.includes(type)?state.rangeTypes.filter(t=>t!==type):[...state.rangeTypes,type]);
}
export function setRangeExpand(on){
 state.rangeExpand=!!on;state.rangeRevision++;v.clearPreview();v.renderRangeOptions();
 if(rangeActive())status(selectionHint());
}
export function setRangeMode(mode){
 if(!['replace','add','subtract'].includes(mode))return;
 state.rangeMode=mode;state.rangeRevision++;v.clearPreview();v.renderRangeOptions();
 if(rangeActive())status(selectionHint());
}
export function setMoveRangeOnly(on){
 if(state.tool!=='move'||translationMode()!=='drag')return;
 state.moveRangeOnly=!!on;state.rangeRevision++;v.clearPreview();v.renderRangeOptions();status(selectionHint());
}
export function setChainMode(mode){
 if(!['straight','network'].includes(mode))return;
 state.chainMode=mode;state.rangeRevision++;v.clearPreview();v.renderRangeOptions();
 if(state.tool==='chain'||rangeActive())status(selectionHint());
}
export function setChainSameType(on){
 state.chainSameType=!!on;state.rangeRevision++;v.clearPreview();v.renderRangeOptions();
 if(state.tool==='chain'||rangeActive())status(selectionHint());
}
export function selectByAttribute(type){
 if(state.tool!=='typeSelect'||!['M','V','U'].includes(type))return;
 applySelection(attributeIndices(state.lines,type),creaseTypeLabels[type]+'を');
}
let chainCache=null;
function connectedHits(index){
 if(chainCache?.source===state.lines&&chainCache.index===index&&chainCache.sameType===state.chainSameType&&chainCache.mode===state.chainMode)return chainCache.hits;
 const hits=chainIndices(state.lines,index,{sameType:state.chainSameType,mode:state.chainMode});
 chainCache={source:state.lines,index,sameType:state.chainSameType,mode:state.chainMode,hits};
 return hits;
}
export function setAttribute(type){state.attribute=type;v.renderUI();}
function finish(next,selection=[],msg='作図しました'){if(!replaceLines(next,selection)){v.clearPreview();status('ロック中・非表示の用紙の折り線を変更できません');return false;}v.clearPreview();v.render();status(msg);return true;}
// Commit a geometric edit and all its intersection splits as one history step.
function finishGeometry(next,selection=[],msg='作図しました',{overwrite=false}={}){
 const reject=result=>{
  status(result.differentType?'異なる種類の線分と重複するため配置できません':'既存の線分と重複するため配置できません');
  return false;
 };
 const result=prepareCreaseEdit(state.lines,next,selection,{overwrite,autoSplit:state.autoSplit,boundaryEdges:visibleBoundary()});
 if(!result.ok)return reject(result);
 const {overwrittenCount}=result;
 if(overwrittenCount&&samePattern(state.lines,result.lines)){
  state.pending=null;v.clearPreview();v.render();status('同じ線分のため変更はありません');
  return true;
 }
 return finish(result.lines,result.selection,msg+(overwrittenCount?'（重複部分を上書き）':'')+(result.splitCount?'（自動分割：+'+result.splitCount+'本）':''));
}
function finishDrawing(next,selection=[],msg='作図しました'){
 return finishGeometry(next,selection,msg,{overwrite:state.overwriteLines});
}
export function confirmPerpMultiRange(){return applyPerpMultiRange(finishDrawing);}
function addOne(l){
 if(!l||dist(l.a,l.b)<EPS){status('異なる点を指定してください');return false;}
 if(!state.overwriteLines&&state.lines.some(x=>sameLine(x,l))){status('同じ位置に線分があります');return false;}
 return finishDrawing([...state.lines,l],[]);
}
// Explicit intersection splitting includes the paper outline, but the
// outline itself remains independent from the stored crease segments.
const paperSplitParams=(l,i)=>splitParams(l,[...state.lines,...visibleBoundary()],i);
function splitAtAllIntersections(){return g.splitAll(state.lines,undefined,visibleBoundary());}
function divideAt(s,points){const original=state.lines[s.index];const parts=segments(original,points);if(parts.length<=1){status('分割可能な位置がありません');return;}const next=[...state.lines];next.splice(s.index,1,...parts);finish(next,[],parts.length+'本に分割しました');}
function count(id,min,max,fallback){const n=Math.max(min,Math.min(max,Math.round(Number($(id).value)||fallback)));$(id).value=n;return n;}
function rangeParams(l,a,b){const n=count('divideCount',2,128,3),x=g.param(a,l),y=g.param(b,l);return Array.from({length:n+1},(_,i)=>Math.min(x,y)+Math.abs(y-x)*i/n);}
function newPending(){return state.pending||(state.pending={points:[]});}
// Use the closest actual point, even when the grid has higher priority
// or normal snapping is disabled. A nearby different violating vertex
// must never steal a tap aimed at a closer endpoint/intersection.
function repairPoint(raw){
 if(!state.repairSuggestions)return null;
 const feature=repairVertexInfo(raw),origin=repairOrigin(raw);
 const p=origin&&inside(origin)&&(!feature||dist(raw,origin)<=dist(raw,feature.p)+EPS)?origin:feature?.p;
 if(p)state.snapTarget={p,kind:'repair'};
 return p||null;
}
function getPoint(raw){
 if(state.tool!=='draw')return snapPoint(raw);
 const first=state.pending?.points?.[0];
 if(!first){const p=repairPoint(raw);if(p)return p;}
 return snapDrawPoint(raw,first);
}
function clickRepairPoint(raw){
 const p=repairPoint(raw);
 state.pending=p?{points:[p]}:null;
 state.selected.clear();v.clearPreview();v.renderSelection();v.renderMeasurements();
 status(p?'交点・端点を選択しました':'交点・端点を指定してください');
}
function repairHit(raw){
 if(!['draw','repair'].includes(state.tool)||!state.pending?.points?.length||!state.repairSuggestions)return null;
 const hit=pickRepairHit(displayedRepairPlan().candidates,raw,12/Math.max(state.zoom,1e-9));
 if(hit)state.snapTarget={p:hit.segment.b,kind:'repair'};
 return hit;
}
function commitRepairCandidate(candidate){
 if(!displayedRepairPlan().candidates.includes(candidate))return false;
 let ok;
 if(geometryRepair(candidate)){
  const edit=prepareRepairEdit(state.lines,candidate,{overwrite:state.overwriteLines,autoSplit:state.autoSplit,boundaryEdges:visibleBoundary()});
  if(!edit.ok){status('この解消案を確定できません');return false;}
  ok=finish(edit.lines,[],'解消案を確定しました');
 }else{
  const lines=repairSegments(candidate).map(l=>line(l.a,l.b,l.type));
  ok=lines.length===1?addOne(lines[0]):finishDrawing([...state.lines,...lines],[],'複数線の解消案を確定しました');
 }
 if(ok&&candidate.partial)status('前川定理を解消しました。川崎定理の違反は残っています。');
 return ok;
}
export function confirmRepairChoice(){
 const plan=displayedRepairPlan();
 if(!Number.isInteger(plan.total)||plan.candidates.length!==1)return false;
 return commitRepairCandidate(plan.candidates[0]);
}
const translationMode=()=>{const mode=$('translationMethod')?.value;return ['drag','points','numeric'].includes(mode)?mode:'points';};
const mirrorMode=()=>{
 const mode=$('mirrorMethod')?.value;
 return ['line','gridV','gridH','points'].includes(mode)?mode:'line';
};
function mirrorAxis(raw){
 const mode=mirrorMode();
 if(mode==='line'){
  const hit=nearestLine(raw,true);
  if(hit)return hit.line; // Preserve existing line selection priority.
 }
 if(!state.showGrid||mode==='points')return null;
 return nearestDomainAxis(raw,currentGridDomains(),state.grid,state.zoom,mode==='gridV'?'vertical':mode==='gridH'?'horizontal':'both');
}
const readNumber=id=>{const raw=$(id)?.value;return raw!=null&&String(raw).trim()!==''?Number(raw):NaN;};
const isMoving=()=>state.tool==='move'||state.tool==='rotateMove';
export const isEditTool=tool=>ops.includes(tool)||tool==='delete'||tool==='mergePoint'||tool==='vertexMove';
const moveDragHint=()=>state.moveRangeOnly?'タップで個別選択・解除、ドラッグで範囲選択（優先OFFで移動）':'タップで選択・解除、線分ドラッグで移動、空白ドラッグで範囲選択（空白タップで全解除）';
function operationHint(){
 if(longPressCopy(state.tool)){
  const axis=state.tool==='rotate'?'回転中心':mirrorMode()==='gridV'?'グリッドの縦線':mirrorMode()==='gridH'?'グリッドの横線':state.showGrid?'対称軸（線分・グリッド）':'対称軸（既存線分）';
  return (state.selected.size?state.selected.size+'本を選択中。'+axis+'を長押し→離して配置':'対象線分をタップ・範囲ドラッグで選択')+'（空白タップで全解除）';
 }
 if(editSourceSelecting(state.tool,state.pending))return labels[state.tool]+'する線分をタップ・範囲選択（空白タップで全解除）'+(state.tool==='copy'&&translationMode()==='drag'?'。選択線をドラッグでコピー':'。配置を開始');
 if(state.tool==='move'&&translationMode()==='drag')return moveDragHint();
 if(state.tool==='move'&&!state.selected.size)return '移動する線分をタップまたは範囲ドラッグで選択';
 if(state.tool==='move'&&translationMode()==='points')return (state.pending?.points?.length?'配置先の点を指定':'移動の基準点を指定')+'（範囲ドラッグで選択し直し）';
 if(['copy','move'].includes(state.tool)&&translationMode()==='drag')return '選択した線分をドラッグして配置';
 if(['copy','move'].includes(state.tool)&&translationMode()==='numeric')return 'グリッド単位で横・縦の移動量を指定';
 if(state.tool==='mirror'){
  const mode=mirrorMode();
  if(mode==='line')return state.showGrid?'対称軸にする線分またはグリッドを指定':'対称軸にする既存の線分を選択';
  if(mode==='gridV'||mode==='gridH')return state.showGrid?'対称軸にするグリッドの'+(mode==='gridV'?'縦線':'横線')+'を指定':'グリッドを表示してください';
 }
 return hints[state.tool];
}
function getSpec(s,p,axis=null){
 const kind=state.tool;
 if(['copy','move'].includes(kind)){
  const offset=translationMode()==='numeric'?gridOffset(readNumber('translationX'),readNumber('translationY'),state.grid):s.points[0]&&p?sub(p,s.points[0]):null;
  return {kind,offset,count:kind==='copy'?( $('translationCount')?readNumber('translationCount'):1):1};
 }
 if(kind==='mirror')return {kind,axis:axis||(s.points[0]&&p?{a:s.points[0],b:p}:null)};
 return {kind,center:p,angle:readNumber('rotationAngle'),count:kind==='rotate'?readNumber('rotationCount'):1};
}
const editError={protected:'ロック中・非表示の用紙の折り線を変更できません',empty:'線分を選択してください',invalid:'異なる点・有効な数値を指定してください',limit:'複製する線分が多すぎます（最大4,000本）',outside:'用紙外または作図可能範囲外には配置できません',conflict:'既存または複製する線分と重複するため配置できません',noop:'同じ線分のため変更はありません'};
function placement(s,spec,autoSplit=false){
 // Resolve overlaps within a mirrored set in stable document order, not
 // the order in which its source lines happened to be selected.
 const source=spec.kind==='mirror'?s.source.map((l,i)=>({l,index:s.indices[i]})).sort((a,b)=>a.index-b.index).map(x=>x.l):s.source;
 const result=transformLines(source,{...spec,allowOutside:state.allowOutside});
 if(!result.ok)return {result,plan:result};
 const options={move:isMoving(),overwrite:!!$('editOverwrite')?.checked,autoSplit,allowOutside:state.allowOutside,boundaryEdges:visibleBoundary()};
 const plan=spec.kind==='mirror'?planMirrorPlacement(state.lines,result.lines,options):planPlacement(state.lines,s.indices,result.lines,options);
 return {result,plan:plan.ok&&!canChangeLines(plan.lines)?{ok:false,reason:'protected'}:plan};
}
function drawPlacement(s,spec){
 const {result,plan}=placement(s,spec);
 const byColor=new Map();
 for(const l of (plan.ok&&plan.previewLines?(plan.unchanged?[]:plan.previewLines):result.lines)){
  const color=plan.ok?v.colors[l.type]:'#d97706';
  byColor.set(color,(byColor.get(color)||'')+'M'+l.a.x+' '+l.a.y+'L'+l.b.x+' '+l.b.y+' ');
 }
 for(const [color,d] of byColor)v.el('path',{d,fill:'none',stroke:color,'stroke-width':2.6,'stroke-dasharray':'5 3','vector-effect':'non-scaling-stroke','stroke-linecap':'round'},v.preview());
 if($('placementStatus'))setText($('placementStatus'),plan.ok?(plan.unchanged?'重複のみ：変更なし':plan.placedCount+'本を配置可能'+placementNotes(plan)):editError[plan.reason]);
}
function placementNotes(plan){
 return (plan.trimmedCount?'（重複部分を整理）':'')+(plan.overwrittenCount?'（既存線を上書き）':'');
}
function commitPlacement(s,spec){
 const {plan}=placement(s,spec,state.autoSplit);
 if(!plan.ok){status(editError[plan.reason]);return false;}
 if(plan.unchanged){
  // An entirely coincident mirror is a successful no-op, not a conflict.
  // Keep the selection and history; finish the editing workflow normally.
  const msg='重複のみのため変更はありません';
  completeEdit(msg);
  return true;
 }
 const message=plan.placedCount+'本を配置しました'+placementNotes(plan)+(plan.splitCount?'（自動分割：+'+plan.splitCount+'本）':'');
 if(!finish(plan.lines,plan.selection,message))return false;
 if(state.tool==='move'){
  // Refresh the source using the actual result, including intersection splits.
  state.pending=operationSource();state.rangeRevision++;v.renderUI();
  status(plan.placedCount+'本を移動しました。'+operationHint());
 }else completeEdit(message);
 return true;
}
// The same tool is retained; choose another source or reuse the result.
function completeEdit(message){
 state.pending=state.tool==='move'?operationSource():null;
 state.rangeRevision++;v.clearPreview();v.renderUI();
 status(message+'。'+operationHint());
}
function operationSource(){return state.selected.size?{points:[],indices:[...state.selected],source:copy(selectedLines())}:null;}
function resetEditOptions(){
 // New operations start in direct drag / existing-axis mode and
 // overwrite ON. An uninterrupted Move retains its chosen method.
 if($('translationMethod'))$('translationMethod').value='drag';
 if($('mirrorMethod'))$('mirrorMethod').value='line';
 if($('translationCount'))$('translationCount').value='1';
 if($('editOverwrite'))$('editOverwrite').checked=true;
}
export function enterEditMove(message=''){
 const changing=state.tool!=='move';
 setTool('move');if(changing)resetEditOptions();state.moveRangeOnly=false;state.pending=operationSource();
 v.renderUI();
 status((message?message+'。':'')+operationHint());
}
// Determine the owning list, including edit actions whose buttons are
// data-action rather than data-tool. Single selection is globally available.
export function toolGroup(tool){
 if(tool==='repair')return 'analysis';
 if(['draw','extend'].includes(tool))return 'draw';
 if(['divide','ratio','split'].includes(tool))return 'divide';
 if(constructionTools.includes(tool))return 'geometry';
 if(['multi','typeSelect','chain'].includes(tool))return 'select';
 if(isEditTool(tool))return 'edit';
 if(isPaperTool(tool))return 'paper';
 if(tool==='pan')return 'view';
 return null;
}
export function switchToolGroup(group){
 const tool=state.tool,owner=toolGroup(tool);
 // Explicit return to drawing always cancels selection and pending work.
 if(group==='draw'){
  // Analysis only previews; transfer its exact selected start into drawing.
  const start=tool==='repair'&&state.repairSuggestions?state.pending?.points?.[0]:null;
  cancel();setTool('draw');
  if(start){state.pending={points:[start],repairStart:true};v.renderConstructionPoints();v.renderRepairGuides();status('終点を指定');}
  return;
 }
 if(group==='analysis'&&state.repairSuggestions){if(tool!=='repair')setTool('repair');return;}
 // Editing inherits selected lines from every selection mode, including
 // multiple selection. No previous edit stays armed in another category.
 if(group==='edit'){
  if(owner==='edit')return;
  enterEditMove();return;
 }
 // Multi-selection is the sole category-independent persistent mode.
 if(tool==='multi')return;
 if(group==='paper'){
  if(owner==='paper')return;
  setTool('paperMove');return;
 }
 // Closing a category ends its active tool; categories without a
 // designated default return to globally available single selection.
 if(owner!==null&&owner!==group){cancel();setTool('select');return;}
 if(tool==='select'&&['geometry','divide'].includes(group)&&state.selected.size)cancel();
}
export function resumeAfterReset(resetMove=false){
 if(state.tool==='repair'&&!state.repairSuggestions)setTool('select');
 // History/document replacement invalidates every old edit source.
 state.pending=null;state.rangeRevision++;
 if(resetMove)state.moveRangeOnly=false;
 v.clearPreview();v.renderUI();status(selectionHint());
}
export function beginEditPlacement(){
 if(longPressCopy(state.tool)||!editSourceSelecting(state.tool,state.pending))return;
 if(!state.selected.size){status('線分を選択してください');return;}
 state.pending=operationSource();state.rangeRevision++;v.clearPreview();v.renderUI();status(operationHint());
}
export function reselectEditSource(){
 if(!ops.includes(state.tool)||state.tool==='move')return;
 resetPending();v.renderUI();
}
export function startOperation(tool){
 if(tool==='move'){enterEditMove();return;}
 const changing=tool!==state.tool;
 setTool(tool);if(changing)resetEditOptions();
 state.pending=longPressCopy(tool)?null:operationSource();
 v.renderUI();status(operationHint());
}
export function updateOperationOptions(resetPoints=false){
 if(!ops.includes(state.tool))return;
 if(longPressCopy(state.tool))state.pending=null;
 if(resetPoints&&state.pending)state.pending.points=[];
 if(resetPoints&&state.tool==='move')state.moveRangeOnly=false;
 state.rangeRevision++;v.clearPreview();v.renderTransformOptions();v.renderRangeOptions();
 if(resetPoints||longPressCopy(state.tool)||(state.tool==='mirror'&&mirrorMode()!=='points'))status(operationHint());
 if(['copy','move'].includes(state.tool)&&translationMode()==='numeric')previewNumericPlacement();
}
// A grab is stored in the pointer gesture, not in the document. The grabbed
// point is on a selected crease; the raw pointer offset is preserved.
export function translationDragActive(){
 return ['copy','move'].includes(state.tool)&&translationMode()==='drag'&&(state.tool==='move'||!!state.pending?.source||state.selected.size>0);
}
export function beginTranslationDrag(raw){
 if(!translationDragActive()||(state.tool==='move'&&state.moveRangeOnly))return null;
 let s=state.pending||(state.tool==='move'?(state.pending=operationSource()):operationSource());
 let hit=null,best=12/Math.max(state.zoom,1e-9);
 for(const l of s?.source||[]){
  const d=g.lineDist(raw,l);
  if(d<best){best=d;hit=l;}
 }
 // In idle Edit/Move, dragging an unselected crease directly moves that
 // crease alone. The tentative source is gesture-local: a tap, failure,
 // or cancelled drag must not replace selection or change the geometry.
 if(state.tool==='move'){
  const picked=nearestLine(raw);
  if(picked&&selectableLine(picked.index)&&(!hit||(!state.selected.has(picked.index)&&g.lineDist(raw,picked.line)<best-EPS))){
   s={points:[],indices:[picked.index],source:copy([picked.line])};
   hit=s.source[0];
  }
 }
 if(!hit||!s.indices.every(selectableLine))return null;
 const moving=new Set(s.indices);
 const targets=state.tool==='move'?state.lines.filter((_,i)=>!moving.has(i)):state.lines;
 const anchor=translationAnchor(raw,hit);
 return {pending:s,expectedPending:state.pending,rawStart:raw,anchor,snapContext:createTranslationSnapContext(anchor,s.source,targets)};
}
function dragSpec(grab,raw){
 const result=translationSnap(grab.snapContext,sub(raw,grab.rawStart));
 state.snapTarget=result.snap;
 return {target:add(grab.anchor,result.offset),spec:{kind:state.tool,offset:result.offset,count:state.tool==='copy'?readNumber('translationCount'):1}};
}
export function previewTranslationDrag(grab,raw){
 if(!translationDragActive()||!grab||grab.expectedPending!==state.pending)return;
 v.clearPreview();
 v.mark(grab.anchor,'#d97706');
 if(dist(grab.rawStart,raw)<EPS)return;
 const {target,spec}=dragSpec(grab,raw);
 if(dist(grab.anchor,target)>EPS){
  v.guide({a:grab.anchor,b:target});v.lengthLabel(grab.anchor,target);
  drawPlacement(grab.pending,spec);
 }
 v.renderSnapTarget();
}
export function finishTranslationDrag(grab,raw){
 if(!translationDragActive()||!grab||grab.expectedPending!==state.pending)return false;
 const {spec}=dragSpec(grab,raw);
 return commitPlacement(grab.pending,spec);
}
function moveSelectionTap(raw){
 const hit=nearestLine(raw);
 // Blank taps clear the selection without discarding the chosen Move settings.
 if(!hit)state.selected.clear();
 // Direct drag and numeric Move are both multi-selection phases. In
 // two-point mode, the first tap selects a source only when none exists.
 else if(!selectableLine(hit.index)){status('ロック中・非表示の用紙の折り線は選択できません');return;}
 else if(translationMode()!=='points'){
  if(state.selected.has(hit.index))state.selected.delete(hit.index);
  else state.selected.add(hit.index);
 }else if(!state.selected.has(hit.index))state.selected=new Set([hit.index]);
 state.pending=operationSource();state.rangeRevision++;
 v.clearPreview();v.renderSelection();v.renderMeasurements();v.renderUI();status(operationHint());
}
export function translationDragTap(raw){
 if(!translationDragActive())return;
 if(state.tool==='move'){moveSelectionTap(raw);return;}
 if(editSourceSelecting(state.tool,state.pending)){editSourceTap(raw);return;}
 if(!nearestLine(raw)){cancel();return;}
 status(operationHint());
}
export function previewNumericPlacement(){
 const s=state.pending||operationSource();
 if(!s?.source||!['copy','move'].includes(state.tool)||translationMode()!=='numeric')return;
 v.clearPreview();drawPlacement(s,getSpec(s,null));
}
export function applyNumericPlacement(){
 const s=state.pending||operationSource();
 if(!s?.source||!['copy','move'].includes(state.tool)||translationMode()!=='numeric')return;
 commitPlacement(s,getSpec(s,null));
}
export function rotateAboutPaperCenter(){
 const s=state.pending||operationSource();
 if(!s?.source||!['rotate','rotateMove'].includes(state.tool))return;
 commitPlacement(s,getSpec(s,g.paperCenter()));
}
// The source and snapped reference are frozen when the hold becomes a
// preview. The input layer validates the gesture/revision before release.
export function previewLongPressCopy(raw){
 const s=operationSource();
 if(!longPressCopy(state.tool)||!s?.source)return null;
 v.clearPreview();
 if(!inside(raw)){
  if($('placementStatus'))setText($('placementStatus'),editError.outside);
  return null;
 }
 let spec;
 if(state.tool==='mirror'){
  const axis=mirrorAxis(raw);
  if(!axis){
   if($('placementStatus'))setText($('placementStatus'),'対称軸を指定してください');
   return null;
  }
  spec=getSpec(s,null,copy(axis));v.highlight(axis);
 }else{
  const p=getPoint(raw);
  spec=getSpec(s,p);v.mark(p,'#d97706');v.renderSnapTarget();
 }
 drawPlacement(s,spec);
 return {source:s,spec};
}
export function finishLongPressCopy(placement){
 if(!longPressCopy(state.tool))return false;
 if(!placement){status('有効な基準を指定してください。'+operationHint());return false;}
 return commitPlacement(placement.source,placement.spec);
}
function editSourceTap(raw){
 const hit=nearestLine(raw);
 if(!hit)state.selected.clear();
 else if(!selectableLine(hit.index)){status('ロック中・非表示の用紙の折り線は選択できません');return;}
 else if(state.selected.has(hit.index))state.selected.delete(hit.index);
 else state.selected.add(hit.index);
 state.rangeRevision++;v.clearPreview();v.renderSelection();v.renderMeasurements();v.renderUI();
 status(state.selected.size+'本を選択。'+operationHint());
}
function operationClick(raw){
 if(state.tool==='move'&&(!state.pending?.source||translationMode()==='numeric')){moveSelectionTap(raw);return;}
 const s=state.pending;if(!s?.source){editSourceTap(raw);return;}
 const tool=state.tool;
 if(['copy','move'].includes(tool)&&translationMode()!=='points'){status(operationHint());return;}
 if(tool==='mirror'&&mirrorMode()!=='points'){
  const axis=mirrorAxis(raw);
  if(!axis){status(operationHint());return;}
  commitPlacement(s,getSpec(s,null,axis));return;
 }
 const p=getPoint(raw);
 if(!['rotate','rotateMove'].includes(tool)&&!s.points.length){s.points.push(p);status(tool==='mirror'?'対称軸の終点を指定':'配置先の点を指定');return;}
 commitPlacement(s,getSpec(s,p));
}
function previewOperation(s,raw){
 const tool=state.tool;
 if(!s.source)return;
 if(['copy','move'].includes(tool)&&translationMode()==='drag')return;
 if(['copy','move'].includes(tool)&&translationMode()==='numeric'){drawPlacement(s,getSpec(s,null));return;}
 if(tool==='mirror'&&mirrorMode()!=='points'){
  const axis=mirrorAxis(raw);
  if(axis){v.highlight(axis);drawPlacement(s,getSpec(s,null,axis));}
  return;
 }
 const p=getPoint(raw);
 if(s.points[0]){
  v.guide({a:s.points[0],b:p});
  if(tool==='copy'||tool==='move')v.lengthLabel(s.points[0],p);
 }
 if(s.points.length||['rotate','rotateMove'].includes(tool))drawPlacement(s,getSpec(s,p));
 v.mark(p);
}
const mergeErrors={missing:'分割点をタップしてください',endpoint:'この端点は統合できません',junction:'交差点・分岐点は削除できません',attribute:'異なる属性の境界点は削除できません',angle:'一直線上にない線分や重複線は統合できません',noMerge:'選択内に統合できる連続線分がありません'};
let mergePointCache=null;
function nearestMergePoint(raw){
 let hit=null,best=12/Math.max(state.zoom,1e-9);
 for(const {p} of vertexData()){
  const d=dist(p,raw);
  if(d<best){best=d;hit=p;}
 }
 if(!hit)return null;
 if(mergePointCache?.source===state.lines&&mergePointCache.p===hit)return mergePointCache;
 mergePointCache={source:state.lines,p:hit,result:inspectMergePoint(state.lines,hit,{protectedEdges:visibleBoundary()})};
 return mergePointCache;
}
function finishMerge(result,continuePoint=false,all=false){
 if(!result.ok){status(all?'削除できる不要な分割点がありません':mergeErrors[result.reason]||mergeErrors.noMerge);return false;}
 const msg='分割点を'+result.removedPoints+'箇所削除（'+result.mergedCount+'本に統合）';
 // No automatic global re-splitting: the approved vertices have no other
 // incident creases. Preserve every untouched line and record one Undo.
 // A single-point deletion leaves no selected lines; bulk merge keeps its selection.
 if(!finish(result.lines,continuePoint||all?[]:result.selection,msg))return false;
 if(continuePoint)status(msg+'。次の分割点をタップ');
 else if(ops.includes(state.tool))completeEdit(msg);
 return true;
}
const vertexErrors={missing:'折り線の端点をドラッグしてください',unsplit:'接続する線分を交点で分割してから移動してください',boundary:'用紙の外周は用紙ツールで移動してください',collapse:'線分の長さが0になるため移動できません',outside:'作図可能範囲外には移動できません',conflict:'折り線が重複するため移動できません',noop:'移動していません'};
let vertexEditCache=null;
function vertexEditHit(raw){
 let hit=null,best=12/Math.max(state.zoom,1e-9);
 // Pick actual crease endpoints. Unsplit crossings get a protected marker.
 for(const {p,kind} of vertexData()){
  if(kind==='corner'&&!state.lines.some(l=>dist(p,l.a)<=EPS||dist(p,l.b)<=EPS))continue;
  const d=dist(p,raw);if(d<best){best=d;hit=p;}
 }
 if(!hit)return null;
 if(vertexEditCache?.source===state.lines&&vertexEditCache.p===hit)return vertexEditCache;
 vertexEditCache={source:state.lines,p:hit,context:inspectVertex(state.lines,hit)};
 return vertexEditCache;
}
function previewVertex(raw){
 const hit=vertexEditHit(raw);if(!hit)return;
 const c=hit.context;
 if(c.ok)for(const e of c.ends)v.highlight(state.lines[e.index]);
 v.mark(hit.p,c.ok?'#16b866':'#d97706');
}
export function beginVertexDrag(raw){
 const hit=vertexEditHit(raw);
 if(!hit?.context.ok){status(vertexErrors[hit?.context.reason||'missing']);return null;}
 // Preserve the offset from the picked endpoint; no jump on a near hit.
 return {...hit.context,grabOffset:sub(hit.p,raw)};
}
function vertexPlacement(context,raw,autoSplit){
 const p=snapPoint(add(raw,context.grabOffset),{source:context.targets});
 return {p,result:planVertexMove(context,p,{allowOutside:state.allowOutside,autoSplit,boundaryEdges:visibleBoundary()})};
}
export function previewVertexDrag(context,raw){
 v.clearPreview();
 const {p,result}=vertexPlacement(context,raw,false),allowed=result.ok&&canChangeLines(result.lines),color=allowed?'#16a34a':'#d97706';
 for(const l of result.previewLines||[])v.svgLine(l,v.preview(),color,2.8,'5 3');
 v.mark(p,color);v.renderSnapTarget();
 status(allowed?'接続する'+context.ends.length+'本の折り線を移動（離して確定）':result.ok?'ロック中・非表示の用紙の折り線を変更できません':vertexErrors[result.reason]);
}
export function finishVertexDrag(context,raw){
 if(context.source!==state.lines)return false;
 const {result}=vertexPlacement(context,raw,state.autoSplit);
 if(!result.ok){status(vertexErrors[result.reason]);return false;}
 return finish(result.lines,[],'頂点を移動しました'+(result.splitCount?'（自動分割：+'+result.splitCount+'本）':'')+'。'+hints.vertexMove);
}
function clickMergePoint(raw){
 const hit=nearestMergePoint(raw);
 if(!hit){status(mergeErrors.missing);return;}
 if(!hit.result.ok){status(mergeErrors[hit.result.reason]);return;}
 finishMerge(mergeAtPoint(state.lines,hit.p,{protectedEdges:visibleBoundary()}),true);
}
function previewMergePoint(raw){
 const hit=nearestMergePoint(raw);
 if(!hit)return;
 if(hit.result.ok)for(const i of hit.result.indices)v.highlight(state.lines[i]);
 v.mark(hit.p,hit.result.ok?'#16b866':'#d97706');
 const z=Math.max(state.zoom,1e-9);
 v.el('circle',{cx:hit.p.x,cy:hit.p.y,r:8/z,fill:'none',stroke:hit.result.ok?'#16b866':'#d97706','stroke-width':2,'vector-effect':'non-scaling-stroke'},v.preview());
}
export function click(raw){
 try{commitClick(raw);}finally{v.renderConstructionPoints();v.renderMultiGuides();v.renderRepairGuides();}
}
function commitClick(raw){const tool=state.tool;
 // A visible suggestion is an explicit action. Resolve it before point
 // selection, normal snapping or raw-position paper boundary filtering.
 // Commit the exact proposed segment through the standard geometry/Undo
 // path; never use the tap position as a shortened or angle-snapped end.
 const hit=repairHit(raw);
 if(hit){commitRepairCandidate(hit.candidate);return;}
 if(tool==='repair'){clickRepairPoint(raw);return;}if(tool==='pan')return;if(isPaperTool(tool)){clickPaper(raw);return;}
 if(tool==='mergePoint'){clickMergePoint(raw);return;}
 if(tool==='vertexMove'){const hit=vertexEditHit(raw);status(hit?.context.ok?hints.vertexMove:vertexErrors[hit?.context.reason||'missing']);return;}
 if(tool==='typeSelect'){
  const hit=nearestLine(raw);
  if(hit)selectByAttribute(hit.line.type);
  else{
   // A blank tap explicitly deselects everything in every selection mode.
   // Keep the mode, attribute filters and range configuration for reuse.
   state.selected.clear();state.rangeRevision++;
   v.clearPreview();v.renderSelection();v.renderMeasurements();v.renderTransformOptions();
   status('選択を解除しました。'+selectionHint());
  }
  return;
 }
 if(tool==='chain'){
  const hit=nearestLine(raw);
  applySelection(hit?connectedHits(hit.index):[],'連続線分を');return;
 }
 if(selectedTools.includes(tool)){const hit=nearestLine(raw);if(tool==='select'||(tool==='multi'&&!hit))state.selected.clear();if(hit&&selectableLine(hit.index)){if(tool==='multi'&&state.selected.has(hit.index))state.selected.delete(hit.index);else state.selected.add(hit.index);}v.renderSelection();v.renderMeasurements();status(state.selected.size+'本を選択');return;}if(tool==='delete'){const hit=nearestLine(raw);if(hit){finish(state.lines.filter((_,i)=>i!==hit.index),[],'線分を削除しました');}return;}if(editSourceSelecting(tool,state.pending)){editSourceTap(raw);return;}if(!inside(raw)&&!['divide','ratio','split'].includes(tool))return;if(isMultiTool(tool)){clickMulti(raw,finishDrawing);return;}if(ops.includes(tool)){operationClick(raw);return;}const s=newPending(),p=getPoint(raw);
 if(tool==='draw'){if(!p){if(!s.points.length)state.pending=null;v.clearPreview();status('端点・交点・用紙の角・表示中の格子などの吸着点を指定してください（任意位置はスナップOFF）');return;}if(!s.points.length){s.points.push(p);status('終点を指定');}else addOne(line(s.points[0],p,state.attribute));return;}
 if(tool==='extend'){if(!s.ray){const hit=nearestLine(raw);if(!hit){status('線分を選択してください');return;}const l=hit.line,fromA=dist(raw,l.a)<dist(raw,l.b),origin=fromA?l.a:l.b,other=fromA?l.b:l.a,ray=clip(origin,sub(origin,other),true,l.type);if(!ray){status('この方向には延長できません');return;}Object.assign(s,{ray,index:hit.index,fromA,origin});status('延長先を指定');return;}const q=snapOnLine(raw,s.ray);if(dist(q,s.origin)<EPS){status('延長先を指定してください');return;}const old=state.lines[s.index],l=s.fromA?line(q,old.b,old.type):line(old.a,q,old.type);if(!state.overwriteLines&&state.lines.some((x,i)=>i!==s.index&&sameLine(x,l))){status('同じ位置に線分があります');return;}const next=[...state.lines];next[s.index]=l;finishDrawing(next,[],'指定位置まで延長しました');return;}
 if(tool==='divide'){if(!s.ref){const hit=nearestLine(raw);if(!hit){status('基準線分を選択');return;}Object.assign(s,{ref:hit.line,index:hit.index});status('等分範囲の開始点を指定');return;}const q=snapOnLine(raw,s.ref);if(!s.first){s.first=q;status('等分範囲の終了点を指定');return;}if(dist(s.first,q)<EPS){status('異なる点を指定');return;}divideAt(s,rangeParams(s.ref,s.first,q));return;}
 if(tool==='ratio'||tool==='split'){const hit=nearestLine(raw);if(!hit){status('線分を選択してください');return;}s.index=hit.index;if(tool==='split'){divideAt(s,paperSplitParams(hit.line,hit.index));return;}const a=Number($('ratioA').value),b=Number($('ratioB').value);if(!(a>0&&b>0&&Number.isFinite(a+b))){status('正の比率を指定してください');return;}let t=a/(a+b);if(dist(raw,hit.line.b)<dist(raw,hit.line.a))t=1-t;divideAt(s,[t]);return;}
 if(tool==='bisector'){if(s.bis){const ray=bisectorRay(s.bis,raw);if(!ray){status('用紙内の方向を指定');return;}const q=snapOnLine(raw,ray);addOne(line(s.bis.origin,q,state.attribute));return;}if(s.points.length&&dist(p,s.points.at(-1))<EPS){status('異なる点を指定');return;}s.points.push(p);if(s.points.length<3){status(s.points.length===1?'角の頂点を指定':'3点目を指定');return;}s.bis=bisector(...s.points);if(!s.bis){resetPending();status('作図できない角です。3点を指定し直してください');return;}status(s.bis.straight?'垂線の方向と終点を指定':'二等分線の終点を指定');return;}
 if(['perpBisector','perpendicular','parallel'].includes(tool)){if(s.guide){const q=snapOnLine(raw,s.guide);if(!s.first){s.first=q;status('作図範囲の終点を指定');return;}addOne(line(s.first,q,state.attribute));return;}if(!s.points.length){s.points.push(p);status(tool==='perpBisector'?'2点目を指定':'基準となる線分を選択');return;}if(tool==='perpBisector'){s.guide=perpBisector(s.points[0],p,state.attribute);if(!s.guide){status('異なる2点を指定');return;}s.points.push(p);}else{const hit=nearestLine(raw,true);if(!hit){status('基準線分を選択してください');return;}s.ref=hit.line;const d=sub(hit.line.b,hit.line.a);s.guide=clip(s.points[0],tool==='perpendicular'?normal(d):d,false,state.attribute);if(!s.guide){status('作図できません');return;}}status('作図範囲の始点を指定');return;}
}
function bisectorRay(b,raw){let d=b.dir;if(b.straight&&dot(sub(raw,b.origin),d)<0)d=mul(d,-1);return clip(b.origin,d,true,state.attribute);}
function previewTool(raw){v.clearPreview();const tool=state.tool,s=state.pending||{points:[]};
 const hit=repairHit(raw);
 if(hit){const {candidate,segment}=hit;v.renderRepairImpact(undefined,candidate);v.mark(segment.b);v.lengthLabel(segment.a,segment.b);return;}
 if(tool==='repair'){const p=repairPoint(raw);if(p)v.mark(p);return;}if(isPaperTool(tool)){previewPaper(raw);return;}if(tool==='vertexMove'){previewVertex(raw);return;}if(!inside(raw)&&!['mergePoint','divide','ratio','split','select','multi','typeSelect','chain','delete'].includes(tool))return;if(tool==='mergePoint'){previewMergePoint(raw);return;}if(isMultiTool(tool)){previewMulti(raw);return;}
 if(tool==='typeSelect'||tool==='chain'){
  const hit=nearestLine(raw);
  if(hit)previewSelectionHits(tool==='typeSelect'?attributeIndices(state.lines,hit.line.type):connectedHits(hit.index));
  return;
 }
 if(['select','multi','delete','extend','divide','ratio','split'].includes(tool)&&!s.ray&&!s.ref){const hit=nearestLine(raw);if(hit){v.highlight(hit.line);if(tool==='extend')v.mark(dist(raw,hit.line.a)<dist(raw,hit.line.b)?hit.line.a:hit.line.b,'#ff9900');if(tool==='split')paperSplitParams(hit.line,hit.index).forEach(t=>v.mark(lerp(hit.line.a,hit.line.b,t)));if(tool==='ratio'){const a=Number($('ratioA').value),b=Number($('ratioB').value);if(a>0&&b>0&&Number.isFinite(a+b)){let t=a/(a+b);if(dist(raw,hit.line.b)<dist(raw,hit.line.a))t=1-t;v.mark(lerp(hit.line.a,hit.line.b,t));}}}}
 if(tool==='pan'||selectedTools.includes(tool)||tool==='delete')return;
 if(ops.includes(tool)){if((tool==='move'&&translationMode()==='drag')||editSourceSelecting(tool,state.pending)){const hit=nearestLine(raw);if(hit)v.highlight(hit.line);}else previewOperation(s,raw);return;}
 const p=getPoint(raw);
 if(tool==='draw'){if(!p)return;v.mark(p);if(s.points.length){v.ghost(line(s.points[0],p,state.attribute));v.lengthLabel(s.points[0],p);}return;}
 if(tool==='extend'&&s.ray){const q=snapOnLine(raw,s.ray);v.highlight(state.lines[s.index]);v.guide(s.ray);v.ghost(line(s.origin,q,s.ray.type));v.mark(q);v.lengthLabel(s.origin,q);return;}
 if(tool==='divide'&&s.ref){v.highlight(s.ref);const q=snapOnLine(raw,s.ref);v.mark(q);if(s.first){v.svgLine({a:s.first,b:q},v.preview(),'#f59e0b',3);rangeParams(s.ref,s.first,q).forEach(t=>v.mark(lerp(s.ref.a,s.ref.b,t)));}return;}
 if(tool==='bisector'){if(s.points.length>=1)v.guide({a:s.points[0],b:s.points[1]||p});if(s.points.length>=2)v.guide({a:s.points[1],b:s.points[2]||p});if(s.bis){const ray=bisectorRay(s.bis,raw);if(!ray)state.snapTarget=null;if(ray){v.guide(ray);const q=snapOnLine(raw,ray);v.ghost(line(s.bis.origin,q,state.attribute));v.mark(q);v.lengthLabel(s.bis.origin,q);}}else v.mark(p);return;}
 if(s.guide){if(s.ref)v.highlight(s.ref);v.guide(s.guide);const q=snapOnLine(raw,s.guide);v.mark(q);if(s.first){v.ghost(line(s.first,q,state.attribute));v.lengthLabel(s.first,q);}return;}
 if(tool==='perpBisector'&&s.points.length){const l=perpBisector(s.points[0],p,state.attribute);v.guide({a:s.points[0],b:p});if(l)v.guide(l);v.mark(p);return;}
 if(['perpendicular','parallel'].includes(tool)&&s.points.length){const hit=nearestLine(raw,true);if(hit){v.highlight(hit.line);const d=sub(hit.line.b,hit.line.a),l=clip(s.points[0],tool==='perpendicular'?normal(d):d,false,state.attribute);if(l)v.guide(l);}return;}
 if(['perpBisector','perpendicular','parallel'].includes(tool))v.mark(p);
}
export function showPreview(raw){
 previewTool(raw);
 const s=state.pending,tool=state.tool;
 const wantsPoint=tool==='repair'||isMultiTool(tool)||tool==='draw'||tool==='bisector'||tool==='perpBisector'||(ops.includes(tool)&&!!s?.source&&!(tool==='mirror'&&mirrorMode()!=='points')&&!(['copy','move'].includes(tool)&&translationMode()!=='points'))||(tool==='extend'&&!!s?.ray)||(tool==='divide'&&!!s?.ref)||(['parallel','perpendicular'].includes(tool)&&(!s?.points?.length||!!s?.guide));
 if(wantsPoint)v.renderSnapTarget();
 else state.snapTarget=null;
}
// Reuse individual chains during a drag, invalidated on geometry/filter changes.
let rangeChainCache=null;
function rangeHits(a,b){
 // All three attributes selected retains the previous all-lines behavior,
 // including any stored boundary edges. Partial filters are explicit.
 const allowed=effectiveTypes();
 const types=allowed.length===3?null:allowed;
 const key=allowed.join('')+':'+state.chainSameType+':'+state.chainMode;
 if(!rangeChainCache||rangeChainCache.source!==state.lines||rangeChainCache.key!==key){
  rangeChainCache={source:state.lines,key,chains:new Map()};
 }
 const resolveChain=i=>{
  const cache=rangeChainCache.chains;
  if(!cache.has(i)){
   if(cache.size>=64)cache.delete(cache.keys().next().value);
   cache.set(i,chainIndices(state.lines,i,{sameType:state.chainSameType,types,mode:state.chainMode}));
  }
  return cache.get(i);
 };
 return rangeSelectionIndices(state.lines,a,b,{kind:state.rangeHit,types,expand:state.tool==='chain'||state.rangeExpand,sameType:state.chainSameType,resolveChain,spatial:lineIndex(state.lines)});
}
const rangeColors={replace:'#2563eb',add:'#16a34a',subtract:'#d97706'};
export function rangePreview(a,b){
 v.clearPreview();
 const r=rangeBounds(a,b),color=rangeColors[state.rangeMode];
 v.el('rect',{x:r.x0,y:r.y0,width:r.x1-r.x0,height:r.y1-r.y0,fill:color,'fill-opacity':.10,stroke:color,'stroke-dasharray':'5 3','vector-effect':'non-scaling-stroke'},v.preview());
 // One preview path for all affected lines, avoiding a DOM node per crease.
 previewSelectionHits(rangeHits(a,b));
}
function previewSelectionHits(hits){
 const color=rangeColors[state.rangeMode];
 const affected=hits.filter(selectableLine).filter(i=>state.rangeMode==='subtract'?state.selected.has(i):state.rangeMode==='add'?!state.selected.has(i):true);
 let d='';
 for(const i of affected){const l=state.lines[i];d+='M'+l.a.x+' '+l.a.y+'L'+l.b.x+' '+l.b.y+' ';}
 if(d)v.el('path',{d,fill:'none',stroke:color,'stroke-width':3.6,'stroke-dasharray':'5 3','stroke-linecap':'round','vector-effect':'non-scaling-stroke'},v.preview());
}
export function rangeFinish(a,b){
 if(!rangeActive())return;
 if(!effectiveTypes().length){v.clearPreview();status(selectionHint());return;}
 applySelection(rangeHits(a,b),'範囲');
}
function applySelection(hits,description){
 const before=state.selected.size,mode=state.rangeMode;
 state.selected=combineSelection(state.selected,hits.filter(selectableLine),mode);
 // The transform source must be rebuilt from the actual selection, not
 // the cached selection from before the rectangle. Never move geometry here.
 if(state.tool==='move')state.pending=operationSource();
 state.rangeRevision++;
 v.clearPreview();v.renderSelection();v.renderMeasurements();v.renderTransformOptions();
 const n=state.selected.size;
 const message=mode==='add'?'選択追加：'+(n-before)+'本（合計 '+n+'本）':mode==='subtract'?'選択除外：'+(before-n)+'本（合計 '+n+'本）':description==='範囲'?n+'本を範囲選択':description+n+'本選択';
 status(message+(ops.includes(state.tool)?'。'+operationHint():''));

}
export function edit(action){
 if(action==='mergeSelected'){finishMerge(mergeSelectedLines(state.lines,state.selected,{protectedEdges:visibleBoundary()}));return;}
 if(action==='mergeAll'){finishMerge(mergeSelectedLines(state.lines,state.lines.map((_,i)=>i).filter(selectableLine),{protectedEdges:visibleBoundary()}),false,true);return;}
 if(ops.includes(action)){startOperation(action);return;}
 resetPending();
 if(action==='all'||action==='none'){
  state.selected=action==='all'?new Set(state.lines.map((_,i)=>i).filter(selectableLine)):new Set();
  if(state.tool==='move')state.pending=operationSource();
  v.renderSelection();v.renderMeasurements();v.renderTransformOptions();status(state.selected.size+'本を選択');return;
 }
 if(action==='splitAll'){
  const next=splitAtAllIntersections();if(JSON.stringify(next)===JSON.stringify(state.lines)){status('分割・整理できる線分はありません');return;}
  finish(next,[],'全交点分割：'+next.length+'本');return;
 }
 if(action==='clear'){
  if(state.lines.length&&localizedConfirm('すべての折り線を削除しますか？'))finish([],[],'全消去しました');return;
 }
 if(!state.selected.size)return;
 if(action==='deleteSelected'){
  if(!finish(state.lines.filter((_,i)=>!state.selected.has(i)),[],'選択線分を削除しました'))return;
  if(ops.includes(state.tool))completeEdit('選択線分を削除しました');return;
 }
 if(action==='flip'||action==='changeAttribute'){
  const next=state.lines.map((l,i)=>!state.selected.has(i)?l:{...l,type:action==='changeAttribute'?state.attribute:l.type==='M'?'V':l.type==='V'?'M':l.type});
  if(!finish(next,[...state.selected],'線の種類を変更しました'))return;
  if(ops.includes(state.tool))completeEdit('線の種類を変更しました');
 }
}
