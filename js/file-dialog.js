import {setText,setLiteralText,getSourceText,localizedAlert} from './i18n.js?v=2.9.5';
// Preview/confirmation dialogs. No live geometry mutation before confirmation.
import {$,status} from './ui.js?v=2.9.5';
import {prepareCreaseImport,commitCreaseImport,projectData,download,exportName} from './storage.js?v=2.9.5';
import {makeCP,makeFOLD,validateCPBoundary,MAX_EXCHANGE_BYTES} from './exchange.js?v=2.9.5';
import {exportTarget,imagePlan,imageSVG,pngBlob} from './image-export.js?v=2.9.5';
import {SIZE,contentBounds} from './geometry.js?v=2.9.5';

let importSession=null,importReadId=0,exportSession=null,exportBusy=false;
const message=(id,text='')=>{setText($(id),text);};
const clearPreview=id=>{$(id).replaceChildren();};
const counts=lines=>['M','V','U'].map(t=>lines.reduce((n,l)=>n+(l.type===t),0));
const countText=(papers,lines)=>{
 const [m,v,u]=counts(lines);
 return '用紙 '+papers.length+'枚 ／ 山 '+m+'本・谷 '+v+'本・補助 '+u+'本';
};
const formatNumber=n=>String(Number(n.toFixed(2)));
function preview(id,plan){
 // Only internally generated numerical SVG and fixed colors are inserted.
 $(id).innerHTML=imageSVG(plan);
}
function clearImport(){
 importSession=null;importReadId++;
 clearPreview('importPreview');
}
function importOptions(){
 const mode=$('importScaleMode').value;
 return {mode,size:mode==='custom'?Number($('importSize').value)/100*SIZE:undefined};
}
function updateImport(){
 if(!importSession)return;
 const mode=$('importScaleMode').value;
 $('importCustomFields').hidden=mode!=='custom';
 message('importScaleHint',mode==='native'?'CP：中心と長辺400の座標基準。FOLD：0〜1の座標基準。元ファイルが別の単位の場合は縮尺を変更してください。':mode==='custom'?'展開図全体の長辺（用紙外の線も含む）を基準用紙に対する割合で指定します。':'縦横比と角度を維持して、展開図全体の長辺を基準用紙と同じ大きさにします。');
 $('importApply').disabled=true;importSession.prepared=null;clearPreview('importPreview');
 try{
  const prepared=prepareCreaseImport(importSession.source,importSession.filename,importOptions());
  const d=prepared.draft,b=contentBounds(d.lines,d.papers);
  const target=exportTarget(d,'all',{outside:true});
  preview('importPreview',imagePlan(target,{resolution:600}));
  message('importSummary',prepared.format+' ／ '+countText(d.papers,d.lines)+'\n表示範囲：'+formatNumber((b.x1-b.x0)/SIZE*100)+'% × '+formatNumber((b.y1-b.y0)/SIZE*100)+'%');
  message('importWarnings',[...prepared.warnings,'元のグリッド設定・実寸単位は引き継ぎません。'].join('\n'));
  importSession.prepared=prepared;$('importApply').disabled=false;
 }catch(e){message('importSummary','読み込み不可');message('importWarnings',e.message);}
}
export async function showImportFile(file,beforeRestore=()=>{}){
 if(!file)return false;
 const readId=++importReadId;
 try{
  if(file.size>MAX_EXCHANGE_BYTES)throw Error('ファイルが10MBを超えています');
  const source=await file.text();
  if(readId!==importReadId)return false;
  if(typeof source!=='string'||source.length>MAX_EXCHANGE_BYTES)throw Error('ファイルが10MBを超えています');
  const filename=file.name||'展開図';
  importSession={source,filename,beforeRestore,prepared:null};
  $('importName').value=filename.replace(/\.(cp|fold|json)$/i,'').trim().slice(0,100)||'展開図';
  $('importScaleMode').value='fit';$('importSize').value='100';
  setLiteralText($('importFilename'),filename);
  updateImport();
  if(!$('importDialog').open)$('importDialog').showModal();
  return true;
 }catch(e){if(readId===importReadId){status('読み込み失敗：'+e.message);localizedAlert('読み込み失敗：'+e.message);}return false;}
}
function applyImport(){
 if(!importSession?.prepared)return false;
 // Re-evaluate the current controls, even if the user never blurred an input.
 updateImport();if(!importSession.prepared)return false;
 const prepared=importSession.prepared;
 prepared.draft={...prepared.draft,name:$('importName').value.trim()||prepared.draft.name};
 if(!commitCreaseImport(prepared,importSession.beforeRestore)){
  message('importWarnings',getSourceText($('status')));return false;
 }
 $('importDialog').close();clearImport();return true;
}
const isImage=f=>f==='svg'||f==='png';
function getExportConfig(){
 const f=exportSession.format,scope=$('exportScope').value,aux=$('exportAux').checked;
 const target=exportTarget(exportSession.project,scope,{outside:isImage(f)&&$('exportOutside').checked});
 const options={aux,grid:isImage(f)&&$('exportGrid').checked,background:isImage(f)?$('exportBackground').value:'paper',
  lineWidth:isImage(f)?Number($('exportLineWidth').value):1.7,resolution:isImage(f)?Number($('exportResolution').value):600};
 return {f,scope,aux,target,options};
}
function updateExport(){
 if(!exportSession||exportBusy)return;
 $('exportApply').disabled=true;exportSession.plan=null;clearPreview('exportPreview');
 $('exportOutside').disabled=$('exportScope').value==='selected';
 try{
  const {f,scope,aux,target,options}=getExportConfig();
  const plan=imagePlan(target,options);preview('exportPreview',plan);
  message('exportSummary',countText(plan.papers,plan.lines)+(isImage(f)?'\n画像：'+plan.width+' × '+plan.height+' px':'\n交点と外周で分割して出力します。'));
  const warnings=[];
  if(exportSession.project.paperSettings?.some(p=>!p.visible))warnings.push('非表示の用紙も、出力対象に含まれる場合は出力されます。');
  if(f==='cp'){
   if(aux)warnings.push('補助線を拡張線種0として出力します。読み込み先のアプリによっては非対応です。');
   else if(target.lines.some(l=>l.type==='U'))warnings.push('標準CPでは補助線を出力しません。');
   validateCPBoundary(target.papers);
  }
  if(!isImage(f))warnings.push('実際の用紙内の線分のみ出力します。格子は含みません。');
  else if(scope==='selected')warnings.push('選択した用紙の外側は出力しません。');
  message('exportWarnings',warnings.join('\n'));exportSession.plan=plan;$('exportApply').disabled=false;
 }catch(e){message('exportSummary','出力不可');message('exportWarnings',e.message);}
}
export function showExportDialog(format){
 if(!['cp','fold','svg','png'].includes(format)||exportBusy)return;
 exportSession={format,project:projectData(),plan:null};
 message('exportHeading',format.toUpperCase()+'出力');
 $('exportTitle').value=exportSession.project.name;
 $('exportScope').value='all';$('exportScope').disabled=exportSession.project.papers.length===1;
 $('exportAux').checked=format!=='cp';
 $('exportImageFields').hidden=!isImage(format);
 $('exportOutside').checked=true;$('exportGrid').checked=false;
 $('exportBackground').value='paper';$('exportLineWidth').value='1.7';$('exportResolution').value='1200';
 updateExport();if(!$('exportDialog').open)$('exportDialog').showModal();
}
const exportControls=['exportTitle','exportScope','exportAux','exportOutside','exportGrid','exportBackground','exportLineWidth','exportResolution','exportCancel','exportApply'];
function setExportBusy(busy){
 exportBusy=busy;
 for(const id of exportControls)$(id).disabled=busy;
 if(!busy&&exportSession){
  $('exportScope').disabled=exportSession.project.papers.length===1;
  $('exportOutside').disabled=$('exportScope').value==='selected';
  $('exportApply').disabled=!exportSession.plan;
 }
 message('exportApply',busy?'生成中…':'ファイル出力');
}
async function applyExport(){
 if(!exportSession||exportBusy)return false;
 updateExport();if(!exportSession.plan)return false;
 const {f,scope,aux,target,options}=getExportConfig();
 const project=exportSession.project,plan=exportSession.plan;
 const title=$('exportTitle').value.trim()||project.name;
 const name=exportName(f,title+(scope==='selected'?'_用紙'+(target.paperIndex+1):''));
 try{
  setExportBusy(true);
  let data,mime;
  if(f==='cp'){data=makeCP(target.lines,target.papers,{aux});mime='text/plain;charset=utf-8';}
  else if(f==='fold'){data=JSON.stringify(makeFOLD(target.lines,target.papers,{aux}),null,2);mime='application/json';}
  else if(f==='svg'){data=imageSVG(plan);mime='image/svg+xml';}
  else{data=await pngBlob(imageSVG(plan),plan.width,plan.height);mime='image/png';}
  download(name,data,mime);status(f.toUpperCase()+'出力を開始しました');
  $('exportDialog').close();exportSession=null;return true;
 }catch(e){message('exportWarnings',e.message);status('出力失敗：'+e.message);return false;}
 finally{setExportBusy(false);}
}
export function bindFileDialogs(){
 for(const id of ['importScaleMode','importSize'])$(id).onchange=updateImport;
 $('importCancel').onclick=()=>{$('importDialog').close();clearImport();};
 $('importDialog').onclose=()=>{if(!$('importDialog').open&&importSession)clearImport();};
 $('importApply').onclick=applyImport;
 for(const id of ['exportScope','exportAux','exportOutside','exportGrid','exportBackground','exportLineWidth','exportResolution'])$(id).onchange=updateExport;
 $('exportCancel').onclick=()=>{if(!exportBusy){$('exportDialog').close();exportSession=null;}};
 $('exportDialog').oncancel=e=>{if(exportBusy)e.preventDefault();};
 $('exportDialog').onclose=()=>{if(!$('exportDialog').open&&!exportBusy)exportSession=null;};
 $('exportApply').onclick=applyExport;
}
