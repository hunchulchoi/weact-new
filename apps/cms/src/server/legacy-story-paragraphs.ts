import 'server-only';
import {createHash} from 'node:crypto';
import {parseFragment} from 'parse5';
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
