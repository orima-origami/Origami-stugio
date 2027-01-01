import {combinedRepairMarks,REPAIR_WIDTH,repairSegments,repairDisplaySegments,geometryRepair,REPAIR_OPTION_DEFAULTS} from './repair.js?v=2.9.8';
import {analysisIssues,analysisRows} from './analysis.js?v=2.9.8';
import {setText,setLiteralText,tr} from './i18n.js?v=2.9.8';
import {loupeLayout} from './workspace-ui.js?v=2.9.8';
import {EDIT_TOOLS} from './edit-transform.js?v=2.9.8';
import {state,selectedLines,currentGridDomains,refreshAnalysis,visibleLines,visiblePoint,paperEditable,canChangeLines,displayedRepairPlan} from './state.js?v=2.9.8';
import {SIZE,EPS,pt,clamp,dist,bound,paperBounds,paperCenter,contentBounds,workPaper,inside} from './geometry.js?v=2.9.8';
import {measureRows,dimensionData,format,exact} from './measure.js?v=2.9.8';
import {$,labels,rangeSelectionActive,editSourceSelecting,longPressCopy,isPaperTool,paperListOpen} from './ui.js?v=2.9.8';
import {vertexData} from './snap.js?v=2.9.8';
import {confirmedPoints,numberedPoints} from './construction.js?v=2.9.8';
import {isMultiTool,partsKey,at,generateMultiLines} from './multidivision.js?v=2.9.8';
import {transformPiece,pieceEdge,matchingFactor} from './paper-ops.js?v=2.9.8';
import {paperDimensions as measurePaper} from './paper-settings.js?v=2.9.8';
import {gridLines,gridDomainsFor,MAX_GRID_DIVISION} from './paper-grid.js?v=2.9.8';
export const colors={M:'#e53935',V:'#2563eb',U:'#92979e',B:'#222'};
const ns='http://www.w3.org/2000/svg';
export function el(tag,attrs,parent){const node=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);parent?.appendChild(node);return node;}
export function svgLine(l,parent,color=colors[l.type],width=1.7,dash=''){return el('line',{x1:l.a.x,y1:l.a.y,x2:l.b.x,y2:l.b.y,stroke:color||'#888','stroke-width':width,'stroke-dasharray':dash,'vector-effect':'non-scaling-stroke','stroke-linecap':'round'},parent);}
export function dot(p,parent,color='#16b866',r=4){el('circle',{cx:p.x,cy:p.y,r:r/state.zoom,fill:color,stroke:'#fff','stroke-width':1,'vector-effect':'non-scaling-stroke'},parent);}
export const preview=()=>$('preview');
// A separate SVG layer keeps accepted points visible even when the cursor
// leaves, a pinch clears the preview, or a pen/finger is released.
let lastConstructionLayer=null,lastConstructionKey=null;
export function renderConstructionPoints(pending=state.pending){
 const group=$('constructionPoints');
 if(!group)return; // During a staged update, old HTML has no new layer.
 const points=(state.showConstructionPoints||state.tool==='repair')?confirmedPoints(state.tool,pending,workPaper(state.allowOutside)):[];
 const key=JSON.stringify([state.zoom,state.tool,points]);
 if(group===lastConstructionLayer&&key===lastConstructionKey)return;
 lastConstructionLayer=group;lastConstructionKey=key;
 group.replaceChildren();
 const z=Math.max(state.zoom,1e-9);
 for(const {point,number,label} of numberedPoints(points,z,workPaper(state.allowOutside))){
  const marker=el('g',{'data-confirmed-point':number},group);
  const end=state.tool==='perpMulti'&&number===4;
  const base=state.tool==='perpMulti'&&number<=2;
  dot(point,marker,base?'#7c3aed':end?'#2563eb':'#f59e0b',5);
  el('text',{x:label.x,y:label.y,fill:base?'#6d28d9':end?'#1d4ed8':'#a04b00','font-size':12/z,'font-weight':750,'text-anchor':'middle','dominant-baseline':'middle','paint-order':'stroke',stroke:'#fff','stroke-width':3/z,'stroke-linejoin':'round'},marker).textContent=String(number);
 }
}
// Independent, persistent layer: never commit or erase candidates during hover.
const repairHints={
 inactive:'交点・端点を指定してください',
 ready:'候補線または終点の丸印をタップして確定。半透明の破線は山谷反転案。',
 group:'複数の候補線を一組として表示しています。候補線のタップまたは確定ボタンですべて適用します。',
 partial:'前川定理のみを解消する山谷反転案です。川崎定理の違反は残ります。候補線または終点の丸印をタップして確定。',
 needsGeometry:'山谷反転だけでは川崎定理を解消できません。折り線の追加・角度変更などが必要です。',
 notVertex:'この始点は判定対象の頂点ではありません。',
 valid:'この頂点は両定理を満たしています。',
 conflict:'山谷の重複を解消してから候補を確認してください。',
 protected:'この用紙では候補を確定できません。',
 disabled:'探索対象を1つ以上有効にしてください。',
 noSingle:'現在の探索範囲で解消できる候補はありません。'
};
let repairRenderCache=null,impactRenderCache=null;
export function renderRepairImpact(plan=displayedRepairPlan(),candidate=null){
 const layer=$('repairImpact'),hint=$('repairImpactHint');
 if(impactRenderCache?.layer===layer&&impactRenderCache.plan===plan&&impactRenderCache.zoom===state.zoom&&impactRenderCache.candidate===candidate)return;
 impactRenderCache={layer,plan,zoom:state.zoom,candidate};
 const marks=combinedRepairMarks(candidate?[candidate]:plan.candidates);
 if(hint){
  hint.hidden=!plan.candidates.length;
  if(!hint.hidden)setText(hint,marks.length?'半透明の橙・紫の丸：候補確定後に新たに発生する定理違反。':'新たな定理違反の予測：なし（局所判定）');
 }
 if(!layer)return;
 layer.replaceChildren();
 const z=Math.max(state.zoom,1e-9);
 for(const m of marks)el('circle',{cx:m.x,cy:m.y,r:(m.mode==='K'?12:8)/z,stroke:m.mode==='M'?'#ff6600':'#9c36e0','stroke-width':2.5,fill:'none','vector-effect':'non-scaling-stroke',opacity:.52,'data-repair-theorem':m.mode},layer);
}
export function renderRepairGuides(){
 const layer=$('repairGuides'),hint=$('repairHint');
 const active=state.repairSuggestions&&['repair','draw'].includes(state.tool),plan=displayedRepairPlan();
 for(const b of document.querySelectorAll('[data-action="repairSuggestions"]')){
  b.classList.toggle('active',state.repairSuggestions);b.setAttribute('aria-pressed',String(state.repairSuggestions));
 }
 if($('repairSearchOptions'))$('repairSearchOptions').hidden=!active;
 for(const key of Object.keys(REPAIR_OPTION_DEFAULTS))if($(key))$(key).checked=state[key];
 if($('repairOverwriteNote'))$('repairOverwriteNote').hidden=!(state.repairFlip&&!state.overwriteLines);
 if(hint){
  hint.hidden=!active;
  if(active)setText(hint,plan.candidates.some(geometryRepair)?
   '灰色の破線と×印は削除・角度変更前の線。候補のタップまたは確定ボタンで適用します。':
   repairHints[plan.reason]||repairHints.inactive);
 }
 const width=REPAIR_WIDTH,nav=$('repairChoicePanel'),grouped=Number.isInteger(plan.total);
 // A v2.9.5 HTML page may be cached during a staged deployment.
 if($('repairOptions'))$('repairOptions').hidden=true;
 if(nav){
  nav.hidden=!active||!grouped;
  if(grouped){
   setText($('repairChoicePosition'),(plan.index+1)+' / '+plan.total);
   const segments=repairSegments(plan.candidates[0]);
   setText($('repairChoiceCount'),String(segments.length));
   if($('repairChoiceBreakdown')){
    const adds=segments.filter(l=>l.kind==='add').length,flips=segments.filter(l=>l.kind==='flip').length;
    const deletes=segments.filter(l=>l.kind==='delete').length,angles=segments.filter(l=>l.kind==='angle').length;
    $('repairChoiceBreakdown').hidden=false;
    const parts=['追加 '+adds+'本 ／ 山谷反転 '+flips+'本'];
    if(deletes||angles)parts.push('削除 '+deletes+'本 ／ 角度変更 '+angles+'本');
    setText($('repairChoiceBreakdown'),parts.join('\n'));
   }
   $('repairPrevious').disabled=plan.index===0;
   $('repairNext').disabled=plan.index===plan.total-1;
  }
 }
 renderRepairImpact(plan);
 if(!layer)return;
 if(repairRenderCache?.layer===layer&&repairRenderCache.plan===plan&&repairRenderCache.zoom===state.zoom&&repairRenderCache.width===width)return;
 repairRenderCache={layer,plan,zoom:state.zoom,width};layer.replaceChildren();
 // White backing only on the dashes: keep the old fold visible in the
 // gaps while retaining the true colour of the proposed new attribute.
 const strokes=plan.candidates.flatMap(c=>repairDisplaySegments(c).map(l=>({...l,partial:!!c.partial})));
 const removed=l=>l.kind==='delete'||l.kind==='angle-old';
 for(const l of strokes)if(l.kind==='flip'||removed(l)){
  const backing=svgLine(l,layer,'#fff',width+2,removed(l)?'':'10 6');
  backing.setAttribute('opacity',.88);backing.setAttribute('data-repair-underlay',l.kind);
 }
 for(const l of strokes){
  const node=svgLine(l,layer,removed(l)?'#64748b':colors[l.type],width,removed(l)?'5 5':l.kind==='flip'?'10 6':'');
  node.setAttribute('opacity',removed(l)?0.8:0.52);node.setAttribute('data-repair-kind',l.kind);node.setAttribute('data-repair-type',l.type);
  node.setAttribute('data-repair-partial',String(!!l.partial));
 }
 const z=Math.max(state.zoom,1e-9);
 for(const l of strokes){
  if(removed(l)){
   const x=(l.a.x+l.b.x)/2,y=(l.a.y+l.b.y)/2,r=6/z;
   el('path',{d:'M'+(x-r)+' '+(y-r)+'L'+(x+r)+' '+(y+r)+'M'+(x+r)+' '+(y-r)+'L'+(x-r)+' '+(y+r),stroke:'#fff','stroke-width':5,'vector-effect':'non-scaling-stroke',fill:'none'},layer);
   el('path',{d:'M'+(x-r)+' '+(y-r)+'L'+(x+r)+' '+(y+r)+'M'+(x+r)+' '+(y-r)+'L'+(x-r)+' '+(y+r),stroke:'#475569','stroke-width':2.5,'vector-effect':'non-scaling-stroke',fill:'none','data-repair-remove':l.kind},layer);
  }else el('circle',{cx:l.b.x,cy:l.b.y,r:5/z,fill:'#fff',stroke:colors[l.type],'stroke-width':2,'vector-effect':'non-scaling-stroke',opacity:.85,'data-repair-end':l.kind},layer);
 }
}
// Persistent guides, provisional crease segments and draggable endpoints.
// An override draws a drag candidate without touching the pending operation.
let lastMultiLayer=null,lastMultiSets=null,lastMultiKey=null;
export function renderMultiGuides(draft=state.pending){
 const group=$('multiGuides');
 if(!group)return;
 const pending=isMultiTool(state.tool)?draft:null;
 const sets=pending?.multiSets||null,start=pending?.multiStart??null,end=pending?.multiEnd??null;
 const ready=state.tool==='perpMulti'&&Number.isFinite(start)&&Number.isFinite(end);
 const apply=$('applyMultiRange');
 if(apply){apply.hidden=!ready;apply.disabled=!ready||Math.abs(start-end)<=EPS||draft!==state.pending;}
 const bases=state.tool==='perpMulti'?(pending?.points||[]):[];
 const key=JSON.stringify([state.tool,state.zoom,state.grid,start,end,state.attribute,state.alternateFolds,bases]);
 if(group===lastMultiLayer&&sets===lastMultiSets&&key===lastMultiKey)return;
 lastMultiLayer=group;lastMultiSets=sets;lastMultiKey=key;
 group.replaceChildren();
 if(bases.length===2)svgLine({a:bases[0],b:bases[1]},group,'#7c3aed',1.4,'3 5');
 for(const set of sets||[]){
  for(const g of set.guides)svgLine(g.line,group,'#8c9197',1,'5 4');
  if(set.kind!=='perp')continue;
  for(const l of generateMultiLines(set,start,end,state.attribute,state.alternateFolds))
   svgLine(l,group,colors[l.type],2.4,'5 3');
  const gs=set.guides;
  for(const [offset,color,kind] of [[start,'#d97706','start'],[end,'#2563eb','end']]){
   if(!Number.isFinite(offset))continue;
   svgLine({a:at(gs[0],offset),b:at(gs.at(-1),offset)},group,color,1.5,'4 3');
   for(const guide of gs){
    const p=at(guide,offset);
    el('circle',{cx:p.x,cy:p.y,r:7/state.zoom,fill:'#fff',stroke:color,'stroke-width':2.5,'vector-effect':'non-scaling-stroke','data-range-handle':kind},group);
   }
  }
  if(ready&&Math.abs(start-end)>EPS){
   const guide=gs[0],a=at(guide,start),b=at(guide,end);
   label(pt((a.x+b.x)/2+10/state.zoom,(a.y+b.y)/2-15/state.zoom),format(dist(a,b)*state.grid/SIZE,4)+' grid','#168b55',group);
  }
 }
 // Keep the base handles visible even when numbered markers are hidden.
 bases.forEach((p,i)=>el('circle',{cx:p.x,cy:p.y,r:8/state.zoom,fill:'#fff',stroke:'#7c3aed','stroke-width':2.5,'vector-effect':'non-scaling-stroke','data-base-handle':String(i+1)},group));
}
export function renderMultiOptions(){
 const options=$('multiDivisionOptions');
 if(!options)return;
 const active=isMultiTool(state.tool);
 options.hidden=!active;
 if(!active)return;
 $('multiDivideCount').value=state[partsKey(state.tool)];
 $('alternateFolds').checked=state.alternateFolds;
 $('alternateFolds').disabled=!['M','V'].includes(state.attribute);
}
export function clearPreview(restorePersistent=true){hideLoupe();preview().replaceChildren();if($('placementStatus'))setText($('placementStatus'),'');state.snapTarget=null;setText($('snapStatus'),'');if(restorePersistent){renderConstructionPoints();renderMultiGuides();renderRepairGuides();}}
const snapLabels={endpoint:'端点',intersection:'交点','boundary-intersection':'用紙の辺との交点',corner:'用紙の角','grid-line':'グリッドとの交点',grid:'格子点','grid-step':'グリッド単位の移動',line:'線分上',guide:'作図ガイド上',angle:'角度吸着',repair:'違反解消案'};
export function hideLoupe(){const lens=$('dragLoupe');if(lens)lens.hidden=true;}
export function renderLoupe(p){
 const lens=$('dragLoupe'),scene=$('loupeScene');
 if(!lens||!scene||!state.showLoupe){hideLoupe();return;}
 const {width,height}=$('canvas').getBoundingClientRect(),layout=loupeLayout(p,width,height,state.loupeZoom);
 if(!layout){hideLoupe();return;}
 const {x,y,size,viewBox}=layout;
 lens.setAttribute('style','left:'+x+'px;top:'+y+'px;width:'+size+'px;height:'+size+'px');
 scene.setAttribute('viewBox',viewBox);
 const target=state.snap&&state.showSnapTarget?state.snapTarget:null;
 setText($('loupeLabel'),state.loupeZoom+'×'+(target&&snapLabels[target.kind]?' · '+snapLabels[target.kind]:''));
 lens.hidden=false;
}
export function renderSnapTarget(){
  const target=state.snapTarget;
  if(!state.snap||!target||target.kind==='free'){ setText($('snapStatus'),'');return; }
  setText($('snapStatus'),(snapLabels[target.kind]||'')+(Number.isFinite(target.angle)?' '+target.angle+'°':''));
  if(!state.showSnapTarget)return;
  const p=target.p,r=8/state.zoom,grid=['grid','grid-line','grid-step'].includes(target.kind),guide=['guide','angle'].includes(target.kind);
  const color=grid?'#2563eb':guide?'#a855f7':'#008ba5';
  const group=el('g',{'data-snap-kind':target.kind,'pointer-events':'none'},preview());
  if(target.targetLine)svgLine(target.targetLine,group,color,2.7,'4 3');
  const shape={fill:'none',stroke:color,'stroke-width':2,'vector-effect':'non-scaling-stroke'};
  if(grid)el('rect',{x:p.x-r,y:p.y-r,width:2*r,height:2*r,rx:1/state.zoom,...shape},group);
  else el('circle',{cx:p.x,cy:p.y,r,...shape},group);
  el('path',{d:'M'+(p.x-r/2)+' '+p.y+'h'+r+'M'+p.x+' '+(p.y-r/2)+'v'+r,...shape},group);
}
let lastVertexSource=null,lastVertexZoom=null,lastVertexVisibility=null,lastVertexPaper=null,lastVertexSettings=null;
export function renderVertices(){
  if(lastVertexSource===state.lines&&lastVertexZoom===state.zoom&&lastVertexVisibility===state.showVertices&&lastVertexPaper===state.papers&&lastVertexSettings===state.paperSettings)return;
  lastVertexSource=state.lines;lastVertexZoom=state.zoom;lastVertexVisibility=state.showVertices;lastVertexPaper=state.papers;lastVertexSettings=state.paperSettings;
  const group=$('vertices');group.replaceChildren();$('vertexLegend').hidden=!state.showVertices;
  if(!state.showVertices)return;
  // One path per category instead of thousands of individual DOM nodes.
  const r=2.5/state.zoom;
  const paths={point:[],cross:[]};
  for(const v of vertexData()){
    const {x,y}=v.p,k=['intersection','boundary-intersection'].includes(v.kind)?'cross':'point';
    paths[k].push('M'+(x-r)+' '+y+'a'+r+' '+r+' 0 1 0 '+2*r+' 0a'+r+' '+r+' 0 1 0 '+(-2*r)+' 0');
  }
  el('path',{d:paths.point.join(' '),fill:'#364455',stroke:'#fff','stroke-width':.6,'vector-effect':'non-scaling-stroke'},group);
  el('path',{d:paths.cross.join(' '),fill:'#fff',stroke:'#cf8b20','stroke-width':1.4,'vector-effect':'non-scaling-stroke'},group);
}
export const guide=l=>svgLine(l,preview(),'#8c9197',1.3,'5 4');
export const highlight=l=>svgLine(l,preview(),'#16b866',3);
export const ghost=l=>svgLine(l,preview(),colors[l.type],2.4,'5 3');
export const mark=(p,color)=>dot(p,preview(),color);
function label(p,text,color,parent){const area=state.allowOutside?workPaper(true):state.paper,b=paperBounds(area),margin=Math.min(20/state.zoom,(b.x1-b.x0)/2,(b.y1-b.y0)/2),{x,y}=bound(pt(clamp(p.x,b.x0+margin,b.x1-margin),clamp(p.y,b.y0+margin,b.y1-margin)),area);el('text',{x,y,fill:color,'font-size':12/state.zoom,'font-weight':650,'text-anchor':'middle','dominant-baseline':'middle','paint-order':'stroke',stroke:'#fff','stroke-width':3/state.zoom,'stroke-linejoin':'round'},parent).textContent=text;}
export function lengthLabel(a,b){label(pt((a.x+b.x)/2+10/state.zoom,(a.y+b.y)/2-15/state.zoom),format(dist(a,b)*state.grid/SIZE,4)+' grid','#168b55',preview());}
export const paperPoints=paper=>paper.map(p=>p.x+','+p.y).join(' ');
let renderedPaper=null,renderedLines=null,renderedSettings=null,renderedGrids=null;
export function renderPaper(){
 if(renderedPaper===state.papers&&renderedLines===state.lines&&renderedSettings===state.paperSettings&&renderedGrids===state.paperGrids)return;
 const changed=renderedPaper!==state.papers||renderedSettings!==state.paperSettings||renderedGrids!==state.paperGrids;renderedPaper=state.papers;renderedLines=state.lines;renderedSettings=state.paperSettings;renderedGrids=state.paperGrids;
 if(changed){
 const points=paperPoints(state.papers[0]);
 $('paper').setAttribute('points',points);$('paper').setAttribute('display',state.paperSettings[0].visible?'':'none');
 if($('paperOutline')){$('paperOutline').setAttribute('points',points);$('paperOutline').setAttribute('display',state.paperSettings[0].visible?'':'none');$('paperOutline').setAttribute('stroke-dasharray',state.paperSettings[0].locked?'5 3':'');}
 const fills=$('otherPapers'),outlines=$('otherOutlines');
 fills?.replaceChildren();outlines?.replaceChildren();
 for(let i=1;i<state.papers.length;i++){
  const paper=state.papers[i];if(!state.paperSettings[i].visible)continue;
  el('polygon',{points:paperPoints(paper),fill:'#fff'},fills);
  el('polygon',{points:paperPoints(paper),fill:'none',stroke:'#222','stroke-width':1.3,'stroke-dasharray':state.paperSettings[i].locked?'5 3':'','vector-effect':'non-scaling-stroke'},outlines);
 }
 drawGrid();
 }
 // Preserve coordinates and zoom through edge/vertex edits. The percent
 // indicator is always relative to fitting the CURRENT sheet bounds.
 const r=$('canvas').getBoundingClientRect(),b=contentBounds(state.lines);
 if(r.width&&r.height){state.baseZoom=Math.min(r.width/(b.x1-b.x0),r.height/(b.y1-b.y0))*.9;setText($('zoomLabel'),Math.round(state.zoom/state.baseZoom*100)+'%');}
}
function drawGridPath(domains,parent,attrs={}){
 let d='';
 const n=x=>Math.round(x*1e8)/1e8;
 for(const l of gridLines(domains,state.grid))d+='M'+n(l.a.x)+' '+n(l.a.y)+'L'+n(l.b.x)+' '+n(l.b.y)+' ';
 if(d)el('path',{d,stroke:'#dcdfe3','stroke-width':.65,'vector-effect':'non-scaling-stroke',fill:'none',...attrs},parent);
}
let gridRenderCache=null;
export function drawGrid(){
 const group=$('grid'),domains=currentGridDomains(true);
 if(gridRenderCache?.group===group&&gridRenderCache.domains===domains&&gridRenderCache.division===state.grid&&gridRenderCache.visible===state.showGrid)return;
 gridRenderCache={group,domains,division:state.grid,visible:state.showGrid};
 // Recreate the visible grid from the complete current geometry. Safari
 // can partially repaint one large SVG path after hiding/showing it.
 // Ordinary grids use separate native lines; exceptionally large grids
 // retain small path batches rather than creating thousands of DOM nodes.
 group.replaceChildren();
 group.setAttribute('display',state.showGrid?'inline':'none');
 if(!state.showGrid)return;
 const attrs={stroke:'#dcdfe3','stroke-width':.65,'vector-effect':'non-scaling-stroke',fill:'none'};
 const n=x=>Math.round(x*1e8)/1e8;
 let count=0,parts=[];
 const flush=()=>{if(parts.length)el('path',{...attrs,d:parts.join(' ')},group);parts=[];};
 for(const l of gridLines(domains,state.grid)){
  if(count++<2*(MAX_GRID_DIVISION+1))el('line',{...attrs,x1:n(l.a.x),y1:n(l.a.y),x2:n(l.b.x),y2:n(l.b.y)},group);
  else{parts.push('M'+n(l.a.x)+' '+n(l.a.y)+'L'+n(l.b.x)+' '+n(l.b.y));if(parts.length>=64)flush();}
 }
 flush();
}
export function previewPaperGrid(paper,regions,parent=preview()){
 if(state.showGrid&&state.gridMode==='paper'&&paper&&regions)
  drawGridPath(gridDomainsFor([paper],[regions],state.gridExtended),parent,{stroke:'#7c3aed','stroke-width':1,'stroke-opacity':.6,'stroke-dasharray':'3 3','data-paper-grid-preview':'true'});
}
let optionsPaper=null,optionsGrid=null,optionsTool=null;
export function renderPaperChooser(){
 const select=$('paperChooser');if(!select)return;
 if(select.children.length!==state.papers.length){
  select.replaceChildren();
  state.papers.forEach((_,i)=>{const option=document.createElement('option');option.value=String(i);setText(option,'用紙 '+(i+1)+' / '+state.papers.length);select.appendChild(option);});
 }
 state.papers.forEach((_,i)=>{const f=state.paperSettings[i];setText(select.children[i],'用紙 '+(i+1)+' / '+state.papers.length+(!f.visible?'（非表示）':f.locked?'（ロック）':''));});
 select.value=String(state.activePaperIndex);
 if($('paperVisible'))$('paperVisible').checked=state.paperSettings[state.activePaperIndex].visible;
 if($('paperLocked'))$('paperLocked').checked=state.paperSettings[state.activePaperIndex].locked;
}
export function renderPaperOptions(force=false){
 renderPaperChooser();
 const box=$('paperOptions');if(!box)return;
 const active=isPaperTool(state.tool);box.hidden=!active;
 if(!active){optionsTool=null;return;}
 $('paperRectOptions').hidden=state.tool!=='paperRect';
 const b=paperBounds(state.paper),k=state.grid/SIZE;
 if($('unifyPaperGrid')){
  const set=state.paperGrids[state.activePaperIndex];
  $('unifyPaperGrid').hidden=state.gridMode!=='paper'||(set.length===1&&!set[0].mask);
 }
 if($('paperPieceCount'))setText($('paperPieceCount'),'用紙 '+(state.activePaperIndex+1)+' / '+state.papers.length+' 枚');
 if($('paperShapeOptions'))$('paperShapeOptions').hidden=!['paperEdge','paperVertex'].includes(state.tool);
 if($('preservePaperShape'))$('preservePaperShape').checked=state.preservePaperShape;
 if($('paperPlacementOptions'))$('paperPlacementOptions').hidden=!['paperMove','paperCopy'].includes(state.tool);
 if($('paperSplitOptions'))$('paperSplitOptions').hidden=state.tool!=='paperSplit';
 if($('paperJoinOptions'))$('paperJoinOptions').hidden=state.tool!=='paperJoin';
 if($('paperSimilarityOptions')){
  const scaling=state.tool==='paperScale',rotating=state.tool==='paperRotate',edges=scaling&&$('paperScaleMethod').value!=='percent';
  $('paperSimilarityOptions').hidden=!(scaling||rotating);
  $('paperScaleOptions').hidden=!scaling;$('paperRotateOptions').hidden=!rotating;
  $('paperScalePercentOptions').hidden=!(scaling&&!edges);
  $('paperScaleEdgeInfo').hidden=!edges;
  const target=state.pending?.scaleTarget,source=state.pending?.scaleSource,a=pieceEdge(state.papers,target),c=pieceEdge(state.papers,source);
  const factor=matchingFactor(state.papers,target,source),length=l=>format(dist(l.a,l.b)*k,6)+' grid';
  setText($('paperScaleEdgeInfo'),a?(c?'基準辺 '+length(a)+' ／ 変換前 '+length(c)+' ／ 倍率 '+format(factor*100,6)+'%':'基準辺 '+length(a)+'。拡大縮小する別の用紙の辺をタップ。'):'長さの基準にする用紙の辺をタップ。');
  const custom=$('paperPivotMode')?.value==='point',pivot=state.pending?.paperPivot;
  if($('paperPickPivot')){$('paperPickPivot').hidden=!custom;$('paperPickPivot').disabled=edges&&!c;}
  if($('paperPivotInfo'))setText($('paperPivotInfo'),custom?(pivot?'基準点：('+format(pivot.x*k,4)+', '+format((SIZE-pivot.y)*k,4)+') grid':'基準点をタップしてください'):'用紙の中心を固定します。');
  const targetIndex=edges?source?.piece:state.activePaperIndex;
  $('paperTransformApply').disabled=(edges&&!c)||custom&&!pivot||!paperEditable(targetIndex);$('paperTransformPreview').disabled=(edges&&!c)||!paperEditable(targetIndex);
 }
 if($('resetPaper'))$('resetPaper').hidden=['paperMove','paperCopy','paperRotate','paperScale','paperSplit','paperJoin'].includes(state.tool);
 const info=measurePaper(state.paper,k);
 setText($('paperDimensions'),'外接寸法：'+format(info.width,4)+' × '+format(info.height,4)+' grid ／ 頂点 '+state.paper.length);
 if($('paperArea'))setText($('paperArea'),'面積：'+format(info.area,4)+' grid² ／ 周長：'+format(info.perimeter,4)+' grid（共通分割数基準）');
 if($('paperEdgeLengths')){$('paperEdgeLengths').replaceChildren();info.edges.forEach((length,i)=>{const row=document.createElement('div');setText(row,'辺 '+(i+1)+'：'+format(length,6)+' grid');row.className='paperEdgeLength';$('paperEdgeLengths').appendChild(row);});}
 const frames=state.paperGrids[state.activePaperIndex],divs=[...new Set(frames.map(f=>f.division??null))],blocked=!paperEditable(state.activePaperIndex)||state.gridMode!=='paper'||!frames.length;
 if($('paperDivisionInfo'))setText($('paperDivisionInfo'),state.gridMode==='fixed'?'固定基準では共通分割数を使用します。':!frames.length?'格子領域なし。グリッドを統一してから設定してください。':divs.length>1?'複数の分割数が混在（領域ごとに維持）':divs[0]===null?'共通分割数 '+state.grid+' を使用中':'個別分割数 '+divs[0]+' を使用中');
 if($('paperDivision')){
  $('paperDivision').disabled=blocked;$('paperDivisionApply').disabled=blocked;$('paperDivisionInherit').disabled=blocked;
  if(force||optionsPaper!==state.paper||optionsGrid!==state.grid||optionsTool!==state.tool||document.activeElement!==$('paperDivision'))$('paperDivision').value=String(divs.length===1&&divs[0]!==null?divs[0]:state.grid);
 }
 for(const id of ['applyPaperRect','resetPaper','unifyPaperGrid'])if($(id))$(id).disabled=!paperEditable(state.activePaperIndex);
 if(force||optionsPaper!==state.paper||optionsGrid!==state.grid||optionsTool!==state.tool){
  optionsPaper=state.paper;optionsGrid=state.grid;optionsTool=state.tool;
  for(const [id,n] of [['paperLeft',b.x0*k],['paperRight',b.x1*k],['paperBottom',(SIZE-b.y1)*k],['paperTop',(SIZE-b.y0)*k]])$(id).value=Number(n.toFixed(10));
 }
}
// Accepted transform plans have their own layer: releasing a finger or
// hovering another position clears only the transient cursor, not this plan.
export function renderPaperPlan(){
 const group=$('paperPlanPreview'),info=$('paperTransformResult');
 if(!group)return;
 group.replaceChildren();if(info)setText(info,'');
 const plan=state.pending?.transformPlan;
 if(!plan||!['paperScale','paperRotate'].includes(state.tool))return;
 const r=paperEditable(plan.index)?transformPiece(state.papers,state.lines,plan.index,{...plan,autoSplit:state.autoSplit,grids:state.paperGrids}):{ok:false,reason:'locked'};
 const allowed=r.ok&&canChangeLines(r.lines);const color=allowed?'#16a34a':'#dc2626';
 if(r.moved){
  el('polygon',{points:paperPoints(r.moved),fill:color,'fill-opacity':.10,stroke:color,'stroke-width':2.5,'stroke-dasharray':'6 4','vector-effect':'non-scaling-stroke','data-paper-transform-preview':'true'},group);
  if(allowed){previewPaperGrid(r.moved,r.grids[r.index],group);for(const l of r.placed||[])svgLine(l,group,colors[l.type],2.4,'5 3');}
 }
 if(plan.pivot){el('circle',{cx:plan.pivot.x,cy:plan.pivot.y,r:7/state.zoom,fill:'#fff',stroke:'#7c3aed','stroke-width':2,'vector-effect':'non-scaling-stroke','data-paper-pivot':'true'},group);}
 if(info)setText(info,allowed?'配置可能：適用で確定します。':r.reason==='noop'?'変更はありません。':'配置不可：寸法・重複・座標範囲を確認してください。');
}
export function renderPaperHandles(){
 renderPaperPlan();
 const group=$('paperHandles');if(!group)return;
 group.replaceChildren();
 const active=isPaperTool(state.tool);
 if(!active&&!paperListOpen())return;
 if(!state.paperSettings[state.activePaperIndex].visible)return;
 if(state.papers.length>1||['paperMove','paperCopy','paperRotate','paperScale','paperSplit','paperJoin'].includes(state.tool)){
  el('polygon',{points:paperPoints(state.paper),fill:'none',stroke:paperEditable(state.activePaperIndex)?'#7c3aed':'#d97706','stroke-width':2,'stroke-dasharray':'5 3','vector-effect':'non-scaling-stroke'},group);
 }
 if($('paperEdgeLabels')?.checked){
  const k=state.grid/SIZE;
  for(let i=0;i<state.paper.length;i++){
   const a=state.paper[i],b=state.paper[(i+1)%state.paper.length];
   label(pt((a.x+b.x)/2,(a.y+b.y)/2),String(i+1)+': '+format(dist(a,b)*k,4),'#6d28d9',group);
  }
 }
 if(!active||!paperEditable(state.activePaperIndex))return;
 if(state.tool==='paperJoin'&&state.pending?.joinTarget){
  const t=state.pending.joinTarget,p=state.papers[t.piece];if(p)svgLine({a:p[t.edge],b:p[(t.edge+1)%p.length]},group,'#16a34a',4);
 }
 if(state.tool==='paperScale'&&$('paperScaleMethod')?.value!=='percent'){
  const a=pieceEdge(state.papers,state.pending?.scaleTarget),b=pieceEdge(state.papers,state.pending?.scaleSource);
  if(a)svgLine(a,group,'#16a34a',4);
  if(b)svgLine(b,group,'#7c3aed',4);
 }
 if(['paperRect','paperMove','paperCopy','paperRotate','paperScale','paperSplit','paperJoin'].includes(state.tool))return;
 const z=Math.max(state.zoom,1e-9);
 for(let i=0;i<state.paper.length;i++){
  const p=state.paper[i],q=state.paper[(i+1)%state.paper.length];
  if(['paperEdge','paperInsert'].includes(state.tool)){
   svgLine({a:p,b:q},group,'#7c3aed',2,'4 3');
   if(state.tool==='paperEdge')el('rect',{x:(p.x+q.x)/2-5/z,y:(p.y+q.y)/2-5/z,width:10/z,height:10/z,rx:2/z,fill:'#fff',stroke:'#7c3aed','stroke-width':2,'vector-effect':'non-scaling-stroke','data-edge-handle':i},group);
  }else el('circle',{cx:p.x,cy:p.y,r:6.5/z,fill:'#fff',stroke:state.tool==='paperRemove'?'#d97706':'#7c3aed','stroke-width':2.4,'vector-effect':'non-scaling-stroke','data-paper-vertex':i},group);
 }
}
export function renderSelection(){const g=$('selection');g.replaceChildren();const lines=selectedLines();
 if(lines.length<96){for(const l of lines){svgLine(l,g,'#16b866',3.6);dot(l.a,g,'#16b866',3);dot(l.b,g,'#16b866',3);}}
 else{
  const r=3/state.zoom;
  for(let i=0;i<lines.length;i+=512){
   const batch=lines.slice(i,i+512);
   el('path',{d:batch.map(l=>'M'+l.a.x+' '+l.a.y+'L'+l.b.x+' '+l.b.y).join(' '),fill:'none',stroke:'#16b866','stroke-width':3.6,'stroke-linecap':'round','vector-effect':'non-scaling-stroke'},g);
  }
  // Endpoint markers sit above all highlight strokes in large selections.
  for(let i=0;i<lines.length;i+=512){
   const parts=[];
   for(const l of lines.slice(i,i+512))for(const p of [l.a,l.b])parts.push('M'+(p.x-r)+' '+p.y+'a'+r+' '+r+' 0 1 0 '+2*r+' 0a'+r+' '+r+' 0 1 0 '+(-2*r)+' 0');
   el('path',{d:parts.join(' '),fill:'#16b866',stroke:'#fff','stroke-width':1,'vector-effect':'non-scaling-stroke'},g);
  }
 }
 setText($('selectedCount'),state.selected.size+'本');if($('quickSelectionCount')){setText($('quickSelectionCount'),'選択 '+state.selected.size+'本');$('quickSelectionCount').hidden=!state.selected.size;}for(const b of document.querySelectorAll('[data-needs-selection]'))b.disabled=state.selected.size<(Number(b.dataset.minSelection)||1);}
