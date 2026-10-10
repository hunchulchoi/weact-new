import type {Editor,JSONContent} from '@tiptap/core';
import type {Node as PmNode} from '@tiptap/pm/model';
import {Plugin,TextSelection,type Command,type Transaction} from '@tiptap/pm/state';
import {Table,TableRow,TableCell,TableHeader} from '@tiptap/extension-table';
import {addRowBefore,addRowAfter,deleteRow,addColumnBefore,addColumnAfter,deleteColumn,deleteTable,mergeCells,splitCell,toggleHeader,toggleHeaderCell,goToNextCell} from '@tiptap/pm/tables';
import {isCmsPhotoPlainText} from './cms-photo';
type Span={colspan:number;rowspan:number};
export type CmsTableInfo={rows:number;cols:number;cells:number};
function span(value:unknown):value is number{return Number.isInteger(value) && (value as number)>=1 && (value as number)<=20;}
function grid(rows:Span[][]):CmsTableInfo|null {
  if(!rows.length || rows.length>50)return null;
  const occupied:boolean[][]=Array.from({length:rows.length},()=>[]);let width=0,cells=0;
  for(let r=0;r<rows.length;r++) {
    let col=0;
    for(const cell of rows[r]!) {
      if(!span(cell.colspan)||!span(cell.rowspan)||++cells>1000||r+cell.rowspan>rows.length)return null;
      while(occupied[r]![col])col++;
      if(col+cell.colspan>20)return null;
      for(let y=r;y<r+cell.rowspan;y++)for(let x=col;x<col+cell.colspan;x++) {
        if(occupied[y]![x])return null;occupied[y]![x]=true;
      }
      col+=cell.colspan;width=Math.max(width,col);
    }
  }
  if(!width || occupied.some(row=>row.length!==width || Array.from({length:width},(_,i)=>row[i]).some(v=>!v)))return null;
  return {rows:rows.length,cols:width,cells};
}
const marks=new Set(['bold','italic','underline','strike']);
function validParagraph(node:PmNode):boolean {
  if(node.type.name!=='paragraph' || Object.entries(node.attrs).some(([key,value])=>key!=='textAlign'||value!==null))return false;
  let valid=true;node.forEach(child=>{
    if((child.type.name!=='text' && child.type.name!=='hardBreak') || child.marks.some(mark=>!marks.has(mark.type.name)||Object.keys(mark.attrs).length)
      || (child.isText && !isCmsPhotoPlainText(child.text??'',2*1024*1024)))valid=false;
  });return valid;
}
export function cmsTableInfo(node:PmNode):CmsTableInfo|null {
  if(node.type.name!=='table' || node.attrs.weactNextCms!==1)return null;
  const rows:Span[][]=[];let valid=true;
  node.forEach(row=>{
    if(row.type.name!=='tableRow'){valid=false;return;}
    const cells:Span[]=[];
    row.forEach(cell=>{
      if(!['tableCell','tableHeader'].includes(cell.type.name) || cell.attrs.colwidth!=null || !cell.childCount)valid=false;
      cell.forEach(child=>{if(!validParagraph(child))valid=false;});
      cells.push({colspan:cell.attrs.colspan,rowspan:cell.attrs.rowspan});
    });rows.push(cells);
  });return valid?grid(rows):null;
}
function validTables(doc:PmNode):boolean {
  let valid=true;doc.descendants((node,_pos,parent)=>{if(node.type.name==='table' && (parent?.type.name!=='doc'||!cmsTableInfo(node)))valid=false;});return valid;
}
export function activeCmsTable(editor:Editor):({pos:number;node:PmNode}&CmsTableInfo)|null {
  const from=editor.state.selection.$from;
  for(let depth=from.depth;depth>0;depth--) {
    const node=from.node(depth);if(node.type.name!=='table')continue;
    const info=cmsTableInfo(node);return info && depth===1?{pos:from.before(depth),node,...info}:null;
  }return null;
}
const commands={addRowBefore,addRowAfter,deleteRow,addColumnBefore,addColumnAfter,deleteColumn,deleteTable,mergeCells,splitCell,
  toggleHeaderRow:toggleHeader('row'),toggleHeaderColumn:toggleHeader('column'),toggleHeaderCell};
