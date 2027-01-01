import {setText} from './i18n.js?v=2.9.8';
// UI text is centralized here where possible, for later translation.
export const $=id=>document.getElementById(id);
export const paperListOpen=()=>$('tools')?.hidden!==true&&document.querySelector('[data-panel="paper"]')?.hidden===false;
export const isPaperTool=tool=>['paperRect','paperEdge','paperVertex','paperInsert','paperRemove','paperMove','paperCopy','paperRotate','paperScale','paperSplit','paperJoin'].includes(tool);
export const labels={repair:'違反解消案',draw:'2点間の線分',extend:'線分延長',bisector:'角の二等分線',angleMulti:'角の多等分線',perpBisector:'垂直二等分線',perpMulti:'垂直多等分線',perpendicular:'垂線',parallel:'平行線',divide:'線分等分',ratio:'比率分割',split:'交点分割',select:'単一選択',multi:'複数選択',typeSelect:'属性別選択',chain:'連続線分選択',pan:'画面移動',vertexMove:'折り線の頂点移動',mergePoint:'分割点削除',delete:'線分削除',copy:'コピー',move:'移動',mirror:'対称コピー',rotate:'回転コピー',rotateMove:'回転',paperRect:'長方形の寸法',paperEdge:'辺を移動',paperVertex:'頂点を移動',paperInsert:'外周の頂点を追加',paperRemove:'外周の頂点を削除',paperMove:'用紙を移動',paperCopy:'用紙をコピー',paperRotate:'用紙を回転',paperScale:'用紙を拡大縮小',paperSplit:'用紙を分離',paperJoin:'用紙を接続'};
export const hints={repair:'交点・端点を指定してください',draw:'始点を指定',extend:'延長したい線分の端点側を選択',bisector:'角の1点目を指定',angleMulti:'角の1点目を指定',perpBisector:'1点目を指定',perpMulti:'等分する範囲の1点目を指定',perpendicular:'垂線が通る点を指定',parallel:'平行線が通る点を指定',divide:'等分する基準線分を選択',ratio:'内分する線分を選択',split:'交点で分割する線分を選択',select:'線分を1本選択',multi:'タップで個別選択・解除、ドラッグで範囲選択、空白タップで全解除',typeSelect:'線分または属性ボタンを指定、空白タップで全解除',chain:'連続線分の1本をタップ',pan:'ドラッグで画面を移動',vertexMove:'折り線の端点をドラッグ（接続する折り線も移動）',mergePoint:'削除する分割点をタップ（緑：統合可能、橙：保護）',delete:'削除する線分を選択',copy:'コピーの基準点を指定',move:'移動の基準点を指定',mirror:'対称軸の始点を指定',rotate:'角度と回数を設定し、回転中心を指定',rotateMove:'角度を設定し、回転中心を指定',paperRect:'4辺の座標を入力して寸法を適用',paperEdge:'外周の辺をドラッグして平行に移動',paperVertex:'外周の頂点をドラッグ',paperInsert:'外周の辺をタップして頂点を追加',paperRemove:'削除する外周の頂点をタップ',paperMove:'用紙をタップで選択、ドラッグで移動',paperCopy:'用紙をドラッグして折り線・グリッドごとコピー',paperRotate:'回転する用紙をタップし、角度を指定',paperScale:'基準の辺と拡大縮小する辺を指定、または倍率を入力',paperSplit:'選択中の用紙を切る直線を指定',paperJoin:'動かさない用紙の辺を指定'};
export const rangeSelectionTools=['multi','typeSelect','chain','move'];
const sourceSelectionTools=['copy','mirror','rotate','rotateMove'];
// Two-point mirror axes and in-place rotation keep their original workflow.
export const longPressCopy=(tool)=>$('copyPlacementMethod')?.value==='hold'&&
 (tool==='rotate'||(tool==='mirror'&&$('mirrorMethod')?.value!=='points'));
export const editSourceSelecting=(tool,pending)=>sourceSelectionTools.includes(tool)&&(longPressCopy(tool)||!pending?.source);
export const rangeSelectionActive=(tool,pending)=>rangeSelectionTools.includes(tool)||editSourceSelecting(tool,pending);
export const defaultRangeMode=tool=>['multi','move',...sourceSelectionTools].includes(tool)?'add':'replace';
export const creaseTypeLabels={M:'山折り',V:'谷折り',U:'補助線'};
export const rangeHitLabels={contain:'完全包含',cross:'交差'};
export const rangeModeLabels={replace:'置換',add:'追加',subtract:'除外'};
export const rangeHint=(hit,mode)=>rangeHitLabels[hit]+'・'+rangeModeLabels[mode]+'：範囲をドラッグ';
export function status(s){setText($('status'),s);setText($('toolHint'),s);}
// A category change delegates tool lifetime to the category controller.
// Hiding the overall sidebar is only a layout choice.
export function setOpenGroup(group){
 for(const el of document.querySelectorAll('[data-panel]'))el.hidden=el.dataset.panel!==group;
 for(const el of document.querySelectorAll('[data-group]'))el.setAttribute('aria-expanded',String(el.dataset.group===group));
}
export function bindPanels(onResize,onGroupChange=()=>{}){
 for(const b of document.querySelectorAll('[data-group]')){
  const p=document.querySelector('[data-panel="'+b.dataset.group+'"]');
  b.setAttribute('aria-expanded',String(!p.hidden));
  b.onclick=()=>{
   const opening=p.hidden;
   setOpenGroup(opening?b.dataset.group:null);
   onGroupChange(opening?b.dataset.group:null);
  };
 }
 const tools=$('tools'),settings=$('settings'),focus=$('focusToggle');
 const narrow=()=>innerWidth<=600;
 let restorePanels=null,wasNarrow=narrow();
 // One overlay at a time on phones, both docked on wider screens.
 if(wasNarrow){tools.hidden=true;settings.hidden=true;}
 function sync(){
  for(const [button,panel] of [[$('leftToggle'),tools],[$('rightToggle'),settings]]){
   button.setAttribute('aria-expanded',String(!panel.hidden));
   button.classList.toggle('active',!panel.hidden);
  }
  if(focus){
   const hidden=tools.hidden&&settings.hidden;
   setText(focus,hidden?'パネル表示':'集中表示');
   focus.setAttribute('aria-pressed',String(hidden));
   focus.classList.toggle('active',hidden);
  }
 }
 for(const [button,panel,other] of [[$('leftToggle'),tools,settings],[$('rightToggle'),settings,tools]]){
  button.onclick=()=>{
   panel.hidden=!panel.hidden;
   restorePanels=null;
   if(narrow()&&!panel.hidden)other.hidden=true;
   sync();onResize();
  };
 }
 if(focus)focus.onclick=()=>{
  if(tools.hidden&&settings.hidden){
   const previous=restorePanels||[false,narrow()];
   [tools.hidden,settings.hidden]=previous;
   if(narrow()&&!tools.hidden&&!settings.hidden)settings.hidden=true;
   restorePanels=null;
  }else{
   restorePanels=[tools.hidden,settings.hidden];
   tools.hidden=true;settings.hidden=true;
  }
  sync();onResize();
 };
 // On orientation change keep visibility choices, but prevent overlapping
 // panels when both were docked before entering the narrow layout.
 const resize=()=>{
  const now=narrow();
  if(now&&!wasNarrow&&!tools.hidden&&!settings.hidden)settings.hidden=true;
  wasNarrow=now;sync();onResize();
 };
 sync();return resize;
}
