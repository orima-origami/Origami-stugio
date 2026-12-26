// Pure geometric functions. Coordinates use a 600×600 square, y downward.
export const SIZE=600, EPS=1e-4;
export const pt=(x,y)=>({x,y}), add=(a,b)=>pt(a.x+b.x,a.y+b.y), sub=(a,b)=>pt(a.x-b.x,a.y-b.y), mul=(a,k)=>pt(a.x*k,a.y*k);
export const dot=(a,b)=>a.x*b.x+a.y*b.y, cross=(a,b)=>a.x*b.y-a.y*b.x, norm=a=>Math.hypot(a.x,a.y), dist=(a,b)=>norm(sub(a,b)), normal=a=>pt(-a.y,a.x);
export const unit=a=>norm(a)>EPS?mul(a,1/norm(a)):null;
export const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)), lerp=(a,b,t)=>add(a,mul(sub(b,a),t));
export const inside=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=-EPS&&p.x<=SIZE+EPS&&p.y>=-EPS&&p.y<=SIZE+EPS;
export const bound=p=>pt(clamp(p.x,0,SIZE),clamp(p.y,0,SIZE));
export const line=(a,b,type='M')=>({a:bound(a),b:bound(b),type});
export const equal=(a,b)=>dist(a,b)<EPS;
export const sameLine=(a,b)=>(equal(a.a,b.a)&&equal(a.b,b.b))||(equal(a.a,b.b)&&equal(a.b,b.a));
export function param(p,l){const d=sub(l.b,l.a),q=dot(d,d);return q<EPS*EPS?0:dot(sub(p,l.a),d)/q;}
export const project=(p,l)=>lerp(l.a,l.b,clamp(param(p,l)));
export const lineDist=(p,l)=>dist(p,project(p,l));
export function intersection(l,m){const r=sub(l.b,l.a),s=sub(m.b,m.a),det=cross(r,s);if(Math.abs(det)<1e-10)return null;const q=sub(m.a,l.a),t=cross(q,s)/det,u=cross(q,r)/det;return t>=-1e-8&&t<=1+1e-8&&u>=-1e-8&&u<=1+1e-8?lerp(l.a,l.b,clamp(t)):null;}
export function clip(p,dir,ray=false,type='M'){const d=unit(dir);if(!d)return null;let lo=ray?0:-Infinity,hi=Infinity;for(const k of ['x','y']){if(Math.abs(d[k])<1e-10){if(p[k]<-EPS||p[k]>SIZE+EPS)return null;continue;}const a=-p[k]/d[k],b=(SIZE-p[k])/d[k];lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));}return hi-lo>EPS?line(add(p,mul(d,lo)),add(p,mul(d,hi)),type):null;}
export function bisector(a,b,c){const u=unit(sub(a,b)),v=unit(sub(c,b));if(!u||!v||norm(sub(u,v))<1e-7)return null;const sum=add(u,v);return norm(sum)<1e-7?{origin:b,dir:normal(u),straight:true}:{origin:b,dir:sum,straight:false};}
export function perpBisector(a,b,type){return clip(lerp(a,b,.5),normal(sub(b,a)),false,type);}
export function reflect(p,a,b){const d=sub(b,a),q=dot(d,d);return q<EPS*EPS?p:sub(mul(add(a,mul(d,dot(sub(p,a),d)/q)),2),p);}
export function rotate(p,c,degrees){const a=degrees*Math.PI/180,d=sub(p,c);return add(c,pt(d.x*Math.cos(a)-d.y*Math.sin(a),d.x*Math.sin(a)+d.y*Math.cos(a)));}
export function splitParams(l,source,index=-1){const ts=[];const push=p=>{if(p&&lineDist(p,l)<EPS){const t=param(p,l);if(t>0&&t<1)ts.push(t);}};source.forEach((m,i)=>{if(i!==index){push(intersection(l,m));push(m.a);push(m.b);}});return ts;}
export function segments(l,ts){const length=dist(l.a,l.b);if(length<EPS)return [];const sorted=[0,...ts.filter(t=>Number.isFinite(t)&&t>0&&t<1),1].sort((a,b)=>a-b);const keep=[0];for(const t of sorted.slice(1,-1))if((t-keep.at(-1))*length>EPS&&(1-t)*length>EPS)keep.push(t);keep.push(1);return keep.slice(1).map((t,i)=>line(lerp(l.a,l.b,keep[i]),lerp(l.a,l.b,t),l.type));}
export function splitAll(source){const result=[];source.forEach((l,i)=>segments(l,splitParams(l,source,i)).forEach(s=>{if(!result.some(m=>m.type===s.type&&sameLine(m,s)))result.push(s);}));return result;}
export const boundary=()=>[line(pt(0,0),pt(SIZE,0),'B'),line(pt(SIZE,0),pt(SIZE,SIZE),'B'),line(pt(SIZE,SIZE),pt(0,SIZE),'B'),line(pt(0,SIZE),pt(0,0),'B')];
export function graph(source,{aux=false,border=false}={}){const all=splitAll([...source.filter(l=>aux||l.type!=='U'),...(border?boundary():[])]);const points=[],edges=[];const id=p=>{let i=points.findIndex(q=>equal(p,q));if(i<0){i=points.length;points.push(p);}return i;};for(const l of all){const a=id(l.a),b=id(l.b);if(a===b)continue;const e=edges.find(e=>(e.a===a&&e.b===b)||(e.a===b&&e.b===a));if(e){if(l.type==='B'||e.type==='B'){e.type='B';e.conflict=false;}else if(e.type!==l.type)e.conflict=true;}else edges.push({a,b,type:l.type,conflict:false});}return{points,edges};}
export function checkTheorem(source,mode){const g=graph(source);const bad=[],checked=[];for(let i=0;i<g.points.length;i++){const p=g.points[i];if(p.x<=EPS||p.x>=SIZE-EPS||p.y<=EPS||p.y>=SIZE-EPS)continue;const es=g.edges.filter(e=>e.a===i||e.b===i);if(!es.length)continue;checked.push(p);let valid=false;if(mode==='M'){valid=Math.abs(es.filter(e=>e.type==='M').length-es.filter(e=>e.type==='V').length)===2;}else if(es.length%2===0){const angles=es.map(e=>{const q=sub(g.points[e.a===i?e.b:e.a],p);return Math.atan2(q.y,q.x);}).sort((a,b)=>a-b);let sum=0;for(let j=0;j<angles.length;j+=2)sum+=angles[j+1]-angles[j];valid=Math.abs(sum-Math.PI)<1e-4;}if(!valid)bad.push(p);}return{bad,checked,conflict:g.edges.some(e=>e.conflict)};}
