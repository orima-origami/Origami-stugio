// UI text is centralized here where possible, for later translation.
export const $=id=>document.getElementById(id);
// Collapsing a list leaves its current workflow active; opening a
// different group changes the workflow. The side-panel toggle is visual only.
let activeGroup='draw';
export const inEditWorkflow=()=>activeGroup==='edit';
export const labels={draw:'2点間の線分',extend:'線分延長',bisector:'角の二等分線',angleMulti:'角の多等分線',perpBisector:'垂直二等分線',perpMulti:'垂直多等分線',perpendicular:'垂線',parallel:'平行線',divide:'線分等分',ratio:'比率分割',split:'交点分割',select:'単一選択',multi:'複数選択',range:'範囲選択',typeSelect:'属性別選択',chain:'連続線分選択',pan:'画面移動',mergePoint:'分割点削除',delete:'線分削除',copy:'コピー',move:'移動',mirror:'対称コピー',rotate:'回転コピー',rotateMove:'回転'};
export const hints={draw:'始点を指定',extend:'延長したい線分の端点側を選択',bisector:'角の1点目を指定',angleMulti:'角の1点目を指定',perpBisector:'1点目を指定',perpMulti:'等分する範囲の1点目を指定',perpendicular:'垂線が通る点を指定',parallel:'平行線が通る点を指定',divide:'等分する基準線分を選択',ratio:'内分する線分を選択',split:'交点で分割する線分を選択',select:'線分を1本選択',multi:'タップで個別選択・解除、ドラッグで範囲選択、空白タップで全解除',range:'指・ペン・マウスで範囲をドラッグ',typeSelect:'線分または属性ボタンを指定',chain:'連続線分の1本をタップ',pan:'ドラッグで画面を移動',mergePoint:'削除する分割点をタップ（緑：統合可能、橙：保護）',delete:'削除する線分を選択',copy:'コピーの基準点を指定',move:'移動の基準点を指定',mirror:'対称軸の始点を指定',rotate:'角度と回数を設定し、回転中心を指定',rotateMove:'角度を設定し、回転中心を指定'};
export const rangeSelectionTools=['range','multi'];
export const selectionModeTools=[...rangeSelectionTools,'typeSelect','chain'];
export const defaultRangeMode=tool=>tool==='multi'?'add':'replace';
export const creaseTypeLabels={M:'山折り',V:'谷折り',U:'補助線'};
export const rangeHitLabels={contain:'完全包含',cross:'交差'};
export const rangeModeLabels={replace:'置換',add:'追加',subtract:'除外'};
export const rangeHint=(hit,mode)=>rangeHitLabels[hit]+'・'+rangeModeLabels[mode]+'：範囲をドラッグ';
export function status(s){$('status').textContent=s;$('toolHint').textContent=s;}
export function bindPanels(onResize,onOpenGroup=()=>{}){for(const b of document.querySelectorAll('[data-group]')){const p=document.querySelector('[data-panel="'+b.dataset.group+'"]');b.setAttribute('aria-expanded',String(!p.hidden));b.onclick=()=>{const opening=p.hidden;for(const el of document.querySelectorAll('[data-panel]'))el.hidden=true;for(const el of document.querySelectorAll('[data-group]'))el.setAttribute('aria-expanded','false');p.hidden=!opening;b.setAttribute('aria-expanded',String(opening));if(opening){activeGroup=b.dataset.group;onOpenGroup(activeGroup);}};}for(const [button,panel] of [['leftToggle','tools'],['rightToggle','settings']]){$(button).onclick=()=>{$(panel).hidden=!$(panel).hidden;requestAnimationFrame(onResize);};}if(innerWidth<=600)$('settings').hidden=true;}
