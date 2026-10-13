import 'server-only';
import {parseFragment,type DefaultTreeAdapterMap} from 'parse5';
import type {PublicRichBlock,PublicRichBodyValue,PublicRichInline,PublicRichListItem,PublicRichMark,PublicRichParagraph,PublicRichTable} from '../contracts/public-rich-body';
import {publicRichBodyValue} from '../lib/public-rich-body';
import {publicRichLinkHref} from '../lib/public-rich-link';

type Node=DefaultTreeAdapterMap['node'];
const LIMIT=2*1024*1024,MAX_NODES=10000,MAX_DEPTH=64,MAX_ROWS=50,MAX_CELLS=1000,MAX_SPAN=20;
const MARKS:Record<string,'bold'|'italic'|'underline'|'strike'|'code'>={b:'bold',strong:'bold',i:'italic',em:'italic',u:'underline',s:'strike',del:'strike',strike:'strike',code:'code'};
const DROP=new Set(['script','style','template','noscript']);
const MEDIA=new Set(['img','picture','video','audio','iframe','object','embed','source','canvas']);
function unavailable():never{throw new Error('Owned draft preview renderer unavailable');}
function children(node:Node):Node[]{return 'childNodes' in node?node.childNodes:[];}
function attr(node:DefaultTreeAdapterMap['element'],name:string):string|undefined{return node.attrs.find(value=>value.name===name)?.value;}
function intAttr(value:string|undefined,fallback:number,max=MAX_SPAN):number{
 if(value===undefined)return fallback;if(!/^[1-9][0-9]*$/.test(value))return unavailable();const number=Number(value);if(!Number.isSafeInteger(number)||number>max)return unavailable();return number;
}
function freeze(value:unknown):void{
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);for(const child of Object.values(value))freeze(child);}
}
function isText(value:PublicRichInline):value is Extract<PublicRichInline,{type:'text'}>{return value.type==='text';}

/**
 * Converts stored editor HTML into the same strict structured document consumed
 * by PublicRichBody. It never returns or executes HTML and never grants media
 * access. Unsupported embeds are counted and omitted.
 */
