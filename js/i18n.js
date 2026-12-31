// Japanese is the source locale. Display-only strings never enter geometry.
import {english,englishTemplates} from './i18n-en.js?v=2.8.1';
import {chineseSimplified,chineseSimplifiedTemplates} from './i18n-zh-hans.js?v=2.8.1';
import {chineseTraditional,chineseTraditionalTemplates} from './i18n-zh-hant.js?v=2.8.1';
import {korean,koreanTemplates} from './i18n-ko.js?v=2.8.1';
const rows=source=>source.trimEnd().split('\n').filter(s=>s.includes('\t')).map(s=>[s.slice(0,s.indexOf('\t')),s.slice(s.indexOf('\t')+1)]);
export const catalog=new Map(rows(english)); // Backward-compatible English catalog.
const locales={
 en:[catalog,new Map(rows(englishTemplates))],
 'zh-Hans':[new Map(rows(chineseSimplified)),new Map(rows(chineseSimplifiedTemplates))],
 'zh-Hant':[new Map(rows(chineseTraditional)),new Map(rows(chineseTraditionalTemplates))],
 ko:[new Map(rows(korean)),new Map(rows(koreanTemplates))]
};
export const translationCatalogs=Object.freeze(Object.fromEntries(Object.entries(locales).map(([locale,[dictionary,patterns]])=>[locale,{dictionary,patterns}])));
const escapeRegex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const templates=rows(englishTemplates).map(([source,target])=>{
 const ids=[];let length=0,end=0,pattern='';
 for(const m of source.matchAll(/\{(\d+)(#?)\}/g)){
  const literal=source.slice(end,m.index);length+=literal.length;pattern+=escapeRegex(literal)+(m[2]?'(-?\\d+(?:\\.\\d+)?)':(source.includes('範囲をドラッグ')||source.includes('を長押し'))?'([^。]+?)':source.startsWith('「')?'([\\s\\S]+?)':'(.+?)');ids.push(Number(m[1]));end=m.index+m[0].length;
 }
 length+=source.length-end;pattern+=escapeRegex(source.slice(end));
 return {source,target,ids,regex:new RegExp('^'+pattern+'$','u'),length};
}).sort((a,b)=>b.length-a.length);
let language='ja';
const japanese=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
export const getLanguage=()=>language;
export const supportedLanguages=Object.freeze(['ja','en','zh-Hans','zh-Hant','ko']);
export const getDateLocale=()=>({ja:'ja-JP',en:'en-US','zh-Hans':'zh-CN','zh-Hant':'zh-TW',ko:'ko-KR'})[language]||'ja-JP';
// Source Japanese remains the single canonical value; the chosen locale is
// explicit in recursive calls, so translated strings are never retranslated.
function localizedText(source,locale,depth=0){
 if(!japanese.test(source)||depth>12)return source;
 const [dictionary,patterns]=locales[locale];
 if(dictionary.has(source))return dictionary.get(source);
 const chinese=locale.startsWith('zh-');
 const translate=(s)=>localizedText(s,locale,depth+1);
 // A quoted user-defined name can contain newlines and must remain verbatim.
 // Match only these patterns before splitting line-oriented status messages.
 const quoted=source.startsWith('「');
 if(source.includes('\n')&&!quoted)return source.split('\n').map(translate).join('\n');
 for(const {source:key,regex,ids,target} of templates){
  const m=source.match(regex);if(!m)continue;
  const values=new Map(ids.map((id,i)=>[id,m[i+1]]));
  return (patterns.get(key)??target).replace(/\{(\d+)(:t)?\}/g,(_,i,t)=>t?translate(values.get(Number(i))):values.get(Number(i)));
 }
 if(quoted&&source.includes('\n'))return source;
 // Compound status messages, preserving unknown values rather than guessing.
 if(source.endsWith('）')){
  const i=source.lastIndexOf('（');
  if(i>=0){const a=source.slice(0,i),b=source.slice(i+1,-1),suffix=source.slice(i);
   if(dictionary.has(suffix))return translate(a)+dictionary.get(suffix);
   const translated=translate(b);
   if(translated!==b)return (a?translate(a)+(chinese?'':' '):'')+(chinese?'（'+translated+'）':'('+translated+')');
  }
 }
 if(source.includes('。')){
  const fragments=source.split('。');
  const translated=fragments.map(s=>dictionary.has(s+'。')?dictionary.get(s+'。'):translate(s));
  if(translated.some((s,i)=>s!==fragments[i]))return translated.map((s,i)=>s?(s.replace(/[.!?。！？]$/u,'')+(i<fragments.length-1?(chinese?'。':'.'):'')):'').join(chinese?'':' ').trim();
 }
 for(const separator of ['：','／','・']){
  if(source.includes(separator)){
   const items=source.split(separator),translated=items.map(translate);
   if(translated.some((s,i)=>s!==items[i]))return translated.join(separator==='：'?(chinese?'：':': '):separator==='／'?' / ':(chinese?'、':' · '));
  }
 }
 // Preserve surrounding whitespace and the disclosure triangle in menus.
 const match=source.match(/^(\s*)(.*?)(\s*[▾▸]?\s*)$/u);
 if(match&&match[2]!==source&&match[2])return match[1]+translate(match[2])+match[3];
 return source;
}
export function tr(source,locale=language){
 const raw=String(source??'');return Object.prototype.hasOwnProperty.call(locales,locale)?localizedText(raw,locale):raw;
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
  const select=document.getElementById('languageSelect');if(select){if(!select.options||Array.from(select.options).some(o=>o.value===language))select.value=language;}
  for(const [node,raw] of staticText)if(node.isConnected)node.nodeValue=tr(raw);
  for(const [node,key,raw] of staticAttributes)if(node.isConnected)node.setAttribute(key,tr(raw));
  for(const node of document.querySelectorAll('[data-i18n-text]'))if(rawText.has(node))setText(node,rawText.get(node));
 }
 return true;
}
export const localizedConfirm=message=>globalThis.confirm(tr(message));
export const localizedAlert=message=>globalThis.alert(tr(message));
export const localizedPrompt=(message,initial)=>globalThis.prompt(tr(message),initial);
