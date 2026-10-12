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

/** Insert catalogue photos only for initial imports. Existing saved drafts bypass this function. */
export function restoreLegacyStoryEditorBody(html:string,sourceUrl:string,context:{resource:string;id:string},references:unknown[]):string{
 const restored=restoreLegacyStoryParagraphs(html,sourceUrl),root=parseFragment(restored);
 const containsImage=(node:typeof root.childNodes[number]):boolean=>('tagName' in node&&['img','figure'].includes(node.tagName))||('childNodes' in node&&node.childNodes.some(containsImage));
 if(root.childNodes.some(containsImage))return restored;
 const photos=legacyStoryPhotoPlacements(html,sourceUrl,references);if(!photos.length)return restored;
 const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const image=(photo:import('../contracts/legacy-story-photo').LegacyStoryPhotoPlacement)=>'<img src="'+escape(legacyEditorImageUrl(context,photo.ordinal))+'" alt="'+escape(photo.alt)+'">';
 const paragraphs=restored.match(/<p>[\s\S]*?<\/p>/g)??[];
 const plain=root.childNodes.every(n=>'tagName' in n&&n.tagName==='p'&&!n.attrs.length&&n.childNodes.every(c=>c.nodeName==='#text'));
 if(!plain)return photos.map(image).join('')+restored;
 const output:string[]=[];for(let index=0;index<=paragraphs.length;index++){output.push(...photos.filter(p=>p.before===index).map(image));if(paragraphs[index])output.push(paragraphs[index]!);}
 return output.join('');
}

/** Every allowed catalogue reference is displayed; verified layouts preserve inline positions. */
export function legacyStoryPhotoPlacements(html:string,sourceUrl:string,references:unknown[]):import('../contracts/legacy-story-photo').LegacyStoryPhotoPlacement[]{
 const layout=(layouts as Record<string,{textSha256:string;breaks:number[];images?:{before:number;sourceUrl:string}[]}>)[sourceUrl];
 const restored=restoreLegacyStoryParagraphs(html,sourceUrl),root=parseFragment(restored);
 const plain=root.childNodes.every(n=>'tagName' in n&&n.tagName==='p'&&!n.attrs.length&&n.childNodes.every(c=>c.nodeName==='#text'));
 const text=root.childNodes.map(n=>'childNodes' in n?n.childNodes.map(c=>'value' in c?c.value:'').join(''):'').join(' ').replace(/\s+/gu,' ').trim();
 const verified=plain&&!!layout&&root.childNodes.length===layout.breaks.length+1&&createHash('sha256').update(text).digest('hex')===layout.textSha256;
 const positions=new Map<number,number>();
 if(verified)for(const photo of layout.images??[]){const ordinal=references.findIndex(r=>r&&typeof r==='object'&&'source_url' in r&&r.source_url===photo.sourceUrl);if(ordinal>=0&&!positions.has(ordinal))positions.set(ordinal,photo.before);}
 return references.flatMap((reference,ordinal)=>{
  if(ordinal>9999||!reference||typeof reference!=='object'||!('source_url' in reference)||typeof reference.source_url!=='string'||('rights_status' in reference&&reference.rights_status==='rejected'))return [];
  const r=reference as {alt_text?:unknown};
  return [{ordinal,before:positions.get(ordinal)??(verified?root.childNodes.length:0),alt:typeof r.alt_text==='string'?r.alt_text:'본문 사진'}];
 });
}
