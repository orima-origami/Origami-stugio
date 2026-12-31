// Scope and SVG/PNG image generation are independent of the live editor DOM.
import {SIZE,EPS,contentBounds,clipSegment,sameLine} from './geometry.js?v=2.7.10';
import {defaultPaperGrids,gridDomainsFor,gridLines} from './paper-grid.js?v=2.7.10';

const MAX_GRID_LINES=20000;
const COLORS={M:'#e53935',V:'#2563eb',U:'#92979e',B:'#222222'};
const err=message=>{throw Error(message);};
export function exportTarget(project,scope='all',{outside=false}={}){
 const index=project.activePaperIndex;
 if(scope!=='all'&&scope!=='selected')err('出力範囲が不正です');
 if(scope==='selected'&&(!Number.isInteger(index)||!project.papers[index]))err('対象用紙がありません');
 const papers=scope==='selected'?[project.papers[index]]:project.papers;
 const paperGrids=project.paperGrids||defaultPaperGrids(project.papers);
 const sets=project.gridMode==='fixed'?defaultPaperGrids(papers):scope==='selected'?[paperGrids[index]]:paperGrids;
 const lines=scope==='all'&&outside?project.lines:project.lines.flatMap(l=>{
  const clipped=[];
  for(const p of papers){
   const a=clipSegment(l,p);
   if(a&&!clipped.some(b=>sameLine(a,b)))clipped.push(a);
  }
  return clipped;
 });
 return {papers,lines,paperGrids:sets,gridExtended:project.gridExtended,division:project.division||16,
  paperIndex:scope==='selected'?index:null};
}
export function imagePlan(target,{grid=false,aux=true,background='paper',lineWidth=1.7,resolution=1200}={}){
 if(!['paper','white','transparent'].includes(background))err('背景設定が不正です');
 if(!Number.isFinite(lineWidth)||lineWidth<.5||lineWidth>8)err('線幅は0.5〜8です');
 if(![600,1200,2400,4096].includes(resolution))err('画像サイズが不正です');
 const lines=target.lines.filter(l=>aux||l.type!=='U');
 const b=contentBounds(lines,target.papers),w=b.x1-b.x0,h=b.y1-b.y0,span=Math.max(w,h);
 if(!Number.isFinite(span)||span<=EPS)err('出力範囲が不正です');
 // Width is relative to a 600px reference image of the same composition.
 const stroke=lineWidth*span/SIZE,pad=span*.025+stroke;
 const viewBox=[b.x0-pad,b.y0-pad,w+pad*2,h+pad*2],ratio=resolution/Math.max(viewBox[2],viewBox[3]);
 const width=Math.max(1,Math.round(viewBox[2]*ratio)),height=Math.max(1,Math.round(viewBox[3]*ratio));
 const gridSegments=[];
 if(grid){
  for(const l of gridLines(gridDomainsFor(target.papers,target.paperGrids,target.gridExtended),target.division)){
   if(gridSegments.length>=MAX_GRID_LINES)err('格子が多すぎます。グリッド表示をOFFにするか分割数を減らしてください');
   gridSegments.push(l);
  }
 }
 return {papers:target.papers,lines,gridSegments,viewBox,width,height,stroke,background,grid};
}
const n=x=>String(Number(x.toFixed(8)));
const point=p=>n(p.x)+','+n(p.y);
const path=lines=>lines.map(l=>'M'+point(l.a)+'L'+point(l.b)).join(' ');
export function imageSVG(plan){
 const [x,y,w,h]=plan.viewBox;
 const attrs='xmlns="http://www.w3.org/2000/svg" width="'+plan.width+'" height="'+plan.height+'" viewBox="'+plan.viewBox.map(n).join(' ')+'"';
 const parts=['<svg '+attrs+'>'];
 if(plan.background==='white')parts.push('<rect x="'+n(x)+'" y="'+n(y)+'" width="'+n(w)+'" height="'+n(h)+'" fill="#ffffff"/>');
 for(const p of plan.papers)parts.push('<polygon points="'+p.map(point).join(' ')+'" fill="'+(plan.background==='transparent'?'none':'#ffffff')+'"/>');
 const strokePath=(data,color,width)=>{if(data)parts.push('<path d="'+data+'" stroke="'+color+'" stroke-width="'+n(width)+'" fill="none" stroke-linecap="round" stroke-linejoin="round"/>');};
 strokePath(path(plan.gridSegments),'#d0d4da',plan.stroke*.4);
 for(const t of ['U','M','V','B'])strokePath(path(plan.lines.filter(l=>l.type===t)),COLORS[t],plan.stroke);
 for(const p of plan.papers)parts.push('<polygon points="'+p.map(point).join(' ')+'" fill="none" stroke="#222222" stroke-width="'+n(plan.stroke)+'" stroke-linejoin="round"/>');
 parts.push('</svg>');return parts.join('');
}
export async function pngBlob(markup,width,height){
 // The markup contains only internal numeric geometry and fixed colors.
 // No linked images, fonts or network resources can taint the canvas.
 const url=URL.createObjectURL(new Blob([markup],{type:'image/svg+xml;charset=utf-8'}));
 try{
  const image=new Image();
  await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('SVG画像を読み込めません'));image.src=url;});
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');if(!ctx)err('このブラウザではPNGを生成できません');
  ctx.drawImage(image,0,0,width,height);
  return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNGを生成できません')),'image/png'));
 }finally{URL.revokeObjectURL(url);}
}
