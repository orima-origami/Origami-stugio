import {state,history} from './state.js';
import {checkTheorem} from './geometry.js';
import {$,status,bindPanels} from './ui.js';
import * as v from './view.js';
import * as t from './tools.js';
import * as s from './storage.js';
import {bindInput} from './input.js';
function theorem(mode){const r=checkTheorem(state.lines,mode);state.marks=r.bad.map(p=>({...p,color:mode==='M'?'#ff6600':'#9c36e0'}));v.render();$('result').textContent=r.conflict?'山谷の異なる折り線が重複しています':(mode==='M'?'前川定理':'川崎定理')+'：'+r.checked.length+'頂点、違反 '+r.bad.length+'箇所。'+(r.checked.length&&!r.bad.length?'局所条件を満たしています。':'');status($('result').textContent);}
const actions={undo:()=>{if(history('undo')){v.clearPreview();v.render();status('元に戻しました');}},redo:()=>{if(history('redo')){v.clearPreview();v.render();status('やり直しました');}},cancel:t.cancel,fit:v.fit,zoomIn:()=>v.zoomCenter(1.25),zoomOut:()=>v.zoomCenter(.8),maekawa:()=>theorem('M'),kawasaki:()=>theorem('K'),clearMarks:()=>{state.marks=[];v.render();$('result').textContent='';},newProject:s.newProject,saveProject:s.saveProject,loadProject:s.showProjects,svg:s.exportSVG,fold:s.exportFOLD,backup:s.backupExport,restore:()=>{$('backupFileInput').value='';$('backupFileInput').click();}};
for(const b of document.querySelectorAll('[data-action]'))b.onclick=()=>{const a=b.dataset.action;(actions[a]||(()=>t.edit(a)))();if(b.closest('.fileMenu'))b.closest('.fileMenu').open=false;};
for(const b of document.querySelectorAll('[data-tool]'))b.onclick=()=>t.setTool(b.dataset.tool);
for(const b of document.querySelectorAll('[data-attribute]'))b.onclick=()=>t.setAttribute(b.dataset.attribute);
$('division').onchange=()=>{state.grid=Math.max(1,Math.min(128,Math.round(Number($('division').value)||16)));$('division').value=state.grid;v.drawGrid();v.renderMeasurements();s.autoSave();};
for(const [id,key] of [['showGrid','showGrid'],['snap','snap'],['showMeasure','measure'],['showDimensions','dimensions'],['showExact','exact']])$(id).onchange=()=>{state[key]=$(id).checked;v.drawGrid();v.renderMeasurements();s.autoSave();s.saveSettings();};
$('fingerDraw').onchange=s.saveSettings;
$('backupFileInput').onchange=async e=>{await s.backupRead(e.target.files[0]);e.target.value='';};
bindPanels(v.fit);bindInput();s.initializeStorage();v.drawGrid();v.render();requestAnimationFrame(v.fit);
window.addEventListener('resize',v.fit);window.addEventListener('pagehide',s.autoSave);document.addEventListener('visibilitychange',()=>{if(document.hidden)s.autoSave();});setInterval(s.autoSave,2000);
document.addEventListener('keydown',e=>{if(e.target.matches('input,textarea')||document.querySelector('dialog[open]'))return;if(e.key==='Escape')t.cancel();if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();actions[e.shiftKey?'redo':'undo']();}});
