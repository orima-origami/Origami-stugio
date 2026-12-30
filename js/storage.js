// Compatible with V1.3–1.8 localStorage and V1.8 JSON backup.
import {state,clearAnalysis,copy,restorePaperGrids} from './state.js?v=2.7.0';
import {SIZE,EPS,inside,bound,dist,normalizePaper,normalizePapers,setPapers,paperBounds,isDefaultPaper,validWorkPoint,contentBounds,pt} from './geometry.js?v=2.7.0';
import {$,status,defaultRangeMode} from './ui.js?v=2.7.0';
import {el,svgLine,colors,drawGrid,render,fit,clearPreview,renderMultiOptions,renderRangeOptions,renderQuickSettings,paperPoints} from './view.js?v=2.7.0';
import {normalizeParts} from './multidivision.js?v=2.7.0';
import {inputStatus} from './input.js?v=2.7.0';
import {resumeAfterReset} from './tools.js?v=2.7.0';
import {normalizePaperGrids,defaultPaperGrids,sameGridSets} from './paper-grid.js?v=2.7.0';
import {readExchange,makeCP,makeFOLD,MAX_EXCHANGE_BYTES} from './exchange.js?v=2.7.0';
export const KEYS={projects:'origami_projects_v1',draft:'origami_autosave_v1',measure:'origami_measure_settings_v1',input:'origami_input_v2'};
function read(key,fallback){try{const raw=localStorage.getItem(key);return raw===null?fallback:JSON.parse(raw);}catch(e){console.warn(e);return fallback;}}
function write(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch(e){status('保存できません。ブラウザ設定・空き容量を確認してください');return false;}}
export const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
export function normalize(p,draft=false){if(!p||!Array.isArray(p.lines))throw Error('作品データの形式が正しくありません');const papers=p.papers===undefined?normalizePapers([p.paper===undefined?normalizePaper():p.paper]):normalizePapers(p.papers);const activePaperIndex=Number.isInteger(p.activePaperIndex)&&p.activePaperIndex>=0&&p.activePaperIndex<papers?.length?p.activePaperIndex:0;const paper=papers?.[activePaperIndex];if(!paper)throw Error('用紙の外周が不正です');const paperGrids=normalizePaperGrids(p.paperGrids,papers);if(!paperGrids)throw Error('用紙グリッドのデータが不正です');const gridMode=p.gridMode==='fixed'?'fixed':'paper';const lines=p.lines.map(l=>{if(!l||!validWorkPoint(l.a)||!validWorkPoint(l.b)||(p.paper===undefined&&p.papers===undefined&&(!inside(l.a,paper)||!inside(l.b,paper)))||!['M','V','U','B'].includes(l.type)||dist(l.a,l.b)<EPS)throw Error('不正な折り線があります');return{a:pt(l.a.x,l.a.y),b:pt(l.b.x,l.b.y),type:l.type};});return{id:p.id!=null&&String(p.id)?String(p.id):draft?null:uid(),name:typeof p.name==='string'&&p.name.trim()?p.name.trim():'無題',lines,paper,papers,paperGrids,gridMode,activePaperIndex,gridExtended:p.gridExtended===true,division:Math.max(1,Math.min(128,Math.round(Number(p.division)||16))),showGrid:p.showGrid!==false,snap:p.snap!==false,updatedAt:typeof p.updatedAt==='string'?p.updatedAt:new Date().toISOString()};}
function getProjects(){const p=read(KEYS.projects,[]);if(!Array.isArray(p))throw Error('作品一覧データが不正です');return p.map(x=>normalize(x));}
const content=p=>JSON.stringify({name:p.name,lines:p.lines,paper:p.paper,papers:p.papers,paperGrids:p.paperGrids,gridMode:p.gridMode,activePaperIndex:p.activePaperIndex,gridExtended:p.gridExtended,division:p.division,showGrid:p.showGrid,snap:p.snap});
export const projectData=()=>({id:state.projectId,name:state.projectName,lines:copy(state.lines),paper:copy(state.paper),papers:copy(state.papers),paperGrids:copy(state.paperGrids),gridMode:state.gridMode,activePaperIndex:state.activePaperIndex,gridExtended:state.gridExtended,division:state.grid,showGrid:state.showGrid,snap:state.snap});
let lastDraft='';
export function autoSave(){const data=projectData(),json=JSON.stringify(data);if(json===lastDraft)return true;if(write(KEYS.draft,data)){lastDraft=json;return true;}return false;}
const SNAP_FLAGS=['showVertices','snapVertices','snapGrid','snapLines','gridAlways'];
function inputSettings(){
 return {allowOutside:state.allowOutside,preservePaperShape:state.preservePaperShape,rangeTypes:state.rangeTypes,rangeExpand:state.rangeExpand,rangeHit:state.rangeHit,chainSameType:state.chainSameType,alternateFolds:state.alternateFolds,angleParts:state.angleParts,perpParts:state.perpParts,showConstructionPoints:state.showConstructionPoints,autoSplit:state.autoSplit,overwriteLines:state.overwriteLines,inputMode:state.inputMode,fingerDraw:state.inputMode!=='pen',snapTolerance:state.snapTolerance,...Object.fromEntries(SNAP_FLAGS.map(id=>[id,state[id]]))};
}
export function applyInputSettings(settings){
 if(!settings||typeof settings!=='object')return;
 if(typeof settings.allowOutside==='boolean')state.allowOutside=settings.allowOutside;
 if(typeof settings.preservePaperShape==='boolean')state.preservePaperShape=settings.preservePaperShape;
 if(Array.isArray(settings.rangeTypes)&&settings.rangeTypes.every(t=>['M','V','U'].includes(t))){
  const types=['M','V','U'].filter(t=>settings.rangeTypes.includes(t));
  if(types.join('')!==state.rangeTypes.join('')){state.rangeTypes=types;state.rangeRevision++;}
 }
 if(typeof settings.rangeExpand==='boolean'&&state.rangeExpand!==settings.rangeExpand){state.rangeExpand=settings.rangeExpand;state.rangeRevision++;}
 if(['contain','cross'].includes(settings.rangeHit)&&state.rangeHit!==settings.rangeHit){state.rangeHit=settings.rangeHit;state.rangeRevision++;}
 if(typeof settings.chainSameType==='boolean'&&state.chainSameType!==settings.chainSameType){state.chainSameType=settings.chainSameType;state.rangeRevision++;}
 if(typeof settings.alternateFolds==='boolean')state.alternateFolds=settings.alternateFolds;
 for(const key of ['angleParts','perpParts'])if(Number.isFinite(settings[key]))state[key]=normalizeParts(settings[key]);
 if(typeof settings.showConstructionPoints==='boolean')state.showConstructionPoints=settings.showConstructionPoints;
 if(typeof settings.autoSplit==='boolean')state.autoSplit=settings.autoSplit;
 if(typeof settings.overwriteLines==='boolean')state.overwriteLines=settings.overwriteLines;
 if(['auto','pen','touch'].includes(settings.inputMode))state.inputMode=settings.inputMode;
 else if(typeof settings.fingerDraw==='boolean')state.inputMode=settings.fingerDraw?'touch':'pen';
 for(const id of SNAP_FLAGS)if(typeof settings[id]==='boolean')state[id]=settings[id];
 if(Number.isFinite(settings.snapTolerance))state.snapTolerance=Math.max(4,Math.min(30,Math.round(settings.snapTolerance)));
}
export function saveSettings(){write(KEYS.measure,{showMeasure:state.measure,showDimensions:state.dimensions,showExact:state.exact});write(KEYS.input,inputSettings());}
export function syncSnapControls(){
 for(const id of SNAP_FLAGS)$(id).checked=state[id];
 for(const id of ['snapVertices','snapGrid','snapLines','gridAlways','snapTolerance'])$(id).disabled=!state.snap||(id==='gridAlways'&&!state.snapGrid);
 $('snapTolerance').value=state.snapTolerance;$('snapToleranceValue').textContent=state.snapTolerance+' px';renderQuickSettings();
}
export function syncControls(){$('division').value=state.grid;$('showGrid').checked=state.showGrid;if($('gridMode'))$('gridMode').value=state.gridMode;if($('gridExtended'))$('gridExtended').checked=state.gridExtended;if($('allowOutside'))$('allowOutside').checked=state.allowOutside;if($('preservePaperShape'))$('preservePaperShape').checked=state.preservePaperShape;$('snap').checked=state.snap;$('showMeasure').checked=state.measure;$('showDimensions').checked=state.dimensions;$('showExact').checked=state.exact;$('inputMode').value=state.inputMode;syncSnapControls();if($('showConstructionPoints'))$('showConstructionPoints').checked=state.showConstructionPoints;if($('autoSplit'))$('autoSplit').checked=state.autoSplit;if($('overwriteLines'))$('overwriteLines').checked=state.overwriteLines;renderMultiOptions();renderRangeOptions();inputStatus();}
function restore(p){const d=normalize(p,true);clearAnalysis();setPapers(d.papers,d.activePaperIndex);restorePaperGrids(d.paperGrids);Object.assign(state,{lines:d.lines,gridMode:d.gridMode,gridExtended:d.gridExtended,projectId:d.id,projectName:d.name,grid:d.division,showGrid:d.showGrid,snap:d.snap,pending:null,marks:[],undo:[],redo:[],rangeMode:defaultRangeMode(state.tool),rangeRevision:state.rangeRevision+1});state.selected.clear();syncControls();clearPreview();drawGrid();render();resumeAfterReset(true);fit();autoSave();status('「'+d.name+'」を読み込みました');}
export function initializeStorage(){const m=read(KEYS.measure,{});state.measure=m?.showMeasure!==false;state.dimensions=m?.showDimensions!==false;state.exact=m?.showExact!==false;applyInputSettings(read(KEYS.input,{}));const draft=read(KEYS.draft,null);if(draft)try{restore(draft);}catch(e){status('自動保存を復元できません：'+e.message);}syncControls();}
function protectDraft(projects,suffix){const p=projectData();if((p.lines.length||p.papers.length>1||!isDefaultPaper(p.paper)||p.gridExtended||!sameGridSets(p.paperGrids,defaultPaperGrids(p.papers)))&&!projects.some(x=>content(x)===content(p))){projects.push({...p,id:uid(),name:p.name+suffix,updatedAt:new Date().toISOString()});return true;}return false;}
export function saveProject(){const name=prompt('作品名を入力してください',state.projectName);if(name===null||!name.trim())return;try{const projects=getProjects(),id=state.projectId||uid(),data={...projectData(),id,name:name.trim(),updatedAt:new Date().toISOString()};const i=projects.findIndex(p=>p.id===id);if(i<0)projects.push(data);else projects[i]=data;if(!write(KEYS.projects,projects))return;state.projectId=id;state.projectName=data.name;render();autoSave();status('「'+data.name+'」を保存しました');}catch(e){status(e.message);}}
export function newProject(){if(!confirm('新規作成しますか？未保存の作品は別作品として退避します。'))return;try{const projects=getProjects();if(protectDraft(projects,'（退避）')&&!write(KEYS.projects,projects))return;restore({name:'無題',id:null,lines:[],division:state.grid,showGrid:state.showGrid,snap:state.snap,gridMode:state.gridMode});status('新しい作品を作成しました');}catch(e){status(e.message);}}
const html=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
function button(text,fn,cls){const b=html('button',text,cls);b.onclick=fn;return b;}
function dialogClose(d){const a=html('div',null,'dialogActions');a.append(button('閉じる',()=>d.close()));d.append(a);}
export function showProjects(){try{const d=$('projectDialog'),projects=getProjects().sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));d.replaceChildren(html('h2','保存した作品'));if(!projects.length)d.append(html('p','保存された作品はありません'));for(const p of projects){const item=html('div',null,'projectItem'),b=contentBounds(p.lines,p.papers),thumb=el('svg',{width:65,height:65,viewBox:[b.x0,b.y0,b.x1-b.x0,b.y1-b.y0].join(' ')},item);for(const paper of p.papers)el('polygon',{points:paperPoints(paper),fill:'white',stroke:'#222','vector-effect':'non-scaling-stroke'},thumb);for(const l of p.lines)svgLine(l,thumb,colors[l.type],1);const info=html('div',p.name,'projectInfo');const date=new Date(p.updatedAt);info.append(html('small',Number.isNaN(date.getTime())?'更新日時不明':date.toLocaleString()));item.append(info,button('開く',()=>{if(!confirm('作品を開きます。未保存の内容は別作品に退避します。'))return;const ps=getProjects();if(protectDraft(ps,'（退避）')&&!write(KEYS.projects,ps))return;restore(p);d.close();}),button('削除',()=>{if(!confirm('「'+p.name+'」を削除しますか？'))return;if(!write(KEYS.projects,getProjects().filter(x=>x.id!==p.id)))return;if(state.projectId===p.id){state.projectId=null;autoSave();}showProjects();},'danger'));d.append(item);}dialogClose(d);if(!d.open)d.showModal();}catch(e){status(e.message);}}
export function download(name,data,mime){const blob=new Blob([data],{type:mime}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);}
export function svgDocument(){
 const b=contentBounds(state.lines),w=b.x1-b.x0,h=b.y1-b.y0;
 const out=el('svg',{xmlns:'http://www.w3.org/2000/svg',viewBox:[b.x0,b.y0,w,h].join(' '),width:w,height:h});
 for(const paper of state.papers)el('polygon',{points:paperPoints(paper),fill:'white',stroke:'black','vector-effect':'non-scaling-stroke'},out);
 for(const l of state.lines)svgLine(l,out);
 return out;
}
export function exportSVG(){download('crease-pattern.svg',new XMLSerializer().serializeToString(svgDocument()),'image/svg+xml');}
export const foldData=()=>makeFOLD(state.lines,state.papers);
export const cpData=()=>makeCP(state.lines,state.papers);
function exportName(extension){
 const name=state.projectName.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').trim().slice(0,100)||'crease-pattern';
 return name+'.'+extension;
}
export function exportFOLD(){try{download(exportName('fold'),JSON.stringify(foldData(),null,2),'application/json');status('FOLDを出力しました（実際の用紙内のみ）');}catch(e){status(e.message);alert(e.message);}}
export function exportCP(){
 try{
  const result=cpData();
  if(state.lines.some(l=>l.type==='U')&&!confirm('CPは標準の輪郭・山折り・谷折りのみ出力します。補助線は含みません。続けますか？'))return;
  download(exportName('cp'),result,'text/plain;charset=utf-8');status('CPを出力しました（用紙内の輪郭・山折り・谷折り）');
 }catch(e){status(e.message);alert(e.message);}
}
let exchangeReadId=0;
export async function importCreaseFile(file,beforeRestore=()=>{}){
 if(!file)return false;
 const readId=++exchangeReadId;
 try{
  if(file.size>MAX_EXCHANGE_BYTES)throw Error('ファイルが10MBを超えています');
  const source=await file.text();
  if(readId!==exchangeReadId)return false;
  const imported=readExchange(source,file.name||'');
  const name=(file.name||'展開図').replace(/\.(cp|fold|json)$/i,'').trim()||'展開図';
  const d=normalize({id:null,name,lines:imported.lines,papers:imported.papers,division:state.grid,showGrid:state.showGrid,snap:state.snap,gridMode:'paper',gridExtended:true},true);
  const counts=['M','V','U'].map(t=>d.lines.filter(l=>l.type===t).length);
  const message=[imported.format+'を読み込みますか？','作品：'+d.name,'用紙：'+d.papers.length+'枚 / 山折り：'+counts[0]+'本 / 谷折り：'+counts[1]+'本 / 補助線：'+counts[2]+'本','座標は縦横比を保って基準範囲に収めます。元のグリッド・縮尺は引き継ぎません。',...imported.warnings,'編集中の作品は別作品として退避します。'].join('\n');
  if(!confirm(message))return false;
  const projects=getProjects();
  if(protectDraft(projects,'（読込前の退避）')&&!write(KEYS.projects,projects))return false;
  // Persist the replacement first. A quota failure must leave the active
  // document untouched, including its history and analysis.
  if(!write(KEYS.draft,d))return false;
  beforeRestore();
  restore(d);
  status(imported.format+'読込完了：'+d.papers.length+'枚・'+d.lines.length+'本');
  return true;
 }catch(e){if(readId===exchangeReadId){status('読み込み失敗：'+e.message);alert('読み込み失敗：'+e.message);}return false;}
}
export function backupExport(){try{const data={format:'origami-studio-backup',formatVersion:6,appVersion:'2.7.0',exportedAt:new Date().toISOString(),paperSize:SIZE,projects:getProjects(),currentDraft:projectData(),settings:{measurement:{showMeasure:state.measure,showDimensions:state.dimensions,showExact:state.exact},input:inputSettings()}};download('origami_backup_'+new Date().toISOString().replace(/[:.]/g,'-')+'.json',JSON.stringify(data,null,2),'application/json');status('バックアップを出力しました');}catch(e){status(e.message);}}
export function validateBackup(data){if(data?.format!=='origami-studio-backup'||![1,2,3,4,5,6].includes(data.formatVersion)||data.paperSize!==SIZE||!Array.isArray(data.projects))throw Error('未対応のバックアップ形式です');return{projects:data.projects.map(p=>normalize(p)),currentDraft:data.currentDraft?normalize(data.currentDraft,true):null,settings:data.settings||{},exportedAt:data.exportedAt,appVersion:data.appVersion};}
function restoreBackup(data,withDraft,withSettings){try{const projects=getProjects(),ids=new Map();let added=0,skipped=0;for(const p of data.projects){const existing=projects.find(x=>x.id===p.id);let next={...p};if(existing&&content(existing)!==content(p)){next.id=uid();next.name+='（復元）';}const dupe=projects.find(x=>content(x)===content(next));if(dupe){ids.set(p.id,dupe.id);skipped++;continue;}while(projects.some(x=>x.id===next.id))next.id=uid();projects.push(next);ids.set(p.id,next.id);added++;}if(withDraft&&data.currentDraft)protectDraft(projects,'（復元前の退避）');if(!write(KEYS.projects,projects))return false;if(withDraft&&data.currentDraft)restore({...data.currentDraft,id:ids.get(data.currentDraft.id)||null});if(withSettings){const m=data.settings.measurement;if(m){if(typeof m.showMeasure==='boolean')state.measure=m.showMeasure;if(typeof m.showDimensions==='boolean')state.dimensions=m.showDimensions;if(typeof m.showExact==='boolean')state.exact=m.showExact;}state.pending=null;state.rangeMode=defaultRangeMode(state.tool);state.rangeRevision++;clearPreview();applyInputSettings(data.settings.input);syncControls();saveSettings();render();resumeAfterReset(true);}autoSave();status('復元完了：'+added+'作品追加・'+skipped+'作品重複省略');return true;}catch(e){status('復元失敗：'+e.message);return false;}}
function checkbox(label,checked,disabled=false){const l=html('label',null,'check'),input=document.createElement('input');input.type='checkbox';input.checked=checked;input.disabled=disabled;l.append(input,document.createTextNode(label));return{l,input};}
function showBackup(data){const d=$('backupDialog'),summary=html('div',null,'backupSummary');for(const s of ['保存作品：'+data.projects.length+'件','編集中：'+(data.currentDraft?.name||'なし'),'バージョン：'+(data.appVersion||'不明')])summary.append(html('div',s));const draft=checkbox('編集中の作品も復元する',false,!data.currentDraft),settings=checkbox('設定も復元する',true);const actions=html('div',null,'dialogActions');actions.append(button('キャンセル',()=>d.close()),button('復元する',()=>{if(restoreBackup(data,draft.input.checked,settings.input.checked))d.close();}));d.replaceChildren(html('h2','バックアップ復元'),summary,draft.l,settings.l,html('p','既存作品は保持します。未保存の編集中作品は、置き換える前に別作品へ退避します。'),actions);if(!d.open)d.showModal();}
export async function backupRead(file){if(!file)return;try{if(file.size>20*1024*1024)throw Error('ファイルが20MBを超えています');showBackup(validateBackup(JSON.parse(await file.text())));}catch(e){status('読み込み失敗：'+e.message);alert('読み込み失敗：'+e.message);}}
