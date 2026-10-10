import {afterEach,describe,expect,it,vi} from 'vitest';
import {Editor,type JSONContent} from '@tiptap/core';
import {TextSelection} from '@tiptap/pm/state';
import {TableMap} from '@tiptap/pm/tables';
import {buildExtensions} from '../src/lib/editor/extensions';
import {cmsTableCan,runCmsTableCommand,type CmsTableCommand} from '../src/lib/editor/cms-table';
const editors:Editor[]=[];
const cell=(text:string,rowspan=1):JSONContent=>({type:'tableCell',attrs:{colspan:1,rowspan},content:[{type:'paragraph',content:[{type:'text',text,marks:[{type:'bold'},{type:'italic'}]}]}]});
function create(){const element=document.createElement('div');document.body.append(element);const editor=new Editor({element,editorProps:{handleScrollToSelection:()=>true},extensions:buildExtensions(),content:{type:'doc',content:[{type:'table',content:[{type:'tableRow',content:[cell('원문\t사진',2),cell('첫 행')]},{type:'tableRow',content:[cell('둘째 행')]}]},{type:'paragraph',content:[{type:'text',text:'표 밖 원문  그대로'}]}]}});editors.push(editor);const map=TableMap.get(editor.state.doc.firstChild!);editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc,1+map.map[1]!+2)));return editor;}
function toolbar(){const button=document.createElement('button');button.textContent='표 도구';document.body.append(button);button.focus();expect(document.activeElement).toBe(button);return button;}
afterEach(()=>{editors.forEach(editor=>{if(!editor.isDestroyed)editor.destroy();});editors.length=0;document.body.replaceChildren();vi.restoreAllMocks();});
describe('CP233 table toolbar focus and interaction guards',()=>{
 it.each(['addRowAfter','addColumnAfter','toggleHeaderRow','deleteTable'] as CmsTableCommand[])('returns contenteditable focus after %s with one Undo and exact original content',command=>{
  const editor=create(),before=editor.getJSON(),originalHTML=editor.getHTML();toolbar();expect(runCmsTableCommand(editor,command)).toBe(true);expect(editor.view.hasFocus()).toBe(true);expect(document.activeElement).toBe(editor.view.dom);expect(editor.getText()).toContain('표 밖 원문  그대로');expect(editor.commands.undo()).toBe(true);expect(editor.getJSON()).toEqual(before);expect(editor.getHTML()).toBe(originalHTML);expect(editor.commands.undo()).toBe(false);
 });
 it('keeps the current table cell selection after focusing and allows keyboard text insertion there',()=>{
  const editor=create();toolbar();expect(runCmsTableCommand(editor,'addRowAfter')).toBe(true);expect(editor.view.hasFocus()).toBe(true);const selected=editor.state.selection.$from;expect(selected.parent.type.name).toBe('paragraph');expect(selected.node(1).type.name).toBe('table');expect(editor.commands.insertContent('이어서 입력')).toBe(true);expect(editor.getText()).toContain('이어서 입력');expect(editor.getText()).toContain('원문\t사진');expect(editor.getHTML()).toContain('rowspan="3"');expect(editor.getHTML()).toContain('<strong><em>');
 });
 it.each(['readonly','inert','IME'] as const)('refuses stale toolbar events in %s state without modifying or stealing focus',state=>{
  const editor=create(),before=editor.getJSON(),button=toolbar();if(state==='readonly')editor.setEditable(false);if(state==='inert')editor.view.dom.parentElement!.setAttribute('inert','');if(state==='IME')Object.defineProperty(editor.view,'composing',{get:()=>true,configurable:true});expect(cmsTableCan(editor,'addRowAfter')).toBe(false);expect(runCmsTableCommand(editor,'addRowAfter')).toBe(false);expect(editor.getJSON()).toEqual(before);expect(document.activeElement).toBe(button);
 });
 it('refuses a destroyed editor instead of accessing its detached view',()=>{
  const editor=create();editor.destroy();const button=toolbar();expect(()=>cmsTableCan(editor,'addRowAfter')).not.toThrow();expect(cmsTableCan(editor,'addRowAfter')).toBe(false);expect(()=>runCmsTableCommand(editor,'addRowAfter')).not.toThrow();expect(runCmsTableCommand(editor,'addRowAfter')).toBe(false);expect(document.activeElement).toBe(button);
 });
 it('does not steal focus when selection has left the table',()=>{
  const editor=create();editor.commands.setTextSelection(editor.state.doc.content.size-2);const before=editor.getJSON(),button=toolbar();expect(runCmsTableCommand(editor,'addRowAfter')).toBe(false);expect(editor.getJSON()).toEqual(before);expect(document.activeElement).toBe(button);
 });
 it.each(['readonly','inert'] as const)('does not refocus after a transaction listener revokes %s interaction',state=>{
  const editor=create(),button=toolbar(),focus=vi.spyOn(editor.view,'focus');editor.on('transaction',()=>{if(state==='readonly')editor.setEditable(false,false);else editor.view.dom.parentElement!.setAttribute('inert','');});expect(runCmsTableCommand(editor,'addRowAfter')).toBe(true);expect(focus).not.toHaveBeenCalled();expect(document.activeElement).toBe(button);
 });
});
