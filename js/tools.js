import {state,copy,replaceLines,selectedLines} from './state.js?v=2.5.2';
import * as g from './geometry.js?v=2.5.2';
import {prepareGeometryEdit,prepareOverwrite,samePattern} from './topology.js?v=2.5.2';
import {isMultiTool} from './multidivision.js?v=2.5.2';
import {clickMulti,previewMulti} from './multi-tool.js?v=2.5.2';
import {nearestLine,snapPoint,snapOnLine} from './snap.js?v=2.5.2';
import * as v from './view.js?v=2.5.2';
import {rangeBounds,rangeSelectionIndices,combineSelection} from './range-selection.js?v=2.5.2';
import {attributeIndices,chainIndices} from './line-selection.js?v=2.5.2';
import {$,labels,hints,status,rangeHint,rangeModeLabels,selectionModeTools,creaseTypeLabels} from './ui.js?v=2.5.2';
const {SIZE,EPS,pt,dist,sub,add,mul,dot,normal,lerp,clip,line,inside,sameLine,segments,splitParams,bisector,perpBisector,reflect,rotate,splitAll}=g;
const selectedTools=['select','multi','range'],ops=['copy','move','mirror','rotate'];
const typed=l=>({...l,type:state.attribute});
const promptText=s=>status(s);
function selectionHint(){
 const tool=state.tool;
 if(tool==='range'){
  if(!state.rangeTypes.length)return '対象属性を1つ以上選択してください';
  const details=[state.rangeTypes.length===3?'':state.rangeTypes.map(t=>creaseTypeLabels[t]).join('・'),state.rangeExpand?'連続線分まで':''].filter(Boolean);
  return rangeHint(state.rangeHit,state.rangeMode)+(details.length?'（'+details.join('／')+'）':'');
 }
 if(selectionModeTools.includes(tool))return rangeModeLabels[state.rangeMode]+'：'+hints[tool];
 return hints[tool]||'操作を取り消しました';
}
// Reset only the in-progress operation when starting another tool/edit.
function resetPending(){
 state.pending=null;state.rangeRevision++;v.clearPreview();
 status(selectionHint());
}
// Explicit cancellation also clears every selected crease, measurement, and highlight.
export function cancel(){
 const hadSelection=state.selected.size>0;
 state.selected.clear();state.rangeMode='replace';
 resetPending();v.renderRangeOptions();
 v.renderSelection();v.renderMeasurements();
 if(hadSelection)status('選択を解除しました');
}
export function setTool(tool){
 if(tool!==state.tool||!selectionModeTools.includes(tool))state.rangeMode='replace';
 state.tool=tool;resetPending();v.renderUI();
}
export function setRangeHit(hit){
 if(!['contain','cross'].includes(hit))return;
 state.rangeHit=hit;state.rangeRevision++;v.clearPreview();v.renderRangeOptions();
 if(state.tool==='range')status(selectionHint());
}
export function setRangeTypes(types){
 state.rangeTypes=['M','V','U'].filter(type=>types.includes(type));
 state.rangeRevision++;v.clearPreview();v.renderRangeOptions();
 if(state.tool==='range')status(selectionHint());
}
export function toggleRangeType(type){
 if(!['M','V','U'].includes(type))return;
 setRangeTypes(state.rangeTypes.includes(type)?state.rangeTypes.filter(t=>t!==type):[...state.rangeTypes,type]);
}
export function setRangeExpand(on){
 state.rangeExpand=!!on;state.rangeRevision++;v.clearPreview();v.renderRangeOptions();
 if(state.tool==='range')status(selectionHint());
}
export function setRangeMode(mode){
 if(!['replace','add','subtract'].includes(mode))return;
 state.rangeMode=mode;state.rangeRevision++;v.clearPreview();v.renderRangeOptions();
 if(selectionModeTools.includes(state.tool))status(selectionHint());
}
export function setChainSameType(on){
 state.chainSameType=!!on;state.rangeRevision++;v.clearPreview();v.renderRangeOptions();
 if(state.tool==='chain'||state.tool==='range')status(selectionHint());
}
export function selectByAttribute(type){
 if(state.tool!=='typeSelect'||!['M','V','U'].includes(type))return;
 applySelection(attributeIndices(state.lines,type),creaseTypeLabels[type]+'を');
}
let chainCache=null;
function connectedHits(index){
 if(chainCache?.source===state.lines&&chainCache.index===index&&chainCache.sameType===state.chainSameType)return chainCache.hits;
 const hits=chainIndices(state.lines,index,{sameType:state.chainSameType});
 chainCache={source:state.lines,index,sameType:state.chainSameType,hits};
 return hits;
}
export function setAttribute(type){state.attribute=type;v.renderUI();}
function finish(next,selection=[],msg='作図しました'){replaceLines(next,selection);v.clearPreview();v.render();status(msg);}
// Commit a geometric edit and all its intersection splits as one history step.
function finishGeometry(next,selection=[],msg='作図しました',{overwrite=false}={}){
 const original=new Set(state.lines);
 let changed=next.flatMap((l,i)=>original.has(l)?[]:[i]), overwrittenCount=0;
 const reject=result=>{
  status(result.differentType?'異なる種類の線分と重複するため配置できません':'既存の線分と重複するため配置できません');
  return false;
 };
 if(overwrite){
  const r=prepareOverwrite(next,changed,{selection});
  if(!r.ok)return reject(r);
  next=r.lines;changed=r.changed;selection=r.selection;overwrittenCount=r.overwrittenCount;
 }
 const result=prepareGeometryEdit(next,changed,{autoSplit:state.autoSplit,selection});
 if(!result.ok)return reject(result);
 if(overwrittenCount&&samePattern(state.lines,result.lines)){
  state.pending=null;v.clearPreview();v.render();status('同じ線分のため変更はありません');
  return true;
 }
 finish(result.lines,result.selection,msg+(overwrittenCount?'（重複部分を上書き）':'')+(result.splitCount?'（自動分割：+'+result.splitCount+'本）':''));
 return true;
}
function finishDrawing(next,selection=[],msg='作図しました'){
 return finishGeometry(next,selection,msg,{overwrite:state.overwriteLines});
}
function addOne(l){
 if(!l||dist(l.a,l.b)<EPS){status('異なる点を指定してください');return false;}
 if(!state.overwriteLines&&state.lines.some(x=>sameLine(x,l))){status('同じ位置に線分があります');return false;}
 return finishDrawing([...state.lines,l],[]);
}
function divideAt(s,points){const original=state.lines[s.index];const parts=segments(original,points);if(parts.length<=1){status('分割可能な位置がありません');return;}const next=[...state.lines];next.splice(s.index,1,...parts);finish(next,[],parts.length+'本に分割しました');}
function count(id,min,max,fallback){const n=Math.max(min,Math.min(max,Math.round(Number($(id).value)||fallback)));$(id).value=n;return n;}
function rangeParams(l,a,b){const n=count('divideCount',2,128,3),x=g.param(a,l),y=g.param(b,l);return Array.from({length:n+1},(_,i)=>Math.min(x,y)+Math.abs(y-x)*i/n);}
function newPending(){return state.pending||(state.pending={points:[]});}
function getPoint(raw){return snapPoint(raw);}
function transformed(s,p){if(state.tool==='copy'||state.tool==='move'){if(!s.points.length)return [];const d=sub(p,s.points[0]);return s.source.map(l=>({...l,a:add(l.a,d),b:add(l.b,d)}));}if(state.tool==='mirror'){if(!s.points.length||dist(p,s.points[0])<EPS)return [];return s.source.map(l=>({...l,a:reflect(l.a,s.points[0],p),b:reflect(l.b,s.points[0],p)}));}const n=count('rotationCount',1,36,3),angle=Number($('rotationAngle').value);if(!Number.isFinite(angle)||Math.abs(angle)<EPS)return [];return Array.from({length:n},(_,i)=>s.source.map(l=>({...l,a:rotate(l.a,p,angle*(i+1)),b:rotate(l.b,p,angle*(i+1))}))).flat();}
export function startOperation(tool){if(!state.selected.size){status('線分を選択してください');return;}setTool(tool);state.pending={points:[],indices:[...state.selected],source:copy(selectedLines())};}
function operationClick(raw){const s=state.pending;if(!s?.source){status('線分を選択して編集メニューから開始してください');return;}const p=getPoint(raw);if(state.tool!=='rotate'&&!s.points.length){s.points.push(p);status(state.tool==='mirror'?'対称軸の終点を指定':'配置先の点を指定');return;}const result=transformed(s,p);if(!result.length){status('異なる点・有効な角度を指定してください');return;}if(result.some(l=>!inside(l.a)||!inside(l.b))){status('用紙外には配置できません');return;}const next=state.tool==='move'?state.lines.filter((_,i)=>!s.indices.includes(i)):[...state.lines];const added=[];for(const l of result){const duplicate=next.find(x=>sameLine(x,l));if(duplicate){if(duplicate.type!==l.type||state.tool==='move'){status('既存の線分と重複するため配置できません');return;}continue;}added.push(next.length);next.push(line(l.a,l.b,l.type));}if(!added.length&&state.tool!=='move'){status('新しい線分がありません');return;}if(finishGeometry(next,added,added.length+'本を配置しました')){state.tool='multi';v.renderUI();}}
export function click(raw){
 try{commitClick(raw);}finally{v.renderConstructionPoints();v.renderMultiGuides();}
}
function commitClick(raw){const tool=state.tool;if(tool==='pan'||tool==='range')return;
 if(tool==='typeSelect'){
  const hit=nearestLine(raw);
  if(hit)selectByAttribute(hit.line.type);else status(selectionHint());
  return;
 }
 if(tool==='chain'){
  const hit=nearestLine(raw);
  applySelection(hit?connectedHits(hit.index):[],'連続線分を');return;
 }
 if(selectedTools.includes(tool)){const hit=nearestLine(raw);if(tool==='select')state.selected.clear();if(hit){if(tool==='multi'&&state.selected.has(hit.index))state.selected.delete(hit.index);else state.selected.add(hit.index);}v.renderSelection();v.renderMeasurements();status(state.selected.size+'本を選択');return;}if(tool==='delete'){const hit=nearestLine(raw);if(hit)finish(state.lines.filter((_,i)=>i!==hit.index),[],'線分を削除しました');return;}if(!inside(raw))return;if(isMultiTool(tool)){clickMulti(raw,finishDrawing);return;}if(ops.includes(tool)){operationClick(raw);return;}const s=newPending(),p=getPoint(raw);
 if(tool==='draw'){if(!s.points.length){s.points.push(p);status('終点を指定');}else addOne(line(s.points[0],p,state.attribute));return;}
 if(tool==='extend'){if(!s.ray){const hit=nearestLine(raw);if(!hit){status('線分を選択してください');return;}const l=hit.line,fromA=dist(raw,l.a)<dist(raw,l.b),origin=fromA?l.a:l.b,other=fromA?l.b:l.a,ray=clip(origin,sub(origin,other),true,l.type);if(!ray){status('この方向には延長できません');return;}Object.assign(s,{ray,index:hit.index,fromA,origin});status('延長先を指定');return;}const q=snapOnLine(raw,s.ray);if(dist(q,s.origin)<EPS){status('延長先を指定してください');return;}const old=state.lines[s.index],l=s.fromA?line(q,old.b,old.type):line(old.a,q,old.type);if(!state.overwriteLines&&state.lines.some((x,i)=>i!==s.index&&sameLine(x,l))){status('同じ位置に線分があります');return;}const next=[...state.lines];next[s.index]=l;finishDrawing(next,[],'指定位置まで延長しました');return;}
 if(tool==='divide'){if(!s.ref){const hit=nearestLine(raw);if(!hit){status('基準線分を選択');return;}Object.assign(s,{ref:hit.line,index:hit.index});status('等分範囲の開始点を指定');return;}const q=snapOnLine(raw,s.ref);if(!s.first){s.first=q;status('等分範囲の終了点を指定');return;}if(dist(s.first,q)<EPS){status('異なる点を指定');return;}divideAt(s,rangeParams(s.ref,s.first,q));return;}
 if(tool==='ratio'||tool==='split'){const hit=nearestLine(raw);if(!hit){status('線分を選択してください');return;}s.index=hit.index;if(tool==='split'){divideAt(s,splitParams(hit.line,state.lines,hit.index));return;}const a=Number($('ratioA').value),b=Number($('ratioB').value);if(!(a>0&&b>0&&Number.isFinite(a+b))){status('正の比率を指定してください');return;}let t=a/(a+b);if(dist(raw,hit.line.b)<dist(raw,hit.line.a))t=1-t;divideAt(s,[t]);return;}
 if(tool==='bisector'){if(s.bis){const ray=bisectorRay(s.bis,raw);if(!ray){status('用紙内の方向を指定');return;}const q=snapOnLine(raw,ray);addOne(line(s.bis.origin,q,state.attribute));return;}if(s.points.length&&dist(p,s.points.at(-1))<EPS){status('異なる点を指定');return;}s.points.push(p);if(s.points.length<3){status(s.points.length===1?'角の頂点を指定':'3点目を指定');return;}s.bis=bisector(...s.points);if(!s.bis){resetPending();status('作図できない角です。3点を指定し直してください');return;}status(s.bis.straight?'垂線の方向と終点を指定':'二等分線の終点を指定');return;}
 if(['perpBisector','perpendicular','parallel'].includes(tool)){if(s.guide){const q=snapOnLine(raw,s.guide);if(!s.first){s.first=q;status('作図範囲の終点を指定');return;}addOne(line(s.first,q,state.attribute));return;}if(!s.points.length){s.points.push(p);status(tool==='perpBisector'?'2点目を指定':'基準となる線分を選択');return;}if(tool==='perpBisector'){s.guide=perpBisector(s.points[0],p,state.attribute);if(!s.guide){status('異なる2点を指定');return;}s.points.push(p);}else{const hit=nearestLine(raw,true);if(!hit){status('基準線分を選択してください');return;}s.ref=hit.line;const d=sub(hit.line.b,hit.line.a);s.guide=clip(s.points[0],tool==='perpendicular'?normal(d):d,false,state.attribute);if(!s.guide){status('作図できません');return;}}status('作図範囲の始点を指定');return;}
}
function bisectorRay(b,raw){let d=b.dir;if(b.straight&&dot(sub(raw,b.origin),d)<0)d=mul(d,-1);return clip(b.origin,d,true,state.attribute);}
function previewTool(raw){v.clearPreview();const tool=state.tool,s=state.pending||{points:[]};if(!inside(raw)&&tool!=='range')return;if(isMultiTool(tool)){previewMulti(raw);return;}
 if(tool==='typeSelect'||tool==='chain'){
  const hit=nearestLine(raw);
  if(hit)previewSelectionHits(tool==='typeSelect'?attributeIndices(state.lines,hit.line.type):connectedHits(hit.index));
  return;
 }
 if(['select','multi','delete','extend','divide','ratio','split'].includes(tool)&&!s.ray&&!s.ref){const hit=nearestLine(raw);if(hit){v.highlight(hit.line);if(tool==='extend')v.mark(dist(raw,hit.line.a)<dist(raw,hit.line.b)?hit.line.a:hit.line.b,'#ff9900');if(tool==='split')splitParams(hit.line,state.lines,hit.index).forEach(t=>v.mark(lerp(hit.line.a,hit.line.b,t)));if(tool==='ratio'){const a=Number($('ratioA').value),b=Number($('ratioB').value);if(a>0&&b>0&&Number.isFinite(a+b)){let t=a/(a+b);if(dist(raw,hit.line.b)<dist(raw,hit.line.a))t=1-t;v.mark(lerp(hit.line.a,hit.line.b,t));}}}}
 if(tool==='pan'||tool==='range'||selectedTools.includes(tool)||tool==='delete')return;
 const p=getPoint(raw);
 if(ops.includes(tool)){if(!s.source)return;if(tool==='mirror'&&s.points[0])v.guide({a:s.points[0],b:p});for(const l of transformed(s,p))v.svgLine(l,v.preview(),inside(l.a)&&inside(l.b)?v.colors[l.type]:'#f59e0b',2,'5 3');v.mark(p);return;}
 if(tool==='draw'){v.mark(p);if(s.points.length){v.ghost(line(s.points[0],p,state.attribute));v.lengthLabel(s.points[0],p);}return;}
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
 const wantsPoint=isMultiTool(tool)||tool==='draw'||tool==='bisector'||tool==='perpBisector'||(ops.includes(tool)&&!!s?.source)||(tool==='extend'&&!!s?.ray)||(tool==='divide'&&!!s?.ref)||(['parallel','perpendicular'].includes(tool)&&(!s?.points?.length||!!s?.guide));
 if(wantsPoint)v.renderSnapTarget();
 else state.snapTarget=null;
}
// Reuse individual chains during a drag, invalidated on geometry/filter changes.
let rangeChainCache=null;
function rangeHits(a,b){
 // All three attributes selected retains the previous all-lines behavior,
 // including any stored boundary edges. Partial filters are explicit.
 const types=state.rangeTypes.length===3?null:state.rangeTypes;
 const key=state.rangeTypes.join('')+':'+state.chainSameType;
 if(!rangeChainCache||rangeChainCache.source!==state.lines||rangeChainCache.key!==key){
  rangeChainCache={source:state.lines,key,chains:new Map()};
 }
 const resolveChain=i=>{
  const cache=rangeChainCache.chains;
  if(!cache.has(i)){
   if(cache.size>=64)cache.delete(cache.keys().next().value);
   cache.set(i,chainIndices(state.lines,i,{sameType:state.chainSameType,types}));
  }
  return cache.get(i);
 };
 return rangeSelectionIndices(state.lines,a,b,{kind:state.rangeHit,types,expand:state.rangeExpand,sameType:state.chainSameType,resolveChain});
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
 const affected=hits.filter(i=>state.rangeMode==='subtract'?state.selected.has(i):state.rangeMode==='add'?!state.selected.has(i):true);
 let d='';
 for(const i of affected){const l=state.lines[i];d+='M'+l.a.x+' '+l.a.y+'L'+l.b.x+' '+l.b.y+' ';}
 if(d)v.el('path',{d,fill:'none',stroke:color,'stroke-width':3.6,'stroke-dasharray':'5 3','stroke-linecap':'round','vector-effect':'non-scaling-stroke'},v.preview());
}
export function rangeFinish(a,b){
 if(!state.rangeTypes.length){v.clearPreview();status(selectionHint());return;}
 applySelection(rangeHits(a,b),'範囲');
}
function applySelection(hits,description){
 const before=state.selected.size,mode=state.rangeMode;
 state.selected=combineSelection(state.selected,hits,mode);
 state.rangeRevision++;
 v.clearPreview();v.renderSelection();v.renderMeasurements();
 const n=state.selected.size;
 status(mode==='add'?'選択追加：'+(n-before)+'本（合計 '+n+'本）':mode==='subtract'?'選択除外：'+(before-n)+'本（合計 '+n+'本）':description==='範囲'?n+'本を範囲選択':description+n+'本選択');
}
export function edit(action){if(ops.includes(action)){startOperation(action);return;}resetPending();if(action==='all'||action==='none'){state.selected=action==='all'?new Set(state.lines.map((_,i)=>i)):new Set();v.renderSelection();v.renderMeasurements();status(state.selected.size+'本を選択');return;}if(action==='splitAll'){const next=splitAll(state.lines);if(JSON.stringify(next)===JSON.stringify(state.lines)){status('分割・整理できる線分はありません');return;}finish(next,[],'全交点分割：'+next.length+'本');return;}if(action==='clear'){if(state.lines.length&&confirm('すべての折り線を削除しますか？'))finish([],[],'全消去しました');return;}if(!state.selected.size)return;if(action==='deleteSelected'){finish(state.lines.filter((_,i)=>!state.selected.has(i)),[],'選択線分を削除しました');return;}if(action==='flip'||action==='changeAttribute'){const next=state.lines.map((l,i)=>!state.selected.has(i)?l:{...l,type:action==='changeAttribute'?state.attribute:l.type==='M'?'V':l.type==='V'?'M':l.type});finish(next,[...state.selected],'線の種類を変更しました');}}
