// Japanese is the source locale. Display-only strings never enter geometry.
import {english,englishTemplates} from './i18n-en.js?v=2.8.0';
const rows=source=>source.trimEnd().split('\n').filter(s=>s.includes('\t')).map(s=>[s.slice(0,s.indexOf('\t')),s.slice(s.indexOf('\t')+1)]);
export const catalog=new Map(rows(english));
const escapeRegex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const templates=rows(englishTemplates).map(([source,target])=>{
 const ids=[];let length=0,end=0,pattern='';
 for(const m of source.matchAll(/\{(\d+)(#?)\}/g)){
  const literal=source.slice(end,m.index);length+=literal.length;pattern+=escapeRegex(literal)+(m[2]?'(-?\\d+(?:\\.\\d+)?)':(source.includes('範囲をドラッグ')||source.includes('を長押し'))?'([^。]+?)':'(.+?)');ids.push(Number(m[1]));end=m.index+m[0].length;
 }
 length+=source.length-end;pattern+=escapeRegex(source.slice(end));
 return {source,target,ids,regex:new RegExp('^'+pattern+'$','u'),length};
}).sort((a,b)=>b.length-a.length);
let language='ja';
const japanese=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
export const getLanguage=()=>language;
export const supportedLanguages=Object.freeze(['ja','en']);
function englishText(source,depth=0){
 if(!japanese.test(source)||depth>10)return source;
 if(catalog.has(source))return catalog.get(source);
 if(source.includes('\n'))return source.split('\n').map(s=>englishText(s,depth+1)).join('\n');
 for(const {regex,ids,target} of templates){
  const m=source.match(regex);if(!m)continue;
  const values=new Map(ids.map((id,i)=>[id,m[i+1]]));
  return target.replace(/\{(\d+)(:t)?\}/g,(_,i,t)=>t?englishText(values.get(Number(i)),depth+1):values.get(Number(i)));
 }
 // Compound status messages, preserving unknown values rather than guessing.
 if(source.endsWith('）')){
  const i=source.lastIndexOf('（');
  if(i>=0){const a=source.slice(0,i),b=source.slice(i+1,-1),suffix=source.slice(i);
   if(catalog.has(suffix))return englishText(a,depth+1)+catalog.get(suffix);
   const translated=englishText(b,depth+1);
   if(translated!==b)return (a?englishText(a,depth+1)+' ':'')+'('+translated+')';
  }
 }
 if(source.includes('。')){
  const fragments=source.split('。');
  const translated=fragments.map(s=>catalog.has(s+'。')?catalog.get(s+'。'):englishText(s,depth+1));
  if(translated.some((s,i)=>s!==fragments[i]))return translated.map((s,i)=>s?(s.replace(/[.!?]$/,'')+(i<fragments.length-1?'.':'')):'').join(' ').trim();
 }
 for(const separator of ['：','／','・']){
  if(source.includes(separator)){
   const items=source.split(separator),translated=items.map(s=>englishText(s,depth+1));
   if(translated.some((s,i)=>s!==items[i]))return translated.join(separator==='：'?': ':separator==='／'?' / ':' · ');
  }
 }
 // Preserve surrounding whitespace and the disclosure triangle in menus.
 const match=source.match(/^(\s*)(.*?)(\s*[▾▸]?\s*)$/u);
 if(match&&match[2]!==source&&match[2])return match[1]+englishText(match[2],depth+1)+match[3];
 return source;
}
export function tr(source,locale=language){
 const raw=String(source??'');return locale==='en'?englishText(raw):raw;
}
// Record original strings once, so EN -> JA is lossless and repeated switching
// cannot translate translations. Dynamic nodes are weakly referenced.
const rawText=new WeakMap(),translatedText=new WeakMap(),staticText=[],staticAttributes=[];
export function setText(node,source){
 if(!node)return;
 const raw=String(source??'');
 const cached=translatedText.get(node);
 if(cached?.raw===raw&&cached.locale===language&&node.textContent===cached.text)return;
 if(!rawText.has(node))node.setAttribute?.('data-i18n-text','');
 rawText.set(node,raw);
 const translated=tr(raw);translatedText.set(node,{raw,locale:language,text:translated});
 if(node.textContent!==translated)node.textContent=translated;
}
export function setLiteralText(node,source){
 if(!node)return;
 rawText.delete(node);translatedText.delete(node);node.removeAttribute?.('data-i18n-text');
 const raw=String(source??'');if(node.textContent!==raw)node.textContent=raw;
}
export const getSourceText=node=>rawText.get(node)??node?.textContent??'';
let captured=false;
export function captureStatic(){
 if(captured||typeof document==='undefined'||!document.body||!document.createTreeWalker)return;
 captured=true;
 const walker=document.createTreeWalker(document.body,4);
 let node;while((node=walker.nextNode())){
  if(node.parentElement?.closest('script,style,[data-i18n-skip]'))continue;
  if(japanese.test(node.nodeValue??''))staticText.push([node,node.nodeValue]);
 }
 for(const el of document.querySelectorAll('[title],[aria-label],[placeholder]')){
  for(const key of ['title','aria-label','placeholder']){
   const raw=el.getAttribute(key);
   if(raw&&japanese.test(raw))staticAttributes.push([el,key,raw]);
  }
 }
}
export function setLanguage(next){
 if(!supportedLanguages.includes(next))return false;
 language=next;
 if(typeof document!=='undefined'){
  if(document.documentElement)document.documentElement.lang=language;
  const select=document.getElementById('languageSelect');if(select)select.value=language;
  for(const [node,raw] of staticText)if(node.isConnected)node.nodeValue=tr(raw);
  for(const [node,key,raw] of staticAttributes)if(node.isConnected)node.setAttribute(key,tr(raw));
  for(const node of document.querySelectorAll('[data-i18n-text]'))if(rawText.has(node))setText(node,rawText.get(node));
 }
 return true;
}
export const localizedConfirm=message=>globalThis.confirm(tr(message));
export const localizedAlert=message=>globalThis.alert(tr(message));
export const localizedPrompt=(message,initial)=>globalThis.prompt(tr(message),initial);
