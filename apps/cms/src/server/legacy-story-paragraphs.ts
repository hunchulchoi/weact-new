import 'server-only';
import {createHash} from 'node:crypto';
import {parseFragment} from 'parse5';
import {legacyEditorImageUrl} from '../lib/legacy-editor-image';
import layouts from './data/legacy-story-paragraphs.json';
/** Recover only verified text-only imports. Edited or already rich HTML is untouched. */
export function restoreLegacyStoryParagraphs(html:string,sourceUrl:string):string{
 const layout=(layouts as Record<string,{textSha256:string;breaks:number[]}>)[sourceUrl];if(!layout)return html;
 const root=parseFragment(html),nodes=root.childNodes.filter(n=>n.nodeName!=='#text'||'value' in n&&n.value.trim()!=='');
 if(nodes.length!==1)return html;const node=nodes[0];if(!node||!('tagName' in node)||node.tagName!=='p'||node.attrs.length||node.childNodes.some(n=>n.nodeName!=='#text'))return html;
 const text=node.childNodes.map(n=>'value' in n?n.value:'').join('').replace(/\s+/gu,' ').trim();
 if(createHash('sha256').update(text,'utf8').digest('hex')!==layout.textSha256)return html;
 const chars=Array.from(text),escape=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');let start=0;const paragraphs:string[]=[];
 for(const end of layout.breaks){if(!Number.isSafeInteger(end)||end<=start||end>=chars.length||chars[end]!==' ')return html;paragraphs.push(chars.slice(start,end).join(''));start=end+1;}
 paragraphs.push(chars.slice(start).join(''));return paragraphs.map(p=>'<p>'+escape(p)+'</p>').join('');
}

/** Reinsert only source images whose position and owner reference were collected together. */
export function restoreLegacyStoryEditorBody(html:string,sourceUrl:string,context:{resource:string;id:string},references:unknown[]):string{
 const restored=restoreLegacyStoryParagraphs(html,sourceUrl);
 const layout=(layouts as Record<string,{textSha256:string;images?:{before:number;sourceUrl:string}[]}>)[sourceUrl];
 if(!layout?.images?.length)return restored;
 const root=parseFragment(restored);
 if(root.childNodes.some(n=>!('tagName' in n)||n.tagName!=='p'||n.attrs.length||n.childNodes.some(c=>c.nodeName!=='#text')))return restored;
 const text=root.childNodes.map(n=>'childNodes' in n?n.childNodes.map(c=>'value' in c?c.value:'').join(''):'').join(' ').replace(/\s+/gu,' ').trim();
 if(createHash('sha256').update(text).digest('hex')!==layout.textSha256)return restored;
 const paragraphs=restored.match(/<p>[\s\S]*?<\/p>/g)??[];
 const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const output:string[]=[];
 for(let index=0;index<=paragraphs.length;index++){
  for(const image of layout.images.filter(i=>i.before===index)){
   const ordinal=references.findIndex(r=>r&&typeof r==='object'&&'source_url' in r&&r.source_url===image.sourceUrl);
   if(ordinal<0)continue;
   const reference=references[ordinal] as {alt_text?:unknown;rights_status?:unknown};if(reference.rights_status==='rejected')continue;
   output.push('<img src="'+escape(legacyEditorImageUrl(context,ordinal))+'" alt="'+escape(typeof reference.alt_text==='string'?reference.alt_text:'기존 본문 사진')+'">');
  }
  if(paragraphs[index])output.push(paragraphs[index]!);
 }
 return output.join('');
}

/** Media positions only; the independent public photo route authorizes every byte read. */
export function legacyStoryPhotoPlacements(html:string,sourceUrl:string,references:unknown[]):import('../contracts/legacy-story-photo').LegacyStoryPhotoPlacement[]{
 const layout=(layouts as Record<string,{textSha256:string;breaks:number[];images?:{before:number;sourceUrl:string}[]}>)[sourceUrl];if(!layout?.images?.length)return [];
 const restored=restoreLegacyStoryParagraphs(html,sourceUrl),root=parseFragment(restored);
 if(root.childNodes.some(n=>!('tagName' in n)||n.tagName!=='p'||n.attrs.length||n.childNodes.some(c=>c.nodeName!=='#text'))||root.childNodes.length!==layout.breaks.length+1)return [];
 const text=root.childNodes.map(n=>'childNodes' in n?n.childNodes.map(c=>'value' in c?c.value:'').join(''):'').join(' ').replace(/\s+/gu,' ').trim();
 if(createHash('sha256').update(text).digest('hex')!==layout.textSha256)return [];
 return layout.images.flatMap(image=>{
  const ordinal=references.findIndex(r=>r&&typeof r==='object'&&'source_url' in r&&r.source_url===image.sourceUrl);
  if(ordinal<0||ordinal>9999)return [];const r=references[ordinal] as {rights_status?:unknown;alt_text?:unknown};
  if(r.rights_status==='rejected')return [];
  return [{ordinal,before:image.before,alt:typeof r.alt_text==='string'?r.alt_text:'본문 사진'}];
 });
}
