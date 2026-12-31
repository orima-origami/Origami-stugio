import {state,history,enableAnalysis,clearAnalysis,changePaperSettings} from './state.js?v=2.7.3';
import {$,status,bindPanels,isPaperTool,longPressCopy} from './ui.js?v=2.7.3';
import * as v from './view.js?v=2.7.3';
import * as t from './tools.js?v=2.7.3';
import {setMultiCount} from './multi-tool.js?v=2.7.3';
import {MIN_PARTS,MAX_PARTS} from './multidivision.js?v=2.7.3';
import * as s from './storage.js?v=2.7.3';
import {showImportFile,showExportDialog,bindFileDialogs} from './file-dialog.js?v=2.7.3';
import {applyPaperRect,resetPaper,unifyPaperGrid,previewPaperTransform,applyPaperTransform,selectPaperFromList,applyPaperDivision,pickPaperPivot,changePaperPivotMode} from './paper-tool.js?v=2.7.3';
import {bindInput,inputStatus} from './input.js?v=2.7.3';
function theorem(mode){if(enableAnalysis(mode)){v.render();status(v.analysisText(mode));}}
const actions={undo:()=>{if(history('undo')){v.clearPreview();v.render();t.resumeAfterReset();status('元に戻しました');}},redo:()=>{if(history('redo')){v.clearPreview();v.render();t.resumeAfterReset();status('やり直しました');}},cancel:t.cancel,fit:v.fit,zoomIn:()=>v.zoomCenter(1.25),zoomOut:()=>v.zoomCenter(.8),maekawa:()=>theorem('M'),kawasaki:()=>theorem('K'),clearMarks:()=>{clearAnalysis();v.render();status('定理違反マークを解除しました');},newProject:s.newProject,saveProject:s.saveProject,loadProject:s.showProjects,svg:()=>showExportDialog('svg'),png:()=>showExportDialog('png'),fold:()=>showExportDialog('fold'),cp:()=>showExportDialog('cp'),importCrease:()=>{$('exchangeFileInput').value='';$('exchangeFileInput').click();},backup:s.backupExport,restore:()=>{$('backupFileInput').value='';$('backupFileInput').click();}};
for(const b of document.querySelectorAll('[data-action]'))b.onclick=()=>{const a=b.dataset.action;(actions[a]||(()=>t.edit(a)))();if(b.closest('.fileMenu'))b.closest('.fileMenu').open=false;};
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
if($('gridExtended'))$('gridExtended').onchange=()=>{state.gridExtended=$('gridExtended').checked;state.rangeRevision++;cancelInputGesture();v.drawGrid();v.renderPaperPlan();s.autoSave();};
if($('rotatePaperCenter'))$('rotatePaperCenter').onclick=t.rotateAboutPaperCenter;
for(const b of document.querySelectorAll('[data-tool]'))b.onclick=()=>t.setTool(b.dataset.tool);
for(const b of document.querySelectorAll('[data-attribute]'))b.onclick=()=>t.setAttribute(b.dataset.attribute);
for(const b of document.querySelectorAll('[data-range-hit]'))b.onclick=()=>{t.setRangeHit(b.dataset.rangeHit);s.saveSettings();};
for(const b of document.querySelectorAll('[data-range-type]'))b.onclick=()=>{t.toggleRangeType(b.dataset.rangeType);s.saveSettings();};
if($('rangeTypesAll'))$('rangeTypesAll').onclick=()=>{t.setRangeTypes(['M','V','U']);s.saveSettings();};
if($('moveRangeOnly'))$('moveRangeOnly').onchange=()=>t.setMoveRangeOnly($('moveRangeOnly').checked);
if($('rangeExpand'))$('rangeExpand').onchange=()=>{t.setRangeExpand($('rangeExpand').checked);s.saveSettings();};
for(const b of document.querySelectorAll('[data-range-mode]'))b.onclick=()=>t.setRangeMode(b.dataset.rangeMode);
for(const b of document.querySelectorAll('[data-select-type]'))b.onclick=()=>t.selectByAttribute(b.dataset.selectType);
if($('chainMode'))$('chainMode').onchange=()=>{t.setChainMode($('chainMode').value);s.saveSettings();};
if($('chainSameType'))$('chainSameType').onchange=()=>{t.setChainSameType($('chainSameType').checked);s.saveSettings();};
$('division').onchange=()=>{if(isPaperTool(state.tool)||state.tool==='vertexMove'){state.rangeRevision++;cancelInputGesture();}state.grid=Math.max(1,Math.min(128,Math.round(Number($('division').value)||16)));$('division').value=state.grid;v.clearPreview();v.drawGrid();v.renderPaperPlan();v.renderMeasurements();v.renderPaperOptions(true);v.renderPaperPlan();t.updateOperationOptions();s.autoSave();};
for(const [id,key] of [['showGrid','showGrid'],['snap','snap'],['showMeasure','measure'],['showDimensions','dimensions'],['showExact','exact']])$(id).onchange=()=>{if(longPressCopy(state.tool)||(isPaperTool(state.tool)&&id==='snap')||state.tool==='vertexMove'){state.rangeRevision++;cancelInputGesture();}state[key]=$(id).checked;v.clearPreview();v.drawGrid();v.renderPaperPlan();v.renderMeasurements();s.syncSnapControls();if(id==='showGrid'&&state.tool==='mirror')t.updateOperationOptions();s.autoSave();s.saveSettings();};
for(const [button,checkbox] of [['gridQuick','showGrid'],['snapQuick','snap']]){
 if($(button))$(button).onclick=()=>{state.rangeRevision++;cancelInputGesture();$(checkbox).checked=!$(checkbox).checked;$(checkbox).onchange();};
}
for(const id of ['showVertices','snapVertices','snapGrid','snapLines','gridAlways','showSnapTarget','angleSnap'])if($(id))$(id).onchange=()=>{if(isPaperTool(state.tool)||longPressCopy(state.tool)||state.tool==='vertexMove'||id==='angleSnap'){state.rangeRevision++;cancelInputGesture();}state[id]=$(id).checked;v.clearPreview();v.renderVertices();s.syncSnapControls();s.saveSettings();};
$('snapTolerance').oninput=()=>{if(longPressCopy(state.tool)||isPaperTool(state.tool)||state.tool==='vertexMove'){state.rangeRevision++;cancelInputGesture();}state.snapTolerance=Number($('snapTolerance').value);$('snapToleranceValue').textContent=state.snapTolerance+' px';v.clearPreview();};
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
 state.autoSplit=$('autoSplit').checked;v.renderPaperPlan();
 s.saveSettings();
 status('交点での自動分割：'+(state.autoSplit?'ON':'OFF'));
};
if ($('overwriteLines')) $('overwriteLines').onchange=()=>{
 state.overwriteLines=$('overwriteLines').checked;
 s.saveSettings();
 status('作図時の重複上書き：'+(state.overwriteLines?'ON':'OFF'));
};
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
bindFileDialogs();
$('exchangeFileInput').onchange=async e=>{const file=e.target.files[0];e.target.value='';await showImportFile(file,cancelInputGesture);};
const resizeWorkspace=()=>{state.rangeRevision++;cancelInputGesture();v.resizeCanvas();};
const resizePanels=bindPanels(resizeWorkspace,group=>{
 state.rangeRevision++;cancelInputGesture();
 t.switchToolGroup(group);
 v.renderPaperHandles();v.renderPaperChooser();
});s.initializeStorage();v.drawGrid();v.fit();v.render();requestAnimationFrame(v.fit);if ($('status').textContent === '起動中…') status('始点を指定してください');
window.addEventListener('resize',resizePanels);window.addEventListener('pagehide',()=>{cancelInputGesture();s.autoSave();});document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelInputGesture();s.autoSave();}});setInterval(s.autoSave,2000);
document.addEventListener('keydown',e=>{if(e.target.matches('input,textarea')||document.querySelector('dialog[open]'))return;if(e.key==='Escape')t.cancel();if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();actions[e.shiftKey?'redo':'undo']();}});
