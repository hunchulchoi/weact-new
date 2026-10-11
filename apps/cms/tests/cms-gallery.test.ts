import {afterEach,describe,expect,it} from 'vitest';
import {Editor} from '@tiptap/core';
import {NodeSelection} from '@tiptap/pm/state';
import {buildExtensions} from '../src/lib/editor/extensions';
import {cmsPhotoAttrsFromAsset} from '../src/lib/editor/cms-photo';
import {cmsGalleryFromAssets,handleCmsGalleryKeyDown,moveGalleryPhoto,removeSelectedCmsPhoto} from '../src/lib/editor/cms-gallery';
import type {CmsMediaLibraryItem} from '../src/contracts/media-library';
const owner={resource:'stories.rescue',id:'wp:10'};
function asset(id:number):CmsMediaLibraryItem {const common={...owner,attachment:id,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64)};return {id,alt:'사진 '+id,caption:'설명 '+id,width:640,height:480,thumbnail:{...common,variant:'card_320'},image:{...common,variant:'detail_960'}};}
const editors:Editor[]=[];
function create(content:string|object){const e=new Editor({extensions:buildExtensions(),content});editors.push(e);return e;}
afterEach(()=>{editors.forEach(e=>e.destroy());editors.length=0;});
describe('canonical CMS gallery',()=>{
 it('serializes the exact wrapper and 2..20 identity figures, with round-trip captions/order',()=>{
  const e=create({type:'doc',content:[cmsGalleryFromAssets([asset(3),asset(4)],owner)]});const html=e.getHTML();const div=new DOMParser().parseFromString(html,'text/html').body.firstElementChild!;
  expect([...div.attributes].map(a=>[a.name,a.value])).toEqual([['data-weact-gallery','1']]);expect(div.children.length).toBe(2);expect(div.children[0]!.getAttribute('data-attachment')).toBe('3');expect(create(html).getJSON()).toEqual(e.getJSON());
  for(const items of [[asset(3)],Array.from({length:21},(_,i)=>asset(i+1))])expect(()=>cmsGalleryFromAssets(items,owner)).toThrow();
 });
 it('preserves repeated image references accepted by the canonical server gallery contract',()=>{
  const picture={type:'cmsPhoto',attrs:cmsPhotoAttrsFromAsset(asset(3),owner)};
  const e=create({type:'doc',content:[{type:'cmsGallery',content:[picture,picture]}]});
  expect(create(e.getHTML()).getJSON()).toEqual(e.getJSON());
 });
 it('rejects malformed/nested gallery markup without silently extracting its pictures',()=>{
  const wire=create({type:'doc',content:[cmsGalleryFromAssets([asset(3),asset(4)],owner)]}).getHTML();
  for(const bad of [wire.replace('data-weact-gallery="1"','data-weact-gallery="2"'),wire.replace('<div ','<div class="bad" '),wire.replace('data-attachment="3"','data-attachment="9"'),wire.replace('data-weact-gallery="1"','data-weact-gallery="1" style="color:red"'),'<div data-weact-gallery="1">'+wire+'</div>',wire.replace(/<figure[^]*?<\/figure>/,'')]) {
    const e=create(bad);expect(e.getJSON().content?.some(n=>n.type==='cmsGallery'||n.type==='cmsPhoto'||n.type==='image'),bad).toBe(false);
  }
 });
 it('moves gallery children and converts the final remaining picture to an individual atom',()=>{
  const e=create({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'기존 본문'}]},cmsGalleryFromAssets([asset(3),asset(4),asset(5)],owner)]});const pos=e.state.doc.child(0).nodeSize+2;
  e.view.dispatch(e.state.tr.setSelection(NodeSelection.create(e.state.doc,pos)));expect(moveGalleryPhoto(e,-1)).toBe(true);expect(e.state.doc.child(1).content.content.map(n=>n.attrs.attachment)).toEqual([4,3,5]);
  expect(moveGalleryPhoto(e,1)).toBe(true);expect(removeSelectedCmsPhoto(e)).toBe(true);expect(e.state.doc.child(1).content.content.map(n=>n.attrs.attachment)).toEqual([3,5]);
  const nextPos=e.state.doc.child(0).nodeSize+1;e.view.dispatch(e.state.tr.setSelection(NodeSelection.create(e.state.doc,nextPos)));expect(removeSelectedCmsPhoto(e)).toBe(true);expect(e.state.doc.child(1).type.name).toBe('cmsPhoto');expect(e.state.doc.child(1).attrs).toEqual(cmsPhotoAttrsFromAsset(asset(5),owner));expect(e.getText()).toContain('기존 본문');
  expect(removeSelectedCmsPhoto(e)).toBe(true);expect(e.getHTML()).not.toContain('data-weact-gallery');expect(e.getHTML()).not.toContain('data-weact-photo');expect(e.getText()).toContain('기존 본문');
 });
 it('prevents keyboard deletion from producing malformed single-picture gallery containers',()=>{
  const e=create({type:'doc',content:[cmsGalleryFromAssets([asset(3),asset(4)],owner)]});e.view.dispatch(e.state.tr.setSelection(NodeSelection.create(e.state.doc,1)));
  e.view.someProp('handleKeyDown',f=>f(e.view,new KeyboardEvent('keydown',{key:'Delete'})));
  expect(e.state.doc.firstChild?.type.name).toBe('cmsPhoto');expect(e.state.doc.firstChild?.attrs.attachment).toBe(4);
 });
 it('leaves gallery Backspace and Delete to the editor while IME composition is active',()=>{
  const e=create({type:'doc',content:[cmsGalleryFromAssets([asset(3),asset(4),asset(5)],owner)]});e.view.dispatch(e.state.tr.setSelection(NodeSelection.create(e.state.doc,1)));const before=e.getJSON();
  Object.defineProperty(e.view,'composing',{get:()=>true,configurable:true});
  for(const key of ['Backspace','Delete']) {
   const event=new KeyboardEvent('keydown',{key});expect(handleCmsGalleryKeyDown(e,e.view,event)).toBe(false);expect(e.getJSON()).toEqual(before);
  }
  Object.defineProperty(e.view,'composing',{get:()=>false,configurable:true});
  for(const init of [{key:'Backspace',isComposing:true},{key:'Delete',keyCode:229}]) {
   const event=new KeyboardEvent('keydown',init);expect(handleCmsGalleryKeyDown(e,e.view,event)).toBe(false);expect(e.getJSON()).toEqual(before);
  }
 });
});
