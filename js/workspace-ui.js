// Workspace preferences and loupe geometry. No document geometry is changed.
import {MAX_GRID_DIVISION} from './paper-grid.js?v=2.7.8';
export const DEFAULT_FAVORITES=Object.freeze(['draw','multi','move','vertexMove']);
export const FAVORITE_TOOLS=Object.freeze(['draw','extend','bisector','angleMulti','perpBisector','perpMulti','perpendicular','parallel','divide','ratio','split','select','multi','typeSelect','chain','copy','move','mirror','rotate','rotateMove','vertexMove','mergePoint','delete','paperMove','paperCopy','paperRotate','paperScale','paperSplit','paperJoin','paperRect','paperEdge','paperVertex','paperInsert','paperRemove','pan']);
export const LOUPE_ZOOMS=Object.freeze([2,3,4]);
// Keep the same integer limits for slider, typed value and shortcuts.
export function normalizeGridDivision(value,fallback=16){
 const n=(typeof value==='number'||typeof value==='string'&&value.trim()!=='')?Number(value):NaN;
 const safe=Number.isFinite(fallback)?fallback:16;
 return Math.min(MAX_GRID_DIVISION,Math.max(1,Math.round(Number.isFinite(n)?n:safe)));
}
export function normalizeFavorites(value){
 if(!Array.isArray(value)||value.length!==4)return null;
 if(!value.every(s=>s===''||FAVORITE_TOOLS.includes(s)))return null;
 const used=value.filter(Boolean);
 return new Set(used).size===used.length?[...value]:null;
}
export function setFavorite(slots,index,tool){
 if(!normalizeFavorites(slots)||!Number.isInteger(index)||index<0||index>=slots.length||!(tool===''||FAVORITE_TOOLS.includes(tool)))return null;
 const next=[...slots],previous=next[index],other=tool?next.indexOf(tool):-1;
 if(other>=0&&other!==index)next[other]=previous;
 next[index]=tool;return next;
}
export function workspacePreferences(settings={}){
 return {
  favorites:normalizeFavorites(settings.favorites),
  panelLayout:['normal','swapped'].includes(settings.panelLayout)?settings.panelLayout:null,
  showFavorites:typeof settings.showFavorites==='boolean'?settings.showFavorites:null,
  showLoupe:typeof settings.showLoupe==='boolean'?settings.showLoupe:null,
  loupeZoom:LOUPE_ZOOMS.includes(settings.loupeZoom)?settings.loupeZoom:null
 };
}
// Screen-space position; never alter canvas zoom, offset or snapped coordinates.
// Prefer above the pointer, then sides/below. Avoid covering the input point.
export function loupeLayout(p,width,height,magnification){
 if(!p||![p.x,p.y,width,height,magnification].every(Number.isFinite)||!LOUPE_ZOOMS.includes(magnification)||p.x<0||p.y<0||p.x>width||p.y>height)return null;
 const margin=8,gap=24,size=Math.floor(Math.min(156,width-2*margin,height-2*margin));
 if(size<88)return null;
 const clamp=(x,max)=>Math.min(Math.max(x,margin),max-margin-size);
 const candidates=[[p.x-size/2,p.y-size-gap],[p.x+gap,p.y-size/2],[p.x-size-gap,p.y-size/2],[p.x-size/2,p.y+gap]];
 for(const [rawX,rawY] of candidates){
  const x=clamp(rawX,width),y=clamp(rawY,height);
  const dx=Math.max(x-p.x,0,p.x-x-size),dy=Math.max(y-p.y,0,p.y-y-size);
  if(Math.hypot(dx,dy)<14)continue;
  const span=size/magnification;
  return {x,y,size,viewBox:[p.x-span/2,p.y-span/2,span,span].join(' ')};
 }
 return null;
}