export class OwnedDraftHtmlPreviewRenderer{
 async render(source:string):Promise<PublicRichBodyValue>{
  try{
   if(typeof source!=='string'||!source.isWellFormed()||Buffer.byteLength(source,'utf8')>LIMIT)return unavailable();
   let visited=0,omittedMedia=0,omittedLinks=0;
   const visit=(node:Node,depth:number):void=>{if(++visited>MAX_NODES||depth>MAX_DEPTH)return unavailable();};
   const inlines=(nodes:Node[],marks:PublicRichMark[]=[],depth=0):PublicRichInline[]=>{
    if(depth>MAX_DEPTH)return unavailable();const output:PublicRichInline[]=[];
    const pushText=(value:string,active:readonly PublicRichMark[])=>{
     if(!value)return;const text=value.replace(/\s+/gu,' ');if(!text)return;
     const last=output.at(-1);if(last?.type==='text'&&JSON.stringify(last.marks??[])===JSON.stringify(active)){last.text+=text;return;}
     output.push({type:'text',text,...(active.length?{marks:[...active]}:{})});
    };
    for(const node of nodes){visit(node,depth);
     if(node.nodeName==='#text'&&'value'in node){pushText(node.value,marks);continue;}
     if(!('tagName'in node)||node.namespaceURI!=='http://www.w3.org/1999/xhtml')continue;
     const tag=node.tagName;if(DROP.has(tag))continue;
     if(MEDIA.has(tag)){omittedMedia++;continue;}
     if(tag==='br'){output.push({type:'hardBreak'});continue;}
     if(tag==='a'){
      const href=publicRichLinkHref(attr(node,'href'));
      if(!href){omittedLinks++;output.push(...inlines(children(node),marks,depth+1));continue;}
      output.push(...inlines(children(node),[...marks,{type:'link',attrs:{href}}],depth+1));continue;
     }
     const mark=MARKS[tag];output.push(...inlines(children(node),mark?[...marks,{type:mark}]:marks,depth+1));
    }
    while(output[0]&&isText(output[0])&&!output[0].text.trim())output.shift();
    for(;;){const tail=output.at(-1);if(!tail||!isText(tail)||tail.text.trim())break;output.pop();}
    const first=output[0],last=output.at(-1);if(first&&isText(first))first.text=first.text.replace(/^ +/,'');if(last&&isText(last))last.text=last.text.replace(/ +$/,'');
    return output.filter(part=>part.type!=='text'||part.text.length>0);
   };
   const alignment=(node:DefaultTreeAdapterMap['element'])=>{const value=attr(node,'style')?.match(/(?:^|;)\s*text-align\s*:\s*(left|center|right|justify)\s*(?:;|$)/)?.[1];return (value??null) as 'left'|'center'|'right'|'justify'|null;};
   const paragraph=(nodes:Node[],textAlign:PublicRichParagraph['attrs']['textAlign']=null):PublicRichParagraph=>({type:'paragraph',attrs:{textAlign},content:inlines(nodes)});
   const table=(node:DefaultTreeAdapterMap['element'],depth:number):PublicRichTable=>{
    const rows:DefaultTreeAdapterMap['element'][]=[];
    const collect=(part:Node[],level:number)=>{if(level>MAX_DEPTH)return unavailable();for(const child of part){visit(child,level);if('tagName'in child){if(child.tagName==='tr')rows.push(child);else if(['thead','tbody','tfoot'].includes(child.tagName))collect(children(child),level+1);}}};
    collect(children(node),depth+1);if(!rows.length||rows.length>MAX_ROWS)return unavailable();
    const occupied:boolean[][]=Array.from({length:rows.length},()=>[]);let width=0,total=0;
    const content=rows.map((row,y)=>{
     const cells=children(row).filter((child):child is DefaultTreeAdapterMap['element']=>'tagName'in child&&['td','th'].includes(child.tagName));if(!cells.length)return unavailable();let x=0;
     const projected=cells.map(cell=>{
      visit(cell,depth+1);if(++total>MAX_CELLS)return unavailable();while(occupied[y]![x])x++;
      const colspan=intAttr(attr(cell,'colspan'),1),rowspan=intAttr(attr(cell,'rowspan'),1);if(x+colspan>MAX_SPAN||y+rowspan>rows.length)return unavailable();
      for(let dy=0;dy<rowspan;dy++)for(let dx=0;dx<colspan;dx++){if(occupied[y+dy]![x+dx])return unavailable();occupied[y+dy]![x+dx]=true;}
      width=Math.max(width,x+colspan);x+=colspan;
      const cellBlocks=children(cell).filter(child=>!('tagName'in child)||child.tagName!=='table');
      const cellParagraphs:PublicRichParagraph[]=[];
      for(const part of cellBlocks){if('tagName'in part&&part.tagName==='p')cellParagraphs.push(paragraph(children(part)));else if('tagName'in part&&['div','section'].includes(part.tagName)){const nested=children(part);if(nested.some(item=>'tagName'in item&&['p','div','section'].includes(item.tagName)))cellParagraphs.push(...nested.filter((item):item is DefaultTreeAdapterMap['element']=>'tagName'in item&&item.tagName==='p').map(p=>paragraph(children(p))));else cellParagraphs.push(paragraph(nested));}else cellParagraphs.push(paragraph([part]));}
      if(!cellParagraphs.length)cellParagraphs.push(paragraph([]));
      return {type:attr(cell,'scope')==='col'||cell.tagName==='th'?'tableHeader' as const:'tableCell' as const,attrs:{colspan,rowspan,colwidth:null},content:cellParagraphs};
     });
     return {type:'tableRow' as const,content:projected};
    });
    if(!width||occupied.some(line=>Array.from({length:width},(_,x)=>line[x]).some(value=>value!==true)))return unavailable();
    return {type:'table',attrs:{weactNextCms:1},content};
   };
   const blocks=(nodes:Node[],depth=0):PublicRichBlock[]=>{
    if(depth>MAX_DEPTH)return unavailable();const output:PublicRichBlock[]=[];
    for(const node of nodes){visit(node,depth);
     if(node.nodeName==='#text'&&'value'in node){if(node.value.trim())output.push(paragraph([node]));continue;}
     if(!('tagName'in node)||node.namespaceURI!=='http://www.w3.org/1999/xhtml')continue;const tag=node.tagName;
     if(tag==='div'&&attr(node,'data-owned-cms-gallery')==='1'){output.push(...blocks(children(node),depth+1));continue;}
     if(tag==='figure'&&attr(node,'data-owned-cms-photo')==='1'){omittedMedia++;continue;}
     if(DROP.has(tag))continue;if(MEDIA.has(tag)){omittedMedia++;continue;}if(tag==='hr'){output.push({type:'horizontalRule'});continue;}
     if(tag==='table'){output.push(table(node,depth));continue;}
     if(tag==='h2'||tag==='h3'){
      output.push({type:'heading',attrs:{level:tag==='h2'?2:3,textAlign:alignment(node)},content:inlines(children(node),[],depth+1)});continue;
     }
     if(tag==='p'){output.push(paragraph(children(node),alignment(node)));continue;}
     if(tag==='blockquote'){const content=blocks(children(node),depth+1);if(content.length)output.push({type:'blockquote',content});continue;}
     if(tag==='ul'||tag==='ol'){
      const lis=children(node).filter((part):part is DefaultTreeAdapterMap['element']=>'tagName'in part&&part.tagName==='li');if(!lis.length)continue;
      const content:PublicRichListItem[]=lis.map(li=>{const itemBlocks=blocks(children(li),depth+1);if(!itemBlocks.length)itemBlocks.push(paragraph([]));if(itemBlocks[0]?.type!=='paragraph')itemBlocks.unshift(paragraph([]));return {type:'listItem',content:itemBlocks};});
      if(tag==='ul')output.push({type:'bulletList',content});else{const start=intAttr(attr(node,'start'),1,Number.MAX_SAFE_INTEGER),type=attr(node,'type')??null;if(type!==null&&!['1','a','A','i','I'].includes(type))return unavailable();output.push({type:'orderedList',attrs:{start,type:type as '1'|'a'|'A'|'i'|'I'|null},content});}continue;
     }
     // WordPress/editor wrappers and unrecognized harmless containers keep their
     // readable children, while script/style/embed behavior remains suppressed.
     const inner=children(node),nested=inner.some(part=>'tagName'in part&&['p','h2','h3','ul','ol','blockquote','table','hr','div','section'].includes(part.tagName));
     if(nested)output.push(...blocks(inner,depth+1));else{const line=inlines([node],[],depth+1);if(line.length)output.push({type:'paragraph',attrs:{textAlign:null},content:line});}
    }
    return output;
   };
   const fragment=parseFragment(source),content=blocks(fragment.childNodes);
   const result=publicRichBodyValue({type:'doc',content});
   const clean={document:result.document,omittedMedia,omittedLinks};freeze(clean);return clean;
  }catch{return unavailable();}
 }
}
