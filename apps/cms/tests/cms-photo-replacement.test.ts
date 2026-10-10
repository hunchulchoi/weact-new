import {afterEach,describe,it,expect} from 'vitest';
import {Editor} from '@tiptap/core';
import {NodeSelection} from '@tiptap/pm/state';
import {buildExtensions} from '@/lib/editor/extensions';
import {cmsPhotoAttrsFromAsset} from '@/lib/editor/cms-photo';
import {replaceSelectedCmsPhoto} from '@/lib/editor/cms-photo-replacement';
import type {CmsMediaLibraryItem} from '@/contracts/media-library';
const owner={resource:'stories.rescue',id:'wp:10'};
function asset(id:number):CmsMediaLibraryItem{const identity={...owner,attachment:id,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64)};return {id,alt:'라이브러리 ALT',caption:'라이브러리 설명',width:640,height:480,thumbnail:{...identity,variant:'card_320'},image:{...identity,variant:'detail_960'}};}
let editor:Editor;
function setup(gallery=false){const photo={type:'cmsPhoto',attrs:{...cmsPhotoAttrsFromAsset(asset(3),owner),alt:'현재 ALT < &',caption:'현재 설명\n두 번째 줄'}};
 editor=new Editor({element:document.createElement('div'),extensions:buildExtensions(),content:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'앞 문단'}]},gallery?{type:'cmsGallery',content:[photo,{type:'cmsPhoto',attrs:cmsPhotoAttrsFromAsset(asset(4),owner)}]}:photo,{type:'paragraph',content:[{type:'text',text:'뒤 문단'}]}]}});
 let pos=0;editor.state.doc.descendants((node,at)=>{if(node.type.name==='cmsPhoto'&&node.attrs.attachment===3)pos=at;});editor.commands.setNodeSelection(pos);return {pos,node:editor.state.doc.nodeAt(pos)!};
}
afterEach(()=>editor?.destroy());
describe('canonical selected photo replacement',()=>{
 it('replaces only the selected identity and preserves ALT, caption and surrounding prose',()=>{
  const target=setup();expect(replaceSelectedCmsPhoto(editor,target,asset(5),owner)).toBe(true);
  expect(editor.state.doc.nodeAt(target.pos)?.attrs).toEqual({...cmsPhotoAttrsFromAsset(asset(5),owner),alt:'현재 ALT < &',caption:'현재 설명\n두 번째 줄'});
  expect(editor.state.doc.textContent).toContain('앞 문단');expect(editor.state.doc.textContent).toContain('뒤 문단');expect(editor.state.selection).toBeInstanceOf(NodeSelection);
 });
 it('replaces one gallery member while retaining gallery order and every other member',()=>{
  const target=setup(true),before=editor.state.doc.child(1).child(1).toJSON();expect(replaceSelectedCmsPhoto(editor,target,asset(5),owner)).toBe(true);
  const gallery=editor.state.doc.child(1);expect(gallery.type.name).toBe('cmsGallery');expect(gallery.childCount).toBe(2);expect(gallery.child(1).toJSON()).toEqual(before);
 });
 it('supports undo and redo as one ordinary canonical node transaction',()=>{
  const target=setup(),before=editor.getHTML();expect(replaceSelectedCmsPhoto(editor,target,asset(5),owner)).toBe(true);const after=editor.getHTML();
  expect(editor.commands.undo()).toBe(true);expect(editor.getHTML()).toBe(before);expect(editor.commands.redo()).toBe(true);expect(editor.getHTML()).toBe(after);
 });
 it.each(['other-owner','other-resource','bad-identity','external-source'] as const)('rejects %s without a document transaction',kind=>{
  const target=setup(),before=editor.getHTML(),next=asset(5);
  if(kind==='other-owner')next.image.id='wp:11';if(kind==='other-resource')next.image.resource='stories.press';if(kind==='bad-identity')next.thumbnail.attachment=7;
  if(kind==='external-source')next.image.sha='https://evil.example';
  expect(replaceSelectedCmsPhoto(editor,target,next,owner)).toBe(false);expect(editor.getHTML()).toBe(before);
 });
 it.each(['changed-node','moved-selection','read-only','composition','stale-position','wrong-original-owner','same-photo'] as const)('rejects %s and keeps the current body',kind=>{
  const target=setup();if(kind==='changed-node')editor.view.dispatch(editor.state.tr.setNodeMarkup(target.pos,undefined,{...target.node.attrs,caption:'나중 설명'}));
  if(kind==='moved-selection')editor.commands.setTextSelection(1);if(kind==='read-only')editor.setEditable(false);if(kind==='composition')(editor.view as unknown as {input:{composing:boolean}}).input.composing=true;
  const before=editor.getHTML();expect(replaceSelectedCmsPhoto(editor,kind==='stale-position'?{...target,pos:target.pos+1}:target,asset(kind==='same-photo'?3:5),kind==='wrong-original-owner'?{...owner,id:'wp:11'}:owner)).toBe(false);expect(editor.getHTML()).toBe(before);
 });
 it('undoes the replacement without also undoing the caption typed just beforehand',()=>{
  const original=setup();editor.view.dispatch(editor.state.tr.setNodeMarkup(original.pos,undefined,{...original.node.attrs,caption:'지금 작성한 설명'}));
  const target={pos:original.pos,node:editor.state.doc.nodeAt(original.pos)!};
  expect(replaceSelectedCmsPhoto(editor,target,asset(5),owner)).toBe(true);editor.commands.undo();
  expect(editor.state.doc.nodeAt(target.pos)?.attrs.attachment).toBe(3);expect(editor.state.doc.nodeAt(target.pos)?.attrs.caption).toBe('지금 작성한 설명');
 });
});
