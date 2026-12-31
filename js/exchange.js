// Interchange formats, independent of UI/storage. Screen coordinates: y down.
// ORIPA CP: https://www.mitani.cs.tsukuba.ac.jp/ja/oripa/index.html
// FOLD 1.2: https://edemaine.github.io/fold/doc/spec.html
import {SIZE,EPS,MAX_PAPERS,pt,dist,sub,cross,dot,norm,validWorkPoint,normalizePapers,rectPaper,graph,inside,asPapers,boundary,lineDist,sameLine,segments,param} from './geometry.js?v=2.7.10';
import {overlapLength} from './topology.js?v=2.7.10';
export const MAX_EXCHANGE_BYTES=10*1024*1024;
export const MAX_EXCHANGE_EDGES=8000;
const CP_TYPES=['U','B','M','V'];
const CP_CODES={B:1,M:2,V:3,U:0};
const err=message=>{throw Error(message);};
const box=points=>points.reduce((b,p)=>({x0:Math.min(b.x0,p.x),y0:Math.min(b.y0,p.y),x1:Math.max(b.x1,p.x),y1:Math.max(b.y1,p.y)}),{x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity});
const numeric=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
// Native coordinates use the same conventional transforms as the writers.
// Arbitrary external units may exceed the app range; fit/custom are alternatives.
function fitPoints(points,format,options={}){
 if(!points.length)err('座標がありません');
 const b=box(points),w=b.x1-b.x0,h=b.y1-b.y0,k=Math.max(w,h);
 if(!Number.isFinite(k)||k<=0)err('座標範囲が不正です');
 const mode=options.mode??'fit';
 let result;
 if(mode==='native'){
  const scale=format==='CP'?SIZE/400:SIZE,ox=format==='CP'?SIZE/2:0,oy=format==='CP'?SIZE/2:SIZE;
  result=points.map(p=>pt(p.x*scale+ox,p.y*scale+oy));
 }else{
  const size=mode==='custom'?options.size:SIZE;
  if(!['fit','custom'].includes(mode)||!Number.isFinite(size)||size<60||size>6000)err('縮尺指定は10〜1000%の範囲です');
  result=points.map(p=>pt((p.x-b.x0)/k*size+(SIZE-w/k*size)/2,(p.y-b.y0)/k*size+(SIZE-h/k*size)/2));
 }
 if(result.some(p=>!validWorkPoint(p)||Math.abs(p.x)>6000||Math.abs(p.y)>6000))err('座標が作業範囲を超えています。基準範囲に収めるか縮尺を小さくしてください');
 return result;
}
function pointID(points,p){
 let i=points.findIndex(q=>dist(p,q)<=EPS);
 if(i<0){i=points.length;points.push(p);}
 return i;
}
function compactLoop(poly){
 // Exported boundary may be split at every crease. Keep actual corners.
 let changed=true;
 while(changed&&poly.length>3){
  changed=false;
  for(let i=0;i<poly.length;i++){
   const a=poly[(i+poly.length-1)%poly.length],b=poly[i],c=poly[(i+1)%poly.length],ac=sub(c,a),ab=sub(b,a);
   if(norm(ac)>EPS&&Math.abs(cross(ac,ab))/norm(ac)<=EPS&&dot(ab,sub(c,b))>=0){
    poly.splice(i,1);changed=true;break;
   }
  }
 }
 return poly;
}
function outlines(points,edges){
 const adj=new Map(),seen=new Set();
 for(const e of edges){
  const [a,b]=e.ids,key=a<b?a+','+b:b+','+a;
  if(seen.has(key))continue;
  seen.add(key);
  if(!adj.has(a))adj.set(a,[]);if(!adj.has(b))adj.set(b,[]);
  adj.get(a).push(b);adj.get(b).push(a);
 }
 if([...adj.values()].some(n=>n.length!==2))err('輪郭が閉じていないか、複数の輪郭が接触しています');
 const visited=new Set(),loops=[];
 for(const first of adj.keys()){
  if(visited.has(first))continue;
  const poly=[];let prev=-1,cur=first;
  do{
   if(visited.has(cur))err('輪郭が不正です');
   visited.add(cur);poly.push(points[cur]);
   const n=adj.get(cur);const next=n[0]===prev?n[1]:n[0];prev=cur;cur=next;
  }while(cur!==first);
  if(poly.length<3)err('輪郭の頂点が不足しています');
  loops.push(compactLoop(poly));if(loops.length>MAX_PAPERS)err('用紙は最大16枚です');
 }
 const result=normalizePapers(loops);
 if(!result)err('凹形状・穴・重なった用紙、または32頂点を超える外周には未対応です');
 return result;
}
function inferredPaper(points){
 const b=box(points),w=b.x1-b.x0,h=b.y1-b.y0;
 if(w<=EPS||h<=EPS){const span=Math.max(w,h),x=b.x0+w/2,y=b.y0+h/2;return [rectPaper(x-span/2,y-span/2,x+span/2,y+span/2)];}
 return [rectPaper(b.x0,b.y0,b.x1,b.y1)];
}
// Exact duplicate lines are removed; same-type overlapping segments are
// noded only along their common collinear interval, not across all crossings.
function tidyLines(lines,warnings){
 const unique=[];
 for(const l of lines){
  if(!unique.some(m=>m.type===l.type&&sameLine(l,m)))unique.push(l);
 }
 if(unique.length!==lines.length)warnings.add('同じ属性の重複線を整理しました');
 const cuts=unique.map(()=>[]);
 for(let i=0;i<unique.length;i++)for(let j=0;j<i;j++){
  const a=unique[i],b=unique[j];
  if(overlapLength(a,b)<=EPS)continue;
  if(a.type!==b.type)err('異なる属性の線分が重複しています');
  cuts[i].push(param(b.a,a),param(b.b,a));cuts[j].push(param(a.a,b),param(a.b,b));
  warnings.add('同じ属性の重複線を整理しました');
 }
 const result=[];
 for(let i=0;i<unique.length;i++){
  for(const l of segments(unique[i],cuts[i])){
   if(!cuts[i].length||!result.some(m=>m.type===l.type&&sameLine(l,m)))result.push(l);
   if(result.length>MAX_EXCHANGE_EDGES)err('整理後の線分数が上限を超えました');
  }
 }
 return result;
}
function finish(points,edges,warnings,format){
 const border=edges.filter(e=>e.type==='B');
 const papers=border.length?outlines(points,border):normalizePapers(inferredPaper(edges.flatMap(e=>e.ids.map(i=>points[i]))));
 if(!papers)err('推定した用紙が作業範囲を超えるか小さすぎます。縮尺を調整してください');
 if(!border.length)warnings.add('輪郭がないため、座標範囲から用紙を作成しました');
 const lines=tidyLines(edges.filter(e=>e.type!=='B').map(e=>({a:points[e.ids[0]],b:points[e.ids[1]],type:e.type})),warnings);
 if(lines.some(l=>!papers.some(p=>inside(l.a,p)&&inside(l.b,p))))warnings.add('用紙外または用紙をまたぐ線分も保持しました');
 return {format,papers,lines,warnings:[...warnings]};
}
export function readCP(source,options={}){
 const rows=source.replace(/^\uFEFF/,'').split(/\r?\n|\r/),raw=[],types=[],warnings=new Set();
 for(let i=0;i<rows.length;i++){
  const row=rows[i].replace(/(?:#|\/\/).*$/,'').trim();if(!row)continue;
  const p=row.split(/\s+/);
  if(p.length!==5||!p.every(x=>numeric.test(x)))err('CP '+(i+1)+'行目の形式が不正です');
  const [type,x,y,u,v]=p.map(Number);
  if(!Number.isInteger(type)||type<0||type>3||![x,y,u,v].every(Number.isFinite))err('CP '+(i+1)+'行目の線種または座標が不正です');
  raw.push(pt(x,y),pt(u,v));types.push(CP_TYPES[type]);
  if(types.length>MAX_EXCHANGE_EDGES)err('線分数が上限（8000本）を超えています');
 }
 const scaled=fitPoints(raw,'CP',options),points=[],edges=[];
 for(let i=0;i<types.length;i++){
  const a=pointID(points,scaled[i*2]),b=pointID(points,scaled[i*2+1]);
  if(a===b)err('長さがゼロまたは短すぎる線分があります');
  edges.push({ids:[a,b],type:types[i]});
 }
 return finish(points,edges,warnings,'CP');
}
const isObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const hasClass=(f,c)=>Array.isArray(f.frame_classes)&&f.frame_classes.includes(c);
function creaseFrame(root,warnings){
 if(!isObject(root))err('FOLDのJSON形式が不正です');
 if(root.format==='origami-studio-backup')err('JSONバックアップは「バックアップ復元」から読み込んでください');
 const frames=[root,...(Array.isArray(root.file_frames)?root.file_frames:[])];
 if(frames.length>1000)err('FOLDのフレーム数が多すぎます');
 function resolved(i,seen=new Set()){
  const f=frames[i];if(!isObject(f)||seen.has(i))err('FOLDのフレーム参照が不正です');
  if(i===0||f.frame_inherit!==true)return f;
  const p=f.frame_parent??0;if(!Number.isInteger(p)||p<0||p>=frames.length)err('FOLDの親フレームが不正です');
  seen.add(i);return {...resolved(p,seen),...f};
 }
 let index=hasClass(root,'creasePattern')?0:frames.findIndex(f=>isObject(f)&&hasClass(f,'creasePattern'));
 if(index<0&&!hasClass(root,'foldedForm')&&Array.isArray(root.vertices_coords))index=0;
 if(index<0)err('2D展開図のフレームが見つかりません');
 if(frames.length>1)warnings.add('複数フレームのうち展開図フレーム1件を読み込みました');
 return resolved(index);
}
export function readFOLD(source,options={}){
 let root;try{root=JSON.parse(source.replace(/^\uFEFF/,''));}catch{err('FOLDのJSONを解析できません');}
 const warnings=new Set(),f=creaseFrame(root,warnings);
 if(hasClass(f,'foldedForm')&&!hasClass(f,'creasePattern'))err('折りたたみ済みのモデルは未対応です');
 const coords=f.vertices_coords,indices=f.edges_vertices;
 if(!Array.isArray(coords)||!Array.isArray(indices)||!coords.length||!indices.length)err('FOLDに頂点・辺のデータがありません');
 if(indices.length>MAX_EXCHANGE_EDGES||coords.length>MAX_EXCHANGE_EDGES*2)err('FOLDの頂点または辺が多すぎます');
 const raw=coords.map(v=>{
  if(!Array.isArray(v)||v.length<2||v.length>3||!v.every(Number.isFinite))err('FOLDの頂点座標が不正です');
  if(v.length===3&&v[2]!==0)err('3Dの折りたたみ形状は未対応です');
  return pt(v[0],-v[1]);
 });
 const used=new Set();
 for(const pair of indices){
  if(!Array.isArray(pair)||pair.length!==2||pair.some(id=>!Number.isInteger(id)||id<0||id>=raw.length))err('FOLDの辺の頂点番号が不正です');
  pair.forEach(id=>used.add(id));
 }
 const points=[],usedIds=[...used],scaled=fitPoints(usedIds.map(i=>raw[i]),'FOLD',options);
 usedIds.forEach((id,i)=>points[id]=scaled[i]);
 const assigns=f.edges_assignment,angles=f.edges_foldAngle??f.edges_foldAngles,ef=f.edges_faces;
 for(const a of [assigns,angles])if(a!==undefined&&(!Array.isArray(a)||a.length!==indices.length))err('FOLDの辺属性の個数が不正です');
 if(angles&&angles.some(a=>a!==null&&(!Number.isFinite(a)||Math.abs(a)>180+1e-8)))err('FOLDの折り角度が不正です');
 const faceCounts=new Map(),edgeKey=(a,b)=>a<b?a+','+b:b+','+a;
 // When no assignments exist, topology can identify the material border.
 if(!assigns&&Array.isArray(f.faces_vertices)){
  let count=0;
  for(const face of f.faces_vertices){
   if(!Array.isArray(face)||face.length<3||face.some(i=>!Number.isInteger(i)||i<0||i>=raw.length))err('FOLDの面データが不正です');
   if((count+=face.length)>MAX_EXCHANGE_EDGES*8)err('FOLDの面データが多すぎます');
   for(let i=0;i<face.length;i++){const key=edgeKey(face[i],face[(i+1)%face.length]);faceCounts.set(key,(faceCounts.get(key)||0)+1);}
  }
 }
 const edges=indices.map((pair,i)=>{
  if(dist(points[pair[0]],points[pair[1]])<=EPS)err('長さがゼロまたは短すぎる辺があります');
  const angle=angles?.[i],assignment=assigns?.[i];
  const autoBoundary=Array.isArray(ef?.[i])?ef[i].filter(x=>Number.isInteger(x)&&x>=0).length===1:faceCounts.get(edgeKey(...pair))===1;
  let type=assignment===undefined||assignment===null?(autoBoundary?'B':angle<0?'M':angle>0?'V':'U'):typeof assignment==='string'?assignment.toUpperCase():'?';
  if(type==='C'||type==='J')err('切れ目（C）・結合辺（J）を含むFOLDは未対応です');
  if(!['B','M','V','U','F'].includes(type))err('未対応のFOLD辺属性があります：'+type);
  if(type==='U')warnings.add('未割り当ての折り線（U）を補助線として読み込みました');
  if(type==='F')type='U';
  if(typeof angle==='number'&&angle!==0){
   if((type==='M'&&angle>0)||(type==='V'&&angle<0)||type==='B'||type==='U')err('山谷属性と折り角度が矛盾しています');
   if(Math.abs(angle)!==180)warnings.add('折り角度は保持せず、山谷属性のみ読み込みました');
  }
  return {ids:pair,type};
 });
 return finish(points,edges,warnings,'FOLD');
}
export function readExchange(source,filename='',options={}){
 if(typeof source!=='string'||source.length>MAX_EXCHANGE_BYTES)err('展開図ファイルが10MBを超えています');
 const ext=filename.toLowerCase().split('.').pop(),body=source.replace(/^\uFEFF/,'').trimStart();
 if(ext==='fold'||ext==='json'||body.startsWith('{'))return readFOLD(source,options);
 return readCP(source,options);
}
// Both exports use the existing, clipped and intersection-split paper graph.
function exportGraph(lines,papers,aux){
 const g=graph(lines,{aux,border:true,paper:papers});
 if(g.edges.some(e=>e.conflict))err('異なる属性の重複線を修正してください');
 if(g.edges.length>MAX_EXCHANGE_EDGES)err('分割後の辺が8000本を超えています');
 outlines(g.points,g.edges.filter(e=>e.type==='B').map(e=>({ids:[e.a,e.b]})));
 return g;
}
export function makeFOLD(lines,papers,{aux=true}={}){
 const g=exportGraph(lines,papers,aux);
 return {file_spec:1.2,file_creator:'Origami Studio V2.7.4',file_classes:['singleModel'],frame_classes:['creasePattern'],vertices_coords:g.points.map(p=>[p.x/SIZE,1-p.y/SIZE]),edges_vertices:g.edges.map(e=>[e.a,e.b]),edges_assignment:g.edges.map(e=>e.type==='U'?'F':e.type),edges_foldAngle:g.edges.map(e=>e.type==='M'?-180:e.type==='V'?180:0)};
}
export function validateCPBoundary(papers){
 // CP has no vertex indices with which to distinguish touching sheets.
 const sheets=asPapers(papers);
 for(let i=0;i<sheets.length;i++)for(let j=0;j<i;j++){
  const a=boundary(sheets[i]),b=boundary(sheets[j]);
  if(a.some(l=>b.some(m=>lineDist(l.a,m)<=EPS||lineDist(m.a,l)<=EPS)))err('接触する複数用紙はCPで区別できません。FOLDを使用してください');
 }
 return true;
}
export function makeCP(lines,papers,{aux=false}={}){
 validateCPBoundary(papers);
 const g=exportGraph(lines,papers,aux),b=box(g.points),k=400/Math.max(b.x1-b.x0,b.y1-b.y0);
 const number=n=>String(Number(n.toFixed(9)));
 const pair=p=>number((p.x-b.x0)*k-(b.x1-b.x0)*k/2)+' '+number((p.y-b.y0)*k-(b.y1-b.y0)*k/2);
 return [...g.edges].sort((a,b)=>(b.type==='B')-(a.type==='B')).map(e=>CP_CODES[e.type]+' '+pair(g.points[e.a])+' '+pair(g.points[e.b])).join('\n')+'\n';
}