export function renderMeasurements(){const g=$('measureLayer');g.replaceChildren();const info=$('measureInfo');setLiteralText(info,'');info.replaceChildren();info.hidden=!state.measure;if(!state.measure)return;const rows=measureRows();if(!rows.length)setText(info,'線分を選択してください');for(const [name,value,kind=''] of rows){const row=document.createElement('div');row.className='measureRow';const title=document.createElement('div');title.className='measureLabel';setText(title,name);const v=document.createElement('div');v.className='measureValue '+kind;setText(v,typeof value==='number'?format(value)+' grid':value);row.append(title,v);if(typeof value==='number'&&state.exact){const s=exact(value);if(s&&s!==format(value)){const e=document.createElement('div');e.className='measureExact';setText(e,'近似式：'+s);row.append(e);}}info.append(row);}renderDimensions();}
function renderDimensions(){const g=$('measureLayer');g.replaceChildren();const c={X:'#c78415',Y:'#2563eb',L:'#168b55'};for(const d of dimensionData()){if(d.a&&d.b)svgLine(d,g,c[d.kind],1.4,'5 3');if(d.text)label(d.pos,d.text,c[d.kind],g);}}
export function analysisText(mode){
 const r=state.analysisReports[mode];if(!r)return '';
 const name=mode==='M'?'前川定理（橙）':'川崎定理（紫）';
 return name+'：'+r.checked.length+'頂点、違反 '+r.bad.length+'箇所。'+
  (r.conflict?'山谷の異なる折り線が重複しています。':r.checked.length&&!r.bad.length?'局所条件を満たしています。':!r.checked.length?'判定対象の内部頂点はありません。':'');
}
let markRenderCache=null,issueReport=null,issueList=[],issueVertexCount=0,issueIndex=0,focusedIssue=null,detailCache=null,focusRenderCache=null;
function diagnosticRows(target,rows){
 if(!target)return;
 target.replaceChildren();
 for(const [name,value] of rows){
  const row=document.createElement('div');row.className='analysisRow';
  const label=document.createElement('div');label.className='analysisName';setText(label,name);
  const data=document.createElement('div');data.className='analysisValue';setText(data,value);
  row.append(label,data);target.append(row);
 }
}
export function renderAnalysisDetails(){
 const panel=$('analysisPanel');if(!panel)return;
 const reports=state.analysisReports,modes=state.analysisModes,active=modes.length>0;
 panel.hidden=!active;
 if(issueReport!==reports){
  const last=issueList[issueIndex]?.key;
  issueReport=reports;issueList=analysisIssues(reports,modes);issueVertexCount=issueList.filter(d=>d.kind==='vertex').length;
  const same=issueList.findIndex(d=>d.key===last);
  issueIndex=same>=0?same:Math.min(issueIndex,Math.max(0,issueList.length-1));
  if(!issueList.some(d=>d.key===focusedIssue))focusedIssue=null;
  if(!active){issueIndex=0;focusedIssue=null;}
 }
 const issue=issueList[issueIndex];
 if(detailCache?.reports===reports&&detailCache.index===issueIndex&&detailCache.grid===state.grid&&detailCache.panel===panel)return;
 detailCache={reports,index:issueIndex,grid:state.grid,panel};
 const report=reports[modes[0]];
 diagnosticRows($('analysisCounts'),active?[
  ['違反頂点数',String(issueVertexCount)],
  ['山谷の重複部分数',String(report.conflicts.length)],
  ...(modes.includes('M')?[['前川定理の判定保留数',String(reports.M.undetermined.length)]]:[])
 ]:[]);
 $('analysisNavigation').hidden=!issue;
 $('analysisPrevious').disabled=issueIndex<=0;
 $('analysisNext').disabled=issueIndex>=issueList.length-1;
 setText($('analysisPosition'),issue?(issueIndex+1)+' / '+issueList.length:'');
 if(issue)diagnosticRows($('analysisDetail'),[[ '問題の種類',issue.kind==='overlap'?'山谷の重複':'定理違反'],...analysisRows(issue,modes,state.grid)]);
 else diagnosticRows($('analysisDetail'),[]);
}
function renderAnalysisFocus(){
 const layer=$('analysisFocus');if(!layer)return;
 const issue=focusedIssue?issueList.find(d=>d.key===focusedIssue):null;
 if(focusRenderCache?.layer===layer&&focusRenderCache.issue===issue&&focusRenderCache.zoom===state.zoom)return;
 focusRenderCache={layer,issue,zoom:state.zoom};layer.replaceChildren();
 if(!issue)return;
 const {point:p}=issue,r=17/state.zoom;
 el('circle',{cx:p.x,cy:p.y,r,stroke:'#0891b2','stroke-width':2.5,'stroke-dasharray':'4 3',fill:'none','vector-effect':'non-scaling-stroke'},layer);
}
export function locateAnalysisIssue(){
 refreshAnalysis();renderAnalysisDetails();
 const issue=issueList[issueIndex],r=$('canvas').getBoundingClientRect();
 if(!issue||!r.width||!r.height)return false;
 focusedIssue=issue.key;
 state.offset=pt(r.width/2-issue.point.x*state.zoom,r.height/2-issue.point.y*state.zoom);
 transform();return true;
}
export function stepAnalysisIssue(step){
 refreshAnalysis();renderAnalysisDetails();
 const next=issueIndex+step;if(next<0||next>=issueList.length)return false;
 issueIndex=next;renderAnalysisDetails();return locateAnalysisIssue();
}
function drawMarks(){
 refreshAnalysis();
 const g=$('markers'),both=state.analysisModes.length===2,report=state.analysisReports[state.analysisModes[0]];
 if(!(markRenderCache?.group===g&&markRenderCache.report===report&&markRenderCache.marks===state.marks&&markRenderCache.zoom===state.zoom&&markRenderCache.both===both&&markRenderCache.papers===state.papers&&markRenderCache.settings===state.paperSettings)){
  markRenderCache={group:g,report,marks:state.marks,zoom:state.zoom,both,papers:state.papers,settings:state.paperSettings};
  g.replaceChildren();
  // Keep individual circles for small patterns; batch dense patterns into
  // short paths to reduce DOM size without dropping any violation.
  const marks=state.marks.filter(visiblePoint);
  for(const mode of state.analysisModes){
   const list=marks.filter(p=>p.mode===mode),r=(both&&mode==='K'?12:8)/state.zoom;
   const style={stroke:mode==='M'?'#ff6600':'#9c36e0','stroke-width':2.5,fill:'none','vector-effect':'non-scaling-stroke','data-theorem':mode};
   if(list.length<=128)for(const p of list)el('circle',{cx:p.x,cy:p.y,r,...style},g);
   else for(let i=0;i<list.length;i+=64){
    const d=list.slice(i,i+64).map(p=>'M'+(p.x-r)+' '+p.y+'a'+r+' '+r+' 0 1 0 '+2*r+' 0a'+r+' '+r+' 0 1 0 '+(-2*r)+' 0').join(' ');
    el('path',{d,...style},g);
   }
  }
  const overlaps=$('analysisConflict');if(overlaps){
   overlaps.replaceChildren();
   const lines=report?.conflicts??[];
   if(lines.length<=128)for(const d of lines)svgLine(d,overlaps,'#d97706',4,'5 3');
   else for(let i=0;i<lines.length;i+=64)el('path',{d:lines.slice(i,i+64).map(l=>'M'+l.a.x+' '+l.a.y+'L'+l.b.x+' '+l.b.y).join(' '),stroke:'#d97706','stroke-width':4,'stroke-dasharray':'5 3',fill:'none','vector-effect':'non-scaling-stroke'},overlaps);
  }
 }
 const result=$('result'),summary=state.analysisModes.map(analysisText).join('\n');
 setText(result,summary);renderAnalysisDetails();renderAnalysisFocus();
 for(const [mode,action] of [['M','maekawa'],['K','kawasaki'],['both','analyzeBoth']]){
  const b=document.querySelector('[data-action="'+action+'"]');
  if(b){const active=mode==='both'?both:state.analysisModes.includes(mode);b.setAttribute('aria-pressed',String(active));b.classList.toggle('active',active);}
 }
}
export function renderRangeOptions(){
 const options=$('rangeOptions');
 if(!options)return;
 const selecting=rangeSelectionActive(state.tool,state.pending);
 options.hidden=!selecting;
 const modes=$('selectionModeOptions'),chain=$('chainOptions'),types=$('typeSelectionOptions');
 if(modes)modes.hidden=!selecting;
 if($('rangeModeLabel'))setText($('rangeModeLabel'),['multi','move'].includes(state.tool)?'範囲の選択方法':'選択方法');
 if($('moveRangeOnlyOption'))$('moveRangeOnlyOption').hidden=state.tool!=='move'||$('translationMethod')?.value!=='drag';
 if($('moveRangeOnly'))$('moveRangeOnly').checked=state.moveRangeOnly;
 if(chain)chain.hidden=state.tool!=='chain'&&!(selecting&&state.rangeExpand);
 if($('rangeExpand')){
  $('rangeExpand').checked=state.tool==='chain'||state.rangeExpand;
  $('rangeExpand').disabled=state.tool==='chain';
 }
 if($('rangeTypeOptions'))$('rangeTypeOptions').hidden=state.tool!=='typeSelect';
 const typesEffective=state.tool==='typeSelect'?state.rangeTypes:['M','V','U'];
 if($('rangeTypesAll'))$('rangeTypesAll').disabled=typesEffective.length===3;
 for(const b of document.querySelectorAll('[data-range-type]')){
  const active=typesEffective.includes(b.dataset.rangeType);
  b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));
 }
 if(types)types.hidden=state.tool!=='typeSelect';
 if($('chainMode'))$('chainMode').value=state.chainMode;
 if($('chainSameType'))$('chainSameType').checked=state.chainSameType;
 for(const [attr,key] of [['range-hit','rangeHit'],['range-mode','rangeMode']]){
  for(const b of document.querySelectorAll('[data-'+attr+']')){
   const active=b.dataset[key]===state[key];
   b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));
  }
 }
}
export function renderTransformOptions(){
 const box=$('transformOptions');if(!box)return;
 const active=EDIT_TOOLS.includes(state.tool),selecting=editSourceSelecting(state.tool,state.pending),hold=longPressCopy(state.tool);
 if($('copyPlacementOptions'))$('copyPlacementOptions').hidden=!(state.tool==='rotate'||(state.tool==='mirror'&&$('mirrorMethod')?.value!=='points'));
 if($('copyHoldNote'))$('copyHoldNote').hidden=!hold;
 if($('beginEditPlacement')){$('beginEditPlacement').hidden=!selecting||hold;$('beginEditPlacement').disabled=!state.selected.size;}
 if($('editReselect'))$('editReselect').hidden=!active||state.tool==='move'||selecting;
 box.hidden=!active;
 const translate=active&&['copy','move'].includes(state.tool),rotation=active&&['rotate','rotateMove'].includes(state.tool);
 $('translationOptions').hidden=!translate;
 $('translationCountOptions').hidden=state.tool!=='copy';
 $('translationNumeric').hidden=!translate||$('translationMethod').value!=='numeric';
 if($('numericApply'))$('numericApply').disabled=!state.selected.size;
 if($('numericPreview'))$('numericPreview').disabled=!state.selected.size;
 $('mirrorOptions').hidden=!active||state.tool!=='mirror';
 $('rotateOptions').hidden=!rotation;
 $('rotationCountOptions').hidden=state.tool!=='rotate';
 if($('rotatePaperCenter'))$('rotatePaperCenter').disabled=!state.selected.size;
}
let lastUITool=null;
export function renderProjectTitle(){const name=state.projectId===null&&state.projectName==='無題'?tr(state.projectName):state.projectName;setLiteralText($('projectName'),name);document.title=name+' – Origami Studio';}
export function renderUI(){renderFavoriteButtons();if(lastUITool!==state.tool){$('settings').scrollTop=0;lastUITool=state.tool;}for(const b of document.querySelectorAll('[data-tool="range"]'))b.hidden=true;renderMultiGuides();renderMultiOptions();renderRangeOptions();renderTransformOptions();renderPaperOptions();renderPaperHandles();for(const b of document.querySelectorAll('[data-tool]')){const active=b.dataset.tool===state.tool;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));}for(const b of document.querySelectorAll('[data-action]'))if(EDIT_TOOLS.includes(b.dataset.action)){const active=b.dataset.action===state.tool;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));}for(const b of document.querySelectorAll('[data-attribute]')){const active=b.dataset.attribute===state.attribute;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));}setText($('activeTool'),labels[state.tool]||state.tool);if($('currentToolStatus'))setText($('currentToolStatus'),labels[state.tool]||state.tool);$('divisionOptions').hidden=state.tool!=='divide';$('ratioOptions').hidden=state.tool!=='ratio';if(!$('transformOptions'))$('rotateOptions').hidden=state.tool!=='rotate';setText($('lineCount'),state.lines.length+'本');renderProjectTitle();for(const name of ['undo','redo'])document.querySelector('[data-action="'+name+'"]').disabled=!state[name].length;}
// Keep small patterns unchanged. Batch consecutive creases of the same
// attribute for larger ones, preserving overdraw order between attributes.
export function renderCreasePaths(lines,parent){
 if(lines.length<96){for(const l of lines)svgLine(l,parent,colors[l.type]);return;}
 let parts=[],type=null;
 const flush=()=>{
  if(parts.length===1)svgLine(parts[0],parent,colors[type]);
  else if(parts.length)el('path',{d:parts.map(l=>'M'+l.a.x+' '+l.a.y+'L'+l.b.x+' '+l.b.y).join(' '),fill:'none',stroke:colors[type]||'#888','stroke-width':1.7,'stroke-linecap':'round','vector-effect':'non-scaling-stroke'},parent);
  parts=[];
 };
 for(const l of lines){if(l.type!==type||parts.length>=512){flush();type=l.type;}parts.push(l);}
 flush();
}
let creaseRenderCache=null;
function renderCreases(){
 const group=$('creases'),lines=state.lines,papers=state.papers,settings=state.paperSettings;
 if(creaseRenderCache?.group===group&&creaseRenderCache.lines===lines&&creaseRenderCache.papers===papers&&creaseRenderCache.settings===settings)return;
 creaseRenderCache={group,lines,papers,settings};
 group.replaceChildren();renderCreasePaths(visibleLines(),group);
}
export function render(){renderPaper();renderCreases();renderVertices();renderSelection();renderMeasurements();drawMarks();renderConstructionPoints();renderMultiGuides();renderRepairGuides();renderUI();}
export function transform(positionOnly=false){hideLoupe();$('scene').setAttribute('transform','translate('+state.offset.x+' '+state.offset.y+') scale('+state.zoom+')');setText($('zoomLabel'),Math.round(state.zoom/state.baseZoom*100)+'%');if(positionOnly)return;renderVertices();renderSelection();renderDimensions();drawMarks();renderConstructionPoints();renderMultiGuides();renderRepairGuides();renderPaperHandles();}
export function local(e){const r=$('canvas').getBoundingClientRect();return pt(e.clientX-r.left,e.clientY-r.top);}
export const paperPoint=p=>pt((p.x-state.offset.x)/state.zoom,(p.y-state.offset.y)/state.zoom);
let lastViewport=null;
export function fit(){const r=$('canvas').getBoundingClientRect();if(!r.width||!r.height)return;lastViewport={width:r.width,height:r.height};const b=contentBounds(state.lines);state.zoom=Math.min(r.width/(b.x1-b.x0),r.height/(b.y1-b.y0))*.9;state.baseZoom=state.zoom;state.offset=pt(r.width/2-(b.x0+b.x1)/2*state.zoom,r.height/2-(b.y0+b.y1)/2*state.zoom);transform();}
// Preserve the relative zoom and paper point at the canvas center on layout
// changes. Explicit Fit still resets both (including after project load).
export function resizeCanvas(){
 const r=$('canvas').getBoundingClientRect();
 if(!r.width||!r.height)return;
 if(!lastViewport){fit();return;}
 if(lastViewport.width===r.width&&lastViewport.height===r.height)return;
 const center=paperPoint(pt(lastViewport.width/2,lastViewport.height/2));
 const factor=state.zoom/state.baseZoom;
 const b=contentBounds(state.lines);state.baseZoom=Math.min(r.width/(b.x1-b.x0),r.height/(b.y1-b.y0))*.9;
 state.zoom=state.baseZoom*factor;
 state.offset=pt(r.width/2-center.x*state.zoom,r.height/2-center.y*state.zoom);
 lastViewport={width:r.width,height:r.height};
 transform();
}
export function renderFavoriteButtons(){
 const bar=$('favoriteBar');
 if(!bar)return;
 bar.hidden=!state.showFavorites;
 state.favorites.forEach((tool,i)=>{
  const b=$('favoriteButton'+i);if(!b)return;
  b.hidden=!tool;
  setText(b,tool?labels[tool]||tool:'');
  const active=!!tool&&state.tool===tool;
  b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));
 });
}
export function renderWorkspaceSettings(){
 const main=$('mainLayout'),bar=$('favoriteBar');
 const changed=main?.getAttribute('data-panel-layout')!==state.panelLayout||bar?.hidden===state.showFavorites;
 if(main)main.setAttribute('data-panel-layout',state.panelLayout);
 if($('panelLayout'))$('panelLayout').value=state.panelLayout;
 if($('showFavorites'))$('showFavorites').checked=state.showFavorites;
 if($('showLoupe'))$('showLoupe').checked=state.showLoupe;
 $('loupeQuick')?.classList.toggle('active',state.showLoupe);
 if($('loupeZoom')){$('loupeZoom').value=String(state.loupeZoom);$('loupeZoom').disabled=!state.showLoupe;}
 state.favorites.forEach((tool,i)=>{if($('favoriteSlot'+i))$('favoriteSlot'+i).value=tool;});
 if(!state.showLoupe)hideLoupe();
 renderFavoriteButtons();return changed;
}
let divisionWheelController=null;
export function bindGridWheel(controller){divisionWheelController=controller;}
export function renderGridControls(fromWheel=false){
 $('division').value=String(state.grid);
 if($('divisionSlider'))$('divisionSlider').value=String(state.grid);
 if(!fromWheel)divisionWheelController?.setValue(state.grid);
 $('divisionHalf').disabled=state.grid<=1;
 $('divisionDouble').disabled=state.grid>=MAX_GRID_DIVISION;
}
export function renderQuickSettings(){
 $('gridQuick')?.classList.toggle('active',state.showGrid);
 $('gridExtendQuick')?.classList.toggle('active',state.gridExtended);
 const b=$('snapQuick');
 if(b){b.classList.toggle('active',state.snap);b.setAttribute('aria-pressed',String(state.snap));}
}
export function zoomAt(factor,oldPoint,newPoint=oldPoint){const z=clamp(state.zoom*factor,state.baseZoom*.15,state.baseZoom*40),ratio=z/state.zoom;state.offset=pt(newPoint.x-(oldPoint.x-state.offset.x)*ratio,newPoint.y-(oldPoint.y-state.offset.y)*ratio);state.zoom=z;transform(ratio===1);}
export function zoomCenter(f){const r=$('canvas').getBoundingClientRect();zoomAt(f,pt(r.width/2,r.height/2));}
