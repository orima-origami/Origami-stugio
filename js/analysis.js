// Derive compact, sortable diagnostics from the immutable analysis report.
// Neither navigation nor diagnostic data changes the crease pattern.
export function analysisIssues(reports,modes){
 const report=reports[modes[0]];
 if(!report)return [];
 const issues=[];
 for(const d of report.details){
  const failures=modes.filter(m=>m==='M'?d.maekawa==='fail':d.kawasaki==='fail');
  if(failures.length)issues.push({...d,kind:'vertex',failures,key:'v:'+d.sheetIndex+':'+d.point.x+':'+d.point.y});
 }
 for(const d of report.conflicts)issues.push({...d,kind:'overlap',key:'o:'+d.sheetIndex+':'+d.a.x+':'+d.a.y+':'+d.b.x+':'+d.b.y});
 return issues.sort((a,b)=>a.sheetIndex-b.sheetIndex||a.point.y-b.point.y||a.point.x-b.point.x||a.kind.localeCompare(b.kind));
}
const nice=n=>String(Number(n.toFixed(3)));
const deg=a=>nice(a*180/Math.PI)+'°';
export function analysisRows(issue,modes,grid=16){
 if(!issue)return [];
 const p=issue.point,rows=[
  ['対象用紙',String(issue.sheetIndex+1)],
  ['基準グリッド座標（右・下が正）', '('+nice(p.x*grid/600)+', '+nice(p.y*grid/600)+')']
 ];
 if(issue.kind==='overlap'){
  rows.push(['重複線','山谷の異なる折り線が重複しています。']);
  rows.push(['判定への影響','重複部分の山谷を確定できません。']);
  return rows;
 }
 rows.push(['接続する折り線の本数',String(issue.degree)]);
 if(modes.includes('M')){
  rows.push(['前川定理',issue.maekawa==='pass'?'条件を満たす':issue.maekawa==='unknown'?'判定保留':'条件違反']);
  rows.push(['山折り',String(issue.mountain)],['谷折り',String(issue.valley)]);
  if(issue.ambiguous)rows.push(['山谷未確定',String(issue.ambiguous)]);
  if(!issue.ambiguous)rows.push(['山谷の本数差',String(Math.abs(issue.mountain-issue.valley))+' / 2']);
  if(issue.maekawa==='fail')rows.push(['違反理由',issue.ambiguous?'山谷未確定の線をどちらに設定しても本数差を2にできません。':'山折りと谷折りの本数差が2ではありません。']);
 }
 if(modes.includes('K')){
  rows.push(['川崎定理',issue.kawasaki==='pass'?'条件を満たす':'条件違反']);
  if(issue.alternating){
   rows.push(['交互の角度和 A',deg(issue.alternating[0])+' / 180°'],['交互の角度和 B',deg(issue.alternating[1])+' / 180°']);
   if(issue.kawasaki==='fail')rows.push(['違反理由','交互の角度和が180°ではありません。']);
  }else rows.push(['違反理由','折り線の本数が奇数です。']);
  rows.push(['頂点周囲の角度',issue.sectors.map(deg).join(' / ')]);
 }
 return rows;
}
