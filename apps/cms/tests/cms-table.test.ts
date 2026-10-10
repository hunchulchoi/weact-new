import {afterEach,describe,expect,it} from 'vitest';
import {Editor,type JSONContent} from '@tiptap/core';
import {TextSelection} from '@tiptap/pm/state';
import {Slice} from '@tiptap/pm/model';
import {TableMap} from '@tiptap/pm/tables';
import {buildExtensions} from '../src/lib/editor/extensions';
import {cmsTableInfo,cmsTableCan,runCmsTableCommand} from '../src/lib/editor/cms-table';
const paragraph=(text=''):JSONContent=>({type:'paragraph',content:text?[{type:'text',text}]:[]});
const cell=(text='',colspan=1,rowspan=1):JSONContent=>({type:'tableCell',attrs:{colspan,rowspan},content:[paragraph(text)]});
const table=(rows=2,cols=2):JSONContent=>({type:'table',content:Array.from({length:rows},(_,r)=>({type:'tableRow',content:Array.from({length:cols},(_,c)=>cell(`${r}-${c}`))}))});
const editors:Editor[]=[];
function create(content:string|JSONContent){const editor=new Editor({extensions:buildExtensions(),content});editors.push(editor);return editor;}
function select(e:Editor,cellIndex=0){const node=e.state.doc.firstChild!;const map=TableMap.get(node);e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc,1+map.map[cellIndex]!+2)));}
afterEach(()=>{editors.forEach(e=>e.destroy());editors.length=0;});
describe('canonical marked CMS table',()=>{
 it('renders exact root table/tbody/rows/spans without generated colgroup/style and round-trips merged cells',()=>{
  const content:JSONContent={type:'doc',content:[{type:'table',content:[{type:'tableRow',content:[cell('세로',1,2),cell('첫째')]},{type:'tableRow',content:[cell('둘째')]}]}]};const e=create(content);const html=e.getHTML();
  expect(html).toBe('<table data-weact-table="1"><tbody><tr><td colspan="1" rowspan="2"><p>세로</p></td><td colspan="1" rowspan="1"><p>첫째</p></td></tr><tr><td colspan="1" rowspan="1"><p>둘째</p></td></tr></tbody></table>');expect(create(html).getJSON()).toEqual(e.getJSON());expect(cmsTableInfo(e.state.doc.firstChild!)).toEqual({rows:2,cols:2,cells:3});
 });
 it('ignores legacy/malformed tables instead of normalizing or dropping unsupported cell contents',()=>{
  const valid=create({type:'doc',content:[table()]}).getHTML();
  for(const raw of [valid.replace(' data-weact-table="1"',''),valid.replace('data-weact-table="1"','data-weact-table="2"'),valid.replace('<table ','<table style="x" '),valid.replace('colspan="1"','colspan="21"'),valid.replace('rowspan="1"','rowspan="3"'),valid.replace('<p>0-0</p>','<p><a href="https://example.test">외부 링크</a></p>'),valid.replace('<p>0-0</p>','<p style="text-align:center">서식</p>'),valid.replace('<p>0-0</p>','<ul><li>목록</li></ul>'),valid.replace('<p>0-0</p>','<p><img src="/image.jpg"></p>')])expect(create(raw).getJSON().content?.some(n=>n.type==='table'),raw).toBe(false);
 });
 it('rejects overlap, incomplete grids, invalid spans and overcapacity while accepting fully covered empty rows',()=>{
  expect(cmsTableInfo(create({type:'doc',content:[table(50,20)]}).state.doc.firstChild!)).toEqual({rows:50,cols:20,cells:1000});
  const covered={type:'table',content:[{type:'tableRow',content:[cell('전체',2,2)]},{type:'tableRow',content:[]}]} satisfies JSONContent;expect(cmsTableInfo(create({type:'doc',content:[covered]}).state.doc.firstChild!)).toEqual({rows:2,cols:2,cells:1});
  for(const node of [table(51,1),table(1,21),{type:'table',content:[{type:'tableRow',content:[cell('a'),cell('b')]},{type:'tableRow',content:[cell('c')]}]},{type:'table',content:[{type:'tableRow',content:[cell('a',1,2),cell('b')]},{type:'tableRow',content:[cell('c',2)]}]}] as JSONContent[]) {
   const e=create({type:'doc',content:[node]});expect(cmsTableInfo(e.state.doc.firstChild!)).toBeNull();
  }
 });
 it('adds/deletes rows and columns, toggles headers, merges/splits cells and deletes tables without changing prose',()=>{
  const e=create({type:'doc',content:[table(),paragraph('기존 본문')]});select(e);expect(runCmsTableCommand(e,'addRowAfter')).toBe(true);expect(cmsTableInfo(e.state.doc.firstChild!)?.rows).toBe(3);expect(runCmsTableCommand(e,'deleteRow')).toBe(true);expect(runCmsTableCommand(e,'addColumnAfter')).toBe(true);expect(cmsTableInfo(e.state.doc.firstChild!)?.cols).toBe(3);expect(runCmsTableCommand(e,'deleteColumn')).toBe(true);expect(runCmsTableCommand(e,'toggleHeaderRow')).toBe(true);expect(e.getHTML()).toContain('<th colspan="1" rowspan="1">');
  const map=TableMap.get(e.state.doc.firstChild!);e.commands.setCellSelection({anchorCell:1+map.map[0]!,headCell:1+map.map[1]!});expect(cmsTableCan(e,'mergeCells')).toBe(true);expect(runCmsTableCommand(e,'mergeCells')).toBe(true);expect(e.getHTML()).toContain('colspan="2"');expect(runCmsTableCommand(e,'splitCell')).toBe(true);expect(runCmsTableCommand(e,'deleteTable')).toBe(true);expect(e.getText()).toContain('기존 본문');expect(e.getHTML()).not.toContain('<table');
 });
 it('rejects nested tables, unsupported marks/alignment and size growth without altering the document',()=>{
  const e=create({type:'doc',content:[table(50,20)]});select(e);const before=e.getHTML();expect(cmsTableCan(e,'addRowAfter')).toBe(false);expect(runCmsTableCommand(e,'addRowAfter')).toBe(false);expect(runCmsTableCommand(e,'addColumnAfter')).toBe(false);
  e.commands.setTextSelection({from:4,to:7});e.commands.setLink({href:'https://example.test'});e.commands.setTextAlign('center');e.commands.insertTable({rows:2,cols:2});expect(e.getHTML()).toBe(before);
 });
 it('bounds Tab navigation and never auto-adds an overcapacity row',()=>{
  const e=create({type:'doc',content:[table(50,1)]});select(e,49);const before=e.getHTML();e.view.someProp('handleKeyDown',f=>f(e.view,new KeyboardEvent('keydown',{key:'Tab'})));expect(e.getHTML()).toBe(before);expect(cmsTableInfo(e.state.doc.firstChild!)?.rows).toBe(50);
 });
 it('blocks destructive shortcuts during IME and rejects unsupported/deep pasted cell HTML',()=>{
  const e=create({type:'doc',content:[table()]});const map=TableMap.get(e.state.doc.firstChild!);e.commands.setCellSelection({anchorCell:1+map.map[0]!,headCell:1+map.map[3]!});const before=e.getHTML();
  Object.defineProperty(e.view,'composing',{get:()=>true,configurable:true});e.view.someProp('handleKeyDown',f=>f(e.view,new KeyboardEvent('keydown',{key:'Delete'})));expect(e.getHTML()).toBe(before);Object.defineProperty(e.view,'composing',{get:()=>false,configurable:true});select(e);
  for(const html of ['<p><a href="https://example.test">링크</a></p>','<p style="text-align:right">정렬</p>','<table><tbody><tr><td>중첩</td></tr></tbody></table>','<p>'+ '<strong>'.repeat(33)+'깊은 텍스트'+'</strong>'.repeat(33)+'</p>']) {
    const event={clipboardData:{getData:(kind:string)=>kind==='text/html'?html:''}} as unknown as ClipboardEvent;
    expect(e.view.someProp('handlePaste',f=>f(e.view,event,Slice.empty)),html).toBe(true);expect(e.getHTML()).toBe(before);
  }
 });
 it('preserves cell plaintext spaces/tabs/newlines across serialize, reopen and serialize again',()=>{
  for(const text of ['a  b','  앞뒤 공백  ','탭\t\t구분','첫 줄\n다음 줄','  a\t b\n c  ']) {
    const e=create({type:'doc',content:[{type:'table',content:[{type:'tableRow',content:[cell(text)]}]}]});const html=e.getHTML();const reopened=create(html);
    expect(reopened.state.doc.firstChild?.firstChild?.firstChild?.firstChild?.textContent,text).toBe(text);expect(reopened.getHTML(),text).toBe(html);
  }
  const content:JSONContent={type:'doc',content:[{type:'table',content:[{type:'tableRow',content:[{type:'tableCell',attrs:{colspan:1,rowspan:1},content:[{type:'paragraph',content:[{type:'text',text:'a  \n'},{type:'hardBreak'},{type:'text',text:'\tb  '}]}]}]}]}]};
  const e=create(content),html=e.getHTML(),reopened=create(html);expect(reopened.getJSON()).toEqual(e.getJSON());expect(reopened.getHTML()).toBe(html);
 });
});
