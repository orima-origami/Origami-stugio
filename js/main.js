import {REPAIR_OPTION_DEFAULTS} from './repair.js?v=2.9.8';
import {setText,captureStatic,setLanguage,getSourceText} from './i18n.js?v=2.9.8';
import {DEFAULT_FAVORITES,FAVORITE_TOOLS,LOUPE_ZOOMS,setFavorite,normalizeGridDivision,createDivisionWheel} from './workspace-ui.js?v=2.9.8';
import {EDIT_TOOLS} from './edit-transform.js?v=2.9.8';
import {state,history,toggleAnalysis,clearAnalysis,changePaperSettings,toggleRepairSuggestions,stepRepairChoice} from './state.js?v=2.9.8';
import {$,status,bindPanels,isPaperTool,longPressCopy,labels,setOpenGroup} from './ui.js?v=2.9.8';
import * as v from './view.js?v=2.9.8';
import * as t from './tools.js?v=2.9.8';
import {setMultiCount} from './multi-tool.js?v=2.9.8';
import {MIN_PARTS,MAX_PARTS} from './multidivision.js?v=2.9.8';
import * as s from './storage.js?v=2.9.8';
import {showImportFile,showExportDialog,bindFileDialogs} from './file-dialog.js?v=2.9.8';
import {applyPaperRect,resetPaper,unifyPaperGrid,previewPaperTransform,applyPaperTransform,selectPaperFromList,applyPaperDivision,pickPaperPivot,changePaperPivotMode} from './paper-tool.js?v=2.9.8';
import {bindInput,inputStatus} from './input.js?v=2.9.8';
captureStatic();setText($('status'),'起動中…');
function theorem(mode){
 const on=toggleAnalysis(mode);if(on===null)return;
 if(state.tool==='repair'&&!state.repairSuggestions)t.setTool('select');
 v.clearPreview();v.render();
 if(on){
  const panel=$('analysisPanel');
  if(panel){panel.open=true;if(!$('settings').hidden)panel.scrollIntoView?.({block:'nearest'});}
  status(mode==='both'?'両定理を判定しました':v.analysisText(mode));
 }else status(mode==='both'?'定理違反マークを解除しました':mode==='M'?'前川定理の判定を解除しました':'川崎定理の判定を解除しました');
}
function toggleRepair(){
 const on=toggleRepairSuggestions();
 if(on){setOpenGroup('analysis');t.setTool('repair');}
 else if(state.tool==='repair')t.setTool('select');
 v.clearPreview();v.render();status(on?'交点・端点を指定してください':'違反解消案を非表示にしました');
}
const actions={undo:()=>{if(history('undo')){v.clearPreview();v.render();t.resumeAfterReset();status('元に戻しました');}},redo:()=>{if(history('redo')){v.clearPreview();v.render();t.resumeAfterReset();status('やり直しました');}},cancel:t.cancel,fit:v.fit,zoomIn:()=>v.zoomCenter(1.25),zoomOut:()=>v.zoomCenter(.8),analyzeBoth:()=>theorem('both'),maekawa:()=>theorem('M'),kawasaki:()=>theorem('K'),repairSuggestions:toggleRepair,clearMarks:()=>{clearAnalysis();if(state.tool==='repair')t.setTool('select');v.render();status('定理違反マークを解除しました');},newProject:s.newProject,saveProject:s.saveProject,loadProject:s.showProjects,svg:()=>showExportDialog('svg'),png:()=>showExportDialog('png'),fold:()=>showExportDialog('fold'),cp:()=>showExportDialog('cp'),importCrease:()=>{$('exchangeFileInput').value='';$('exchangeFileInput').click();},backup:s.backupExport,restore:()=>{$('backupFileInput').value='';$('backupFileInput').click();}};
for(const b of document.querySelectorAll('[data-action]'))b.onclick=()=>{cancelInputGesture();const a=b.dataset.action;(actions[a]||(()=>t.edit(a)))();if(b.closest('.fileMenu'))b.closest('.fileMenu').open=false;};
if($('analysisPrevious'))$('analysisPrevious').onclick=()=>{cancelInputGesture();v.stepAnalysisIssue(-1);};
if($('analysisNext'))$('analysisNext').onclick=()=>{cancelInputGesture();v.stepAnalysisIssue(1);};
if($('analysisLocate'))$('analysisLocate').onclick=()=>{cancelInputGesture();v.locateAnalysisIssue();};
if($('copyPlacementMethod'))$('copyPlacementMethod').value='hold';
for(const name of ['translationMethod','mirrorMethod','copyPlacementMethod'])if($(name))$(name).onchange=()=>{if(['mirrorMethod','copyPlacementMethod'].includes(name))cancelInputGesture();t.updateOperationOptions(true);};
for(const name of ['translationX','translationY','translationCount','rotationAngle','rotationCount'])if($(name))$(name).oninput=()=>t.updateOperationOptions();
if($('editOverwrite'))$('editOverwrite').onchange=()=>t.updateOperationOptions();
if($('applyMultiRange'))$('applyMultiRange').onclick=t.confirmPerpMultiRange;
if($('numericPreview'))$('numericPreview').onclick=t.previewNumericPlacement;
if($('numericApply'))$('numericApply').onclick=t.applyNumericPlacement;
if($('beginEditPlacement'))$('beginEditPlacement').onclick=t.beginEditPlacement;
if($('editReselect'))$('editReselect').onclick=t.reselectEditSource;
if($('paperChooser'))$('paperChooser').onchange=()=>{
 cancelInputGesture();state.rangeRevision++;selectPaperFromList(Number($('paperChooser').value));v.renderPaperChooser();s.autoSave();
};
for(const [id,key] of [['paperVisible','visible'],['paperLocked','locked']])if($(id))$(id).onchange=()=>{
 cancelInputGesture();
 if(changePaperSettings(state.activePaperIndex,{[key]:$(id).checked})){
  v.clearPreview();v.render();t.resumeAfterReset();s.autoSave();status('用紙 '+(state.activePaperIndex+1)+'：'+(key==='visible'?($(id).checked?'表示':'非表示'):($(id).checked?'ロック':'ロック解除')));
 }
};
if($('paperPivotMode')){$('paperPivotMode').value='center';$('paperPivotMode').onchange=()=>{cancelInputGesture();state.rangeRevision++;changePaperPivotMode();};}
if($('paperEdgeLabels'))$('paperEdgeLabels').onchange=()=>v.renderPaperHandles();
if($('paperPickPivot'))$('paperPickPivot').onclick=()=>{cancelInputGesture();pickPaperPivot();};
if($('paperDivisionApply'))$('paperDivisionApply').onclick=()=>{cancelInputGesture();applyPaperDivision();s.autoSave();};
if($('paperDivisionInherit'))$('paperDivisionInherit').onclick=()=>{cancelInputGesture();applyPaperDivision(true);s.autoSave();};
if($('paperPlacementSnap')){
 $('paperPlacementSnap').value='step';$('paperPlacementSnap').onchange=()=>{state.rangeRevision++;cancelInputGesture();v.clearPreview();status('用紙の吸着基準を変更しました');};
}
if($('preservePaperShape'))$('preservePaperShape').onchange=()=>{
 state.rangeRevision++;cancelInputGesture();state.preservePaperShape=$('preservePaperShape').checked;v.clearPreview();v.renderPaperOptions(true);v.renderPaperHandles();s.saveSettings();
 status('用紙の形を維持：'+(state.preservePaperShape?'ON':'OFF'));
};
if($('paperScaleMethod')){
 $('paperScaleMethod').value='edge';
 $('paperScaleMethod').onchange=()=>{cancelInputGesture();state.pending=null;state.rangeRevision++;v.clearPreview();v.renderUI();status($('paperScaleMethod').value==='percent'?'倍率を入力してください':'基準の用紙の辺を指定してください');};
}
if($('paperJoinScale')){
 $('paperJoinScale').checked=false;
 $('paperJoinScale').onchange=()=>{state.rangeRevision++;cancelInputGesture();v.clearPreview();v.renderPaperHandles();status('辺の長さを合わせて接続：'+($('paperJoinScale').checked?'ON':'OFF'));};
}
for(const [name,tool] of [['paperScalePercent','paperScale'],['paperRotateAngle','paperRotate']])if($(name))$(name).oninput=()=>{if(state.tool!==tool)return;cancelInputGesture();previewPaperTransform();};
if($('paperTransformPreview'))$('paperTransformPreview').onclick=()=>{cancelInputGesture();previewPaperTransform();};
if($('paperTransformApply'))$('paperTransformApply').onclick=()=>{cancelInputGesture();applyPaperTransform();s.autoSave();};
if($('paperSplitMethod'))$('paperSplitMethod').onchange=()=>{cancelInputGesture();state.pending=null;state.rangeRevision++;v.clearPreview();v.renderUI();status('分離の基準を変更しました');};
if($('applyPaperRect'))$('applyPaperRect').onclick=()=>{cancelInputGesture();applyPaperRect();s.autoSave();};
if($('resetPaper'))$('resetPaper').onclick=()=>{cancelInputGesture();resetPaper();s.autoSave();};
if($('allowOutside'))$('allowOutside').onchange=()=>{state.allowOutside=$('allowOutside').checked;state.rangeRevision++;cancelInputGesture();t.resumeAfterReset();v.render();s.saveSettings();status('用紙外の作図・配置：'+(state.allowOutside?'ON':'OFF'));};
if($('unifyPaperGrid'))$('unifyPaperGrid').onclick=()=>{cancelInputGesture();unifyPaperGrid();s.autoSave();};
if($('gridMode'))$('gridMode').onchange=()=>{
 state.gridMode=$('gridMode').value==='fixed'?'fixed':'paper';
 state.rangeRevision++;cancelInputGesture();v.drawGrid();v.renderPaperOptions(true);v.renderPaperPlan();t.updateOperationOptions();s.autoSave();
 status('グリッド基準：'+(state.gridMode==='paper'?'用紙に追従':'固定（従来）'));
};
if($('gridExtended'))$('gridExtended').onchange=()=>{state.gridExtended=$('gridExtended').checked;state.rangeRevision++;cancelInputGesture();v.drawGrid();v.renderPaperPlan();v.renderQuickSettings();t.updateOperationOptions();s.autoSave();};
if($('rotatePaperCenter'))$('rotatePaperCenter').onclick=t.rotateAboutPaperCenter;
for(const b of document.querySelectorAll('[data-tool]'))b.onclick=()=>{cancelInputGesture();t.setTool(b.dataset.tool);};
for(const b of document.querySelectorAll('[data-attribute]'))b.onclick=()=>{cancelInputGesture();t.setAttribute(b.dataset.attribute);};
for(const b of document.querySelectorAll('[data-range-hit]'))b.onclick=()=>{t.setRangeHit(b.dataset.rangeHit);s.saveSettings();};
for(const b of document.querySelectorAll('[data-range-type]'))b.onclick=()=>{t.toggleRangeType(b.dataset.rangeType);s.saveSettings();};
if($('rangeTypesAll'))$('rangeTypesAll').onclick=()=>{t.setRangeTypes(['M','V','U']);s.saveSettings();};
if($('moveRangeOnly'))$('moveRangeOnly').onchange=()=>t.setMoveRangeOnly($('moveRangeOnly').checked);
if($('rangeExpand'))$('rangeExpand').onchange=()=>{t.setRangeExpand($('rangeExpand').checked);s.saveSettings();};
for(const b of document.querySelectorAll('[data-range-mode]'))b.onclick=()=>t.setRangeMode(b.dataset.rangeMode);
for(const b of document.querySelectorAll('[data-select-type]'))b.onclick=()=>t.selectByAttribute(b.dataset.selectType);
if($('chainMode'))$('chainMode').onchange=()=>{t.setChainMode($('chainMode').value);s.saveSettings();};
if($('chainSameType'))$('chainSameType').onchange=()=>{t.setChainSameType($('chainSameType').checked);s.saveSettings();};
function applyGridDivision(raw,save=true,fromWheel=false){
 const next=normalizeGridDivision(raw,state.grid);
 if(next!==state.grid){
  state.rangeRevision++;cancelInputGesture();state.grid=next;
  v.renderGridControls(fromWheel);v.clearPreview();v.drawGrid();v.renderMeasurements();v.renderAnalysisDetails();
  v.renderPaperOptions(true);v.renderPaperPlan();t.updateOperationOptions();
 }else v.renderGridControls(fromWheel);
 if(save)s.autoSave();
}
$('division').onchange=()=>applyGridDivision($('division').value);
$('division').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();applyGridDivision($('division').value);$('division').blur();}};
if($('divisionSlider')){
 $('divisionSlider').oninput=()=>applyGridDivision($('divisionSlider').value,false);
 $('divisionSlider').onchange=()=>applyGridDivision($('divisionSlider').value);
}
$('divisionHalf').onclick=()=>applyGridDivision(state.grid/2);
$('divisionDouble').onclick=()=>applyGridDivision(state.grid*2);
for(const [id,key] of [['showGrid','showGrid'],['snap','snap'],['showMeasure','measure'],['showDimensions','dimensions'],['showExact','exact']])$(id).onchange=()=>{if(id==='showGrid'||longPressCopy(state.tool)||(isPaperTool(state.tool)&&id==='snap')||state.tool==='vertexMove'){state.rangeRevision++;cancelInputGesture();}state[key]=$(id).checked;v.clearPreview();v.drawGrid();v.renderPaperPlan();v.renderMeasurements();s.syncSnapControls();if(id==='showGrid'&&state.tool==='mirror')t.updateOperationOptions();s.autoSave();s.saveSettings();};
if($('snapQuick'))$('snapQuick').onclick=()=>{state.rangeRevision++;cancelInputGesture();$('snap').checked=!$('snap').checked;$('snap').onchange();};
for(const id of ['showVertices','snapVertices','snapGrid','snapLines','gridAlways','showSnapTarget','angleSnap'])if($(id))$(id).onchange=()=>{if(isPaperTool(state.tool)||longPressCopy(state.tool)||state.tool==='vertexMove'||id==='angleSnap'){state.rangeRevision++;cancelInputGesture();}state[id]=$(id).checked;v.clearPreview();v.renderVertices();s.syncSnapControls();s.saveSettings();};
$('snapTolerance').oninput=()=>{if(longPressCopy(state.tool)||isPaperTool(state.tool)||state.tool==='vertexMove'){state.rangeRevision++;cancelInputGesture();}state.snapTolerance=Number($('snapTolerance').value);setText($('snapToleranceValue'),state.snapTolerance+' px');v.clearPreview();};
$('snapTolerance').onchange=s.saveSettings;
for(const id of ['snapPriority','angleStep'])if($(id))$(id).onchange=()=>{
 const value=id==='angleStep'?Number($(id).value):$(id).value;
 if(!(id==='angleStep'?[15,22.5,30,45,90]:['balanced','vertex','grid','line','nearest']).includes(value)){s.syncSnapControls();return;}
 state[id]=value;state.rangeRevision++;cancelInputGesture();s.syncSnapControls();s.saveSettings();
};
$('inputMode').onchange=()=>{cancelInputGesture();state.rangeRevision++;state.inputMode=$('inputMode').value;v.clearPreview();inputStatus();s.saveSettings();};
// The guard also lets the old HTML remain usable during a staged Pages update.
if ($('autoSplit')) $('autoSplit').onchange=()=>{
 if(longPressCopy(state.tool)||isPaperTool(state.tool)||state.tool==='vertexMove'){state.rangeRevision++;cancelInputGesture();}
 state.autoSplit=$('autoSplit').checked;v.renderPaperPlan();v.renderRepairGuides();
 s.saveSettings();
 status('交点での自動分割：'+(state.autoSplit?'ON':'OFF'));
};
if ($('overwriteLines')) $('overwriteLines').onchange=()=>{
 state.overwriteLines=$('overwriteLines').checked;
 v.clearPreview();v.renderRepairGuides();s.saveSettings();
 status('作図時の重複上書き：'+(state.overwriteLines?'ON':'OFF'));
};
for(const id of Object.keys(REPAIR_OPTION_DEFAULTS))if($(id))$(id).onchange=()=>{
 const checked=$(id).checked;cancelInputGesture();state[id]=checked;state.rangeRevision++;
 v.clearPreview();s.saveSettings();
};
for(const [id,delta] of [['repairPrevious',-1],['repairNext',1]])if($(id))$(id).onclick=()=>{
 cancelInputGesture();if(stepRepairChoice(delta))v.clearPreview();
};
if($('repairApply'))$('repairApply').onclick=()=>{cancelInputGesture();t.confirmRepairChoice();};
if ($('showConstructionPoints')) $('showConstructionPoints').onchange=()=>{
 state.showConstructionPoints=$('showConstructionPoints').checked;
 v.renderConstructionPoints();
 s.saveSettings();
};
if($('multiDivideCount')){
 $('multiDivideCount').oninput=()=>{
  const x=Number($('multiDivideCount').value);
  if(Number.isInteger(x)&&x>=MIN_PARTS&&x<=MAX_PARTS){setMultiCount(x);s.saveSettings();}
 };
 $('multiDivideCount').onchange=()=>{setMultiCount($('multiDivideCount').value);v.renderMultiOptions();s.saveSettings();};
 $('alternateFolds').onchange=()=>{state.alternateFolds=$('alternateFolds').checked;v.clearPreview();s.saveSettings();};
}
$('backupFileInput').onchange=async e=>{await s.backupRead(e.target.files[0]);e.target.value='';};
const cancelInputGesture=bindInput();
// Keep the older slider usable during a staged root/JS upload. Switch to the
// wheel only once its new DOM and JavaScript are both present.
let divisionWheel=null;
if($('divisionWheel')&&$('divisionWheelTrack')){
 const wheel=$('divisionWheel');
 divisionWheel=createDivisionWheel(wheel,$('divisionWheelTrack'),(n,save)=>applyGridDivision(n,save,true),{initial:state.grid});
 v.bindGridWheel(divisionWheel);wheel.hidden=false;
 if($('divisionSlider'))$('divisionSlider').hidden=true;
 // Do not let a decelerating wheel cancel the next canvas gesture.
 document.addEventListener('pointerdown',e=>{if(!wheel.contains(e.target))divisionWheel.settle();},true);
}
bindFileDialogs();
$('exchangeFileInput').onchange=async e=>{const file=e.target.files[0];e.target.value='';await showImportFile(file,cancelInputGesture);};
if($('languageSelect'))$('languageSelect').onchange=()=>{if(setLanguage($('languageSelect').value)){state.rangeRevision++;cancelInputGesture();v.renderProjectTitle();v.resizeCanvas();s.saveSettings();}};
const resizeWorkspace=()=>{state.rangeRevision++;cancelInputGesture();v.resizeCanvas();};
// Favorite buttons directly select a tool, while opening its owning list so
// category lifetime rules remain exactly the same as standard navigation.
function activateFavorite(index){
 const tool=state.favorites[index];
 if(!tool||!FAVORITE_TOOLS.includes(tool)||tool===state.tool)return;
 cancelInputGesture();
 const group=t.toolGroup(tool);
 if(group&&document.querySelector('[data-panel="'+group+'"]')?.hidden!==false){
  setOpenGroup(group);t.switchToolGroup(group);
 }
 if(EDIT_TOOLS.includes(tool))t.edit(tool);
 else t.setTool(tool);
}
for(let i=0;i<4;i++){
 const select=$('favoriteSlot'+i),button=$('favoriteButton'+i);
 if(button)button.onclick=()=>activateFavorite(i);
 if(!select)continue;
 for(const tool of ['',...FAVORITE_TOOLS]){
  const option=document.createElement('option');option.value=tool;setText(option,tool?labels[tool]:'なし');select.appendChild(option);
 }
 select.onchange=()=>{
  const next=setFavorite(state.favorites,i,select.value);if(next)state.favorites=next;
  v.renderWorkspaceSettings();s.saveSettings();
 };
}
if($('resetFavorites'))$('resetFavorites').onclick=()=>{state.favorites=[...DEFAULT_FAVORITES];v.renderWorkspaceSettings();s.saveSettings();};
if($('favoriteSettings'))$('favoriteSettings').onclick=()=>{
 if($('settings').hidden)$('rightToggle').onclick();
 const settings=$('workspaceSettings');if(settings){settings.open=true;settings.scrollIntoView?.({block:'start'});}
};
for(const key of ['showFavorites','showLoupe','panelLayout','loupeZoom'])if($(key))$(key).onchange=()=>{
 const value=key==='loupeZoom'?Number($(key).value):key==='panelLayout'?$(key).value:$(key).checked;
 const valid=key==='loupeZoom'?LOUPE_ZOOMS.includes(value):key==='panelLayout'?['normal','swapped'].includes(value):typeof value==='boolean';
 if(valid){
  cancelInputGesture();state[key]=value;
  const changed=v.renderWorkspaceSettings();if(changed)resizeWorkspace();
  s.saveSettings();
 }else v.renderWorkspaceSettings();
};
const resizePanels=bindPanels(resizeWorkspace,group=>{
 state.rangeRevision++;cancelInputGesture();
 t.switchToolGroup(group);
 v.renderPaperHandles();v.renderPaperChooser();
});s.initializeStorage();v.drawGrid();v.fit();v.render();requestAnimationFrame(v.fit);if (getSourceText($('status')) === '起動中…') status('始点を指定してください');
window.addEventListener('resize',resizePanels);window.addEventListener('pagehide',()=>{divisionWheel?.settle();cancelInputGesture();s.autoSave();});document.addEventListener('visibilitychange',()=>{if(document.hidden){divisionWheel?.settle();cancelInputGesture();s.autoSave();}});setInterval(s.autoSave,2000);
document.addEventListener('keydown',e=>{if(e.target.matches('input,textarea,select')||document.querySelector('dialog[open]'))return;if(e.key==='Escape'){cancelInputGesture();t.cancel();}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();cancelInputGesture();actions[e.shiftKey?'redo':'undo']();}});