export type CmsTableCommand=keyof typeof commands;
function tableInteractionAllowed(editor:Editor):boolean {
  return !editor.isDestroyed && editor.isEditable && !editor.view.composing && !editor.view.dom.closest('[inert]');
}
function candidate(editor:Editor,command:CmsTableCommand):Transaction|null {
  if(!tableInteractionAllowed(editor) || !activeCmsTable(editor))return null;
  let transaction:Transaction|null=null;
  const performed=(commands[command] as Command)(editor.state,tr=>{transaction=tr;});
  return performed && transaction && validTables((transaction as Transaction).doc)?transaction:null;
}
export function cmsTableCan(editor:Editor,command:CmsTableCommand):boolean{return candidate(editor,command)!==null;}
export function runCmsTableCommand(editor:Editor,command:CmsTableCommand):boolean {
  const tr=candidate(editor,command);if(!tr)return false;editor.view.dispatch(tr);if(tableInteractionAllowed(editor))editor.view.focus();return true;
}
function exact(element:Element,names:string[]):boolean{return element.attributes.length===names.length && names.every(name=>element.hasAttribute(name));}
function inline(element:Element,depth=0):boolean {
  if(depth>32)return false;
  return [...element.childNodes].every(node=>node.nodeType===3?isCmsPhotoPlainText(node.textContent??'',2*1024*1024):
    node.nodeType===1 && ['STRONG','EM','U','S','BR'].includes((node as Element).tagName) && !(node as Element).attributes.length && inline(node as Element,depth+1));
}
function cellElement(element:HTMLElement):Span|null {
  if(!exact(element,['colspan','rowspan']) || !/^(?:[1-9]|1[0-9]|20)$/.test(element.getAttribute('colspan')!) || !/^(?:[1-9]|1[0-9]|20)$/.test(element.getAttribute('rowspan')!)
    || !element.children.length || element.childNodes.length!==element.children.length
    || ![...element.children].every(p=>p.tagName==='P' && !p.attributes.length && inline(p)))return null;
  return {colspan:Number(element.getAttribute('colspan')),rowspan:Number(element.getAttribute('rowspan'))};
}
function tableElement(element:HTMLElement):boolean {
  if(!exact(element,['data-weact-table']) || element.dataset.weactTable!=='1' || element.parentElement?.closest('table,li,td,th,blockquote,[data-weact-gallery]')
    || element.childNodes.length!==1 || element.children[0]?.tagName!=='TBODY' || element.children[0].attributes.length)return false;
  const body=element.children[0];if(body.childNodes.length!==body.children.length)return false;
  const rows:Span[][]=[];
  for(const row of body.children) {
    if(row.tagName!=='TR'||row.attributes.length||row.childNodes.length!==row.children.length)return false;
    const cells:Span[]=[];for(const cell of row.children){if(!['TD','TH'].includes(cell.tagName))return false;const attrs=cellElement(cell as HTMLElement);if(!attrs)return false;cells.push(attrs);}rows.push(cells);
  }return grid(rows)!==null;
}
function allowedPaste(html:string,text:string):boolean {
  if(!html)return isCmsPhotoPlainText(text,2*1024*1024);
  if(html.length>2*1024*1024)return false;
  const body=new DOMParser().parseFromString(html,'text/html').body;
  return [...body.childNodes].every(node=>node.nodeType===3?isCmsPhotoPlainText(node.textContent??'',2*1024*1024):node.nodeType===1 && (
    (node as Element).tagName==='P' && !(node as Element).attributes.length && inline(node as Element)
    || ['STRONG','EM','U','S','BR'].includes((node as Element).tagName) && !(node as Element).attributes.length && inline(node as Element)));
}
const cellAttributes=()=>({
  colspan:{default:1,parseHTML:(element:HTMLElement)=>Number(element.getAttribute('colspan'))},
  rowspan:{default:1,parseHTML:(element:HTMLElement)=>Number(element.getAttribute('rowspan'))},
  colwidth:{default:null,rendered:false},
});
export const CmsTableCell=TableCell.extend({content:'paragraph+',addAttributes:cellAttributes,parseHTML(){return [{tag:'td',preserveWhitespace:'full',getAttrs:element=>cellElement(element as HTMLElement)??false}];},renderHTML({node}){return ['td',{colspan:String(node.attrs.colspan),rowspan:String(node.attrs.rowspan)},0];}});
export const CmsTableHeader=TableHeader.extend({content:'paragraph+',addAttributes:cellAttributes,parseHTML(){return [{tag:'th',preserveWhitespace:'full',getAttrs:element=>cellElement(element as HTMLElement)??false}];},renderHTML({node}){return ['th',{colspan:String(node.attrs.colspan),rowspan:String(node.attrs.rowspan)},0];}});
export const CmsTableRow=TableRow.extend({renderHTML(){return ['tr',{},0];}});
export const CmsTable=Table.extend({
  addAttributes(){return {weactNextCms:{default:1,rendered:false}};},
  parseHTML(){return [{tag:'table',getAttrs:element=>tableElement(element as HTMLElement)?null:false},{tag:'table',ignore:true}];},
  renderHTML(){return ['table',{'data-weact-table':'1'},['tbody',0]];},
  addCommands(){return {...this.parent?.(),insertTable:({rows=3,cols=3,withHeaderRow=true}={})=>({tr,dispatch,editor})=>{
    if(!Number.isInteger(rows)||!Number.isInteger(cols)||rows<1||rows>50||cols<1||cols>20||rows*cols>1000||activeCmsTable(editor)||editor.view.composing)return false;
    const content:JSONContent={type:'table',content:Array.from({length:rows},(_,r)=>({type:'tableRow',content:Array.from({length:cols},()=>({type:withHeaderRow && r===0?'tableHeader':'tableCell',attrs:{colspan:1,rowspan:1},content:[{type:'paragraph'}]}))}))};
    if(dispatch){const pos=tr.selection.$from.depth?tr.selection.$from.after(1):tr.selection.to;tr.insert(pos,editor.schema.nodeFromJSON(content));tr.setSelection(TextSelection.near(tr.doc.resolve(pos+4)));}
    return true;
  }};},
  addKeyboardShortcuts(){
    const inherited=this.parent?.()??{};
    const guarded=Object.fromEntries(Object.entries(inherited).map(([key,handler])=>[key,(context:Parameters<typeof handler>[0])=>this.editor.view.composing && activeCmsTable(this.editor)?true:handler(context)]));
    return {...guarded,Tab:()=>{
    if(this.editor.view.composing || !activeCmsTable(this.editor))return false;
    if(goToNextCell(1)(this.editor.state,tr=>this.editor.view.dispatch(tr)))return true;
    if(!runCmsTableCommand(this.editor,'addRowAfter'))return false;
    return goToNextCell(1)(this.editor.state,tr=>this.editor.view.dispatch(tr));
  },'Shift-Tab':()=>!this.editor.view.composing && goToNextCell(-1)(this.editor.state,tr=>this.editor.view.dispatch(tr))};},
  addProseMirrorPlugins(){return [...(this.parent?.()??[]),new Plugin({
    filterTransaction:tr=>!tr.docChanged || validTables(tr.doc),
    props:{handlePaste:(view,event)=>{
      const html=event.clipboardData?.getData('text/html')??'',text=event.clipboardData?.getData('text/plain')??'';
      let blocked=activeCmsTable(this.editor)!==null && !allowedPaste(html,text);
      if(!blocked && html.includes('<table')) {
        if(html.length>2*1024*1024)blocked=true;
        else blocked=[...new DOMParser().parseFromString(html,'text/html').querySelectorAll('table')].some(table=>!tableElement(table));
      }
      if(blocked)view.dispatch(view.state.tr.setMeta('weact-table-rejection',true));
      return blocked;
    }},
  })];},
}).configure({resizable:false,View:null});
