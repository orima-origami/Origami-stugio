import {state,selectedLines} from './state.js';
import {SIZE,pt,clamp,dist} from './geometry.js';
import {measureRows,dimensionData,format,exact} from './measure.js';
import {$,labels} from './ui.js';
export const colors={M:'#e53935',V:'#2563eb',U:'#92979e',B:'#222'};
const ns='http://www.w3.org/2000/svg';
export function el(tag,attrs,parent){const node=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);parent?.appendChild(node);return node;}
export function svgLine(l,parent,color=colors[l.type],width=1.7,dash=''){return el('line',{x1:l.a.x,y1:l.a.y,x2:l.b.x,y2:l.b.y,stroke:color||'#888','stroke-width':width,'stroke-dasharray':dash,'vector-effect':'non-scaling-stroke','stroke-linecap':'round'},parent);}
export function dot(p,parent,color='#16b866',r=4){el('circle',{cx:p.x,cy:p.y,r:r/state.zoom,fill:color,stroke:'#fff','stroke-width':1,'vector-effect':'non-scaling-stroke'},parent);}
export const preview=()=>$('preview');
export const clearPreview=()=>preview().replaceChildren();
export const guide=l=>svgLine(l,preview(),'#8c9197',1.3,'5 4');
export const highlight=l=>svgLine(l,preview(),'#16b866',3);
export const ghost=l=>svgLine(l,preview(),colors[l.type],2.4,'5 3');
export const mark=(p,color)=>dot(p,preview(),color);
function label(p,text,color,parent){const margin=Math.min(20/state.zoom,SIZE/2),x=clamp(p.x,margin,SIZE-margin),y=clamp(p.y,margin,SIZE-margin);el('text',{x,y,fill:color,'font-size':12/state.zoom,'font-weight':650,'text-anchor':'middle','dominant-baseline':'middle','paint-order':'stroke',stroke:'#fff','stroke-width':3/state.zoom,'stroke-linejoin':'round'},parent).textContent=text;}
export function lengthLabel(a,b){label(pt((a.x+b.x)/2+10/state.zoom,(a.y+b.y)/2-15/state.zoom),format(dist(a,b)*state.grid/SIZE,4)+' grid','#168b55',preview());}
export function drawGrid(){const g=$('grid');g.replaceChildren();if(!state.showGrid)return;let d='';for(let i=1;i<state.grid;i++){const p=SIZE*i/state.grid;d+='M'+p+' 0V'+SIZE+'M0 '+p+'H'+SIZE+' ';}el('path',{d,stroke:'#dcdfe3','stroke-width':.65,'vector-effect':'non-scaling-stroke',fill:'none'},g);}
export function renderSelection(){const g=$('selection');g.replaceChildren();for(const l of selectedLines()){svgLine(l,g,'#16b866',3.6);dot(l.a,g,'#16b866',3);dot(l.b,g,'#16b866',3);} $('selectedCount').textContent=state.selected.size+'本';for(const b of document.querySelectorAll('[data-needs-selection]'))b.disabled=!state.selected.size;}
export function renderMeasurements(){const g=$('measureLayer');g.replaceChildren();const info=$('measureInfo');info.replaceChildren();info.hidden=!state.measure;if(!state.measure)return;const rows=measureRows();if(!rows.length)info.textContent='線分を選択してください';for(const [name,value,kind=''] of rows){const row=document.createElement('div');row.className='measureRow';const title=document.createElement('div');title.className='measureLabel';title.textContent=name;const v=document.createElement('div');v.className='measureValue '+kind;v.textContent=typeof value==='number'?format(value)+' grid':value;row.append(title,v);if(typeof value==='number'&&state.exact){const s=exact(value);if(s&&s!==format(value)){const e=document.createElement('div');e.className='measureExact';e.textContent='近似式：'+s;row.append(e);}}info.append(row);}renderDimensions();}
function renderDimensions(){const g=$('measureLayer');g.replaceChildren();const c={X:'#c78415',Y:'#2563eb',L:'#168b55'};for(const d of dimensionData()){if(d.a&&d.b)svgLine(d,g,c[d.kind],1.4,'5 3');if(d.text)label(d.pos,d.text,c[d.kind],g);}}
function drawMarks(){const g=$('markers');g.replaceChildren();for(const p of state.marks)el('circle',{cx:p.x,cy:p.y,r:8/state.zoom,stroke:p.color||'#ff6600','stroke-width':2.5,fill:'none','vector-effect':'non-scaling-stroke'},g);}
export function renderUI(){for(const b of document.querySelectorAll('[data-tool]'))b.classList.toggle('active',b.dataset.tool===state.tool);for(const b of document.querySelectorAll('[data-attribute]'))b.classList.toggle('active',b.dataset.attribute===state.attribute);$('activeTool').textContent=labels[state.tool]||state.tool;$('divisionOptions').hidden=state.tool!=='divide';$('ratioOptions').hidden=state.tool!=='ratio';$('rotateOptions').hidden=state.tool!=='rotate';$('lineCount').textContent=state.lines.length+'本';$('projectName').textContent=state.projectName;document.title=state.projectName+' – Origami Studio';for(const name of ['undo','redo'])document.querySelector('[data-action="'+name+'"]').disabled=!state[name].length;}
export function render(){const g=$('creases');g.replaceChildren();for(const l of state.lines)svgLine(l,g,colors[l.type]);renderSelection();renderMeasurements();drawMarks();renderUI();if(!state.marks.length)$('result').textContent='';}
export function transform(){ $('scene').setAttribute('transform','translate('+state.offset.x+' '+state.offset.y+') scale('+state.zoom+')');$('zoomLabel').textContent=Math.round(state.zoom/state.baseZoom*100)+'%';renderSelection();renderDimensions();drawMarks();}
export function local(e){const r=$('canvas').getBoundingClientRect();return pt(e.clientX-r.left,e.clientY-r.top);}
export const paperPoint=p=>pt((p.x-state.offset.x)/state.zoom,(p.y-state.offset.y)/state.zoom);
export function fit(){const r=$('canvas').getBoundingClientRect();if(!r.width||!r.height)return;state.zoom=Math.min(r.width,r.height)*.9/SIZE;state.baseZoom=state.zoom;state.offset=pt((r.width-SIZE*state.zoom)/2,(r.height-SIZE*state.zoom)/2);transform();}
export function zoomAt(factor,oldPoint,newPoint=oldPoint){const z=clamp(state.zoom*factor,state.baseZoom*.15,state.baseZoom*40),ratio=z/state.zoom;state.offset=pt(newPoint.x-(oldPoint.x-state.offset.x)*ratio,newPoint.y-(oldPoint.y-state.offset.y)*ratio);state.zoom=z;transform();}
export function zoomCenter(f){const r=$('canvas').getBoundingClientRect();zoomAt(f,pt(r.width/2,r.height/2));}
