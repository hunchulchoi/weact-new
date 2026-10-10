import 'server-only';
import { parseFragment,type DefaultTreeAdapterMap } from 'parse5';

type Node=DefaultTreeAdapterMap['node'];
type Element=DefaultTreeAdapterMap['element'];
type Table={native:string;wire:string};
const HTML='http://www.w3.org/1999/xhtml';
const BAD_TEXT=/[\u0000-\u0008\u000b-\u001f\u007f]|\[(?:\/?[a-z][\w-]*)(?:\s|\])/i;
const MARKS=new Set(['strong','em','u','s']);
function escape(text:string):string {
  return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');
}
function entities(raw:string):boolean {
  // DOMDocument uses HTML4 entity decoding; parse5 uses HTML5. Keep their
  // accepted wire text vocabulary identical before either decoder runs.
  let cursor=0;
  for(;;){
    const start=raw.indexOf('&',cursor);if(start===-1)return true;
    const match=/^&(?:(amp|lt|gt|quot|apos|nbsp)|#([0-9]+)|#[xX]([0-9a-fA-F]+));/.exec(raw.slice(start));
    if(!match)return false;
    if(!match[1]){
      const scalar=Number.parseInt(match[2] ?? match[3]!,match[2] ? 10 : 16);
      if(!Number.isInteger(scalar) || scalar<=0 || scalar>0x10ffff
        || (scalar<0x20 && scalar!==9 && scalar!==10) || (scalar>=0x7f && scalar<=0x9f)
        || (scalar>=0xd800 && scalar<=0xdfff) || (scalar>=0xfdd0 && scalar<=0xfdef)
        || (scalar&0xffff)===0xfffe || (scalar&0xffff)===0xffff)return false;
    }
    cursor=start+match[0].length;
  }
}
function element(node:Node | undefined,tag:string):node is Element {
  return !!node && 'tagName' in node && node.tagName===tag && node.namespaceURI===HTML;
}
function closed(node:Element):boolean {
  return !!node.sourceCodeLocation?.startTag && !!node.sourceCodeLocation.endTag;
}
function attrs(node:Element,names:string[]):boolean {
  return node.attrs.length===names.length && node.attrs.every((attr,index)=>attr.name===names[index] && !attr.namespace && !attr.prefix);
}
/** Check raw tag syntax when available, before trusting a parser's normalized tree. */
function syntax(node:Element,open:string,source?:string):boolean {
  if(!closed(node))return false;
  if(source===undefined)return true;
  const loc=node.sourceCodeLocation!;
  if(source.slice(loc.startTag!.startOffset,loc.startTag!.endOffset)!==open
    || source.slice(loc.endTag!.startOffset,loc.endTag!.endOffset)!==`</${node.tagName}>`)return false;
  // HTML table parsing may foster-parent invalid text without a parse error.
  // Every raw byte inside this container must belong to its actual child nodes.
  let cursor=loc.startTag!.endOffset;
  for(const child of node.childNodes){
    const childLoc=child.sourceCodeLocation;
    if(!childLoc || childLoc.startOffset!==cursor)return false;
    cursor=childLoc.endOffset;
  }
  return cursor===loc.endTag!.startOffset;
}
function inline(nodes:Node[],depth:number,source?:string):Table | null {
  if(depth>32)return null;
  let native='',wire='';
  for(const node of nodes){
    if(node.nodeName==='#text' && 'value' in node){
      if(!node.value.isWellFormed() || BAD_TEXT.test(node.value))return null;
      if(source!==undefined){
        const loc=node.sourceCodeLocation;
        if(!loc || !entities(source.slice(loc.startOffset,loc.endOffset)))return null;
      }
      const text=escape(node.value);native+=text;wire+=text;continue;
    }
    if(!('tagName' in node) || node.namespaceURI!==HTML || node.attrs.length)return null;
    if(node.tagName==='br'){
      if(node.childNodes.length || !node.sourceCodeLocation?.startTag)return null;
      if(source!==undefined){
        const loc=node.sourceCodeLocation.startTag,raw=source.slice(loc.startOffset,loc.endOffset);
        if(raw!=='<br>' && raw!=='<br />')return null;
      }
      native+='<br />';wire+='<br>';continue;
    }
    if(!MARKS.has(node.tagName) || !syntax(node,`<${node.tagName}>`,source))return null;
    const child=inline(node.childNodes,depth+1,source);if(!child)return null;
    native+=`<${node.tagName}>${child.native}</${node.tagName}>`;
    wire+=`<${node.tagName}>${child.wire}</${node.tagName}>`;
  }
  return {native,wire};
}
function contents(cell:Element,source?:string):Table | null {
  if(!cell.childNodes.length)return null;
  let native='',wire='';
  for(const node of cell.childNodes){
    if(!element(node,'p') || node.attrs.length || !syntax(node,'<p>',source))return null;
    const child=inline(node.childNodes,0,source);if(!child)return null;
    native+=`<p>${child.native}</p>`;wire+=`<p>${child.wire}</p>`;
  }
  return {native,wire};
}
function span(value:string | undefined):number | null {
  return value!==undefined && /^(?:[1-9]|1[0-9]|20)$/.test(value)?Number(value):null;
}
function tableValue(table:Element,marked:boolean,source?:string):Table | null {
  if(!attrs(table,marked?['data-weact-table']:[]) || (marked && table.attrs[0]!.value!=='1')
    || !syntax(table,marked?'<table data-weact-table="1">':'<table>',source) || table.childNodes.length!==1)return null;
  const tbody=table.childNodes[0];
  if(!element(tbody,'tbody') || tbody.attrs.length || !syntax(tbody,'<tbody>',source)
    || tbody.childNodes.length<1 || tbody.childNodes.length>50)return null;
  const grid:boolean[][]=Array.from({length:tbody.childNodes.length},()=>[]);
  let native='<table><tbody>',wire='<table data-weact-table="1"><tbody>',width=0,count=0;
  for(let y=0;y<tbody.childNodes.length;y++){
    const row=tbody.childNodes[y];
    if(!element(row,'tr') || row.attrs.length || !syntax(row,'<tr>',source))return null;
    native+='<tr>';wire+='<tr>';let x=0;
    for(const cell of row.childNodes){
      if((!element(cell,'td') && !element(cell,'th')) || !attrs(cell,['colspan','rowspan']))return null;
      const colspan=span(cell.attrs[0]!.value),rowspan=span(cell.attrs[1]!.value);
      if(colspan===null || rowspan===null || ++count>1000)return null;
      while(grid[y]![x])x++;
      if(x+colspan>20 || y+rowspan>grid.length)return null;
      for(let dy=0;dy<rowspan;dy++)for(let dx=0;dx<colspan;dx++){
        if(grid[y+dy]![x+dx])return null;
        grid[y+dy]![x+dx]=true;
      }
      width=Math.max(width,x+colspan);
      const open=`<${cell.tagName} colspan="${colspan}" rowspan="${rowspan}">`;
      if(!syntax(cell,open,source))return null;
      const child=contents(cell,source);if(!child)return null;
      native+=`${open}${child.native}</${cell.tagName}>`;wire+=`${open}${child.wire}</${cell.tagName}>`;x+=colspan;
    }
    native+='</tr>';wire+='</tr>';
  }
  if(width<1 || grid.some(row=>Array.from({length:width},(_,x)=>row[x]).some(value=>value!==true)))return null;
  return {native:native+'</tbody></table>',wire:wire+'</tbody></table>'};
}

/** Only a marked top-level table with explicitly closed supported nodes can be edited. */
export function isEditorTable(node:Node,source?:string):boolean {
  if(!element(node,'table') || node.parentNode?.nodeName!=='#document-fragment')return false;
  if(source!==undefined && (!source.isWellFormed() || BAD_TEXT.test(source) || Buffer.byteLength(source,'utf8')>2097152))return false;
  return tableValue(node,true,source)!==null;
}
function newline(node:Node | undefined):boolean {
  return !!node && node.nodeName==='#text' && 'value' in node && node.value==='\n';
}
/** Unmarked, malformed and noncanonical native table bytes remain protected and untouched. */
export function convertNativeTables(raw:string):string {
  if(!raw.isWellFormed() || BAD_TEXT.test(raw) || Buffer.byteLength(raw,'utf8')>2097152)return raw;
  let malformed=false;
  const document=parseFragment(raw,{sourceCodeLocationInfo:true,onParseError:()=>{malformed=true;}});
  if(malformed)return raw;
  const edits:{start:number;end:number;replacement:string}[]=[],nodes=document.childNodes;
  for(let i=0;i<nodes.length;i++){
    const open=nodes[i],figure=nodes[i+2],close=nodes[i+4];
    if(!open || open.nodeName!=='#comment' || !('data' in open) || open.data!==' wp:table {"weactNextCms":1} '
      || !newline(nodes[i+1]) || !element(figure,'figure') || !newline(nodes[i+3])
      || !close || close.nodeName!=='#comment' || !('data' in close) || close.data!==' /wp:table '
      || !attrs(figure,['class']) || figure.attrs[0]!.value!=='wp-block-table'
      || !syntax(figure,'<figure class="wp-block-table">',raw) || figure.childNodes.length!==1)continue;
    const table=figure.childNodes[0];if(!element(table,'table'))continue;
    const value=tableValue(table,false,raw),start=open.sourceCodeLocation?.startOffset,end=close.sourceCodeLocation?.endOffset;
    if(!value || start===undefined || end===undefined)continue;
    const canonical=`<!-- wp:table {"weactNextCms":1} -->\n<figure class="wp-block-table">${value.native}</figure>\n<!-- /wp:table -->`;
    if(raw.slice(start,end)!==canonical)continue;
    edits.push({start,end,replacement:value.wire});i+=4;
  }
  let output=raw;
  for(const edit of edits.reverse())output=output.slice(0,edit.start)+edit.replacement+output.slice(edit.end);
  return output;
}
