import type {Editor} from '@tiptap/core';
import type {Node as ProseMirrorNode} from '@tiptap/pm/model';
import {NodeSelection} from '@tiptap/pm/state';
import {closeHistory} from '@tiptap/pm/history';
import type {EditorDocument} from '@/contracts/cms';
import {isCmsPhotoAttrs,type CmsPhotoAttrs} from './cms-photo';

export type GalleryOrderTarget={pos:number;node:ProseMirrorNode};
export type GalleryOrderAuthority={owner:Pick<EditorDocument,'resource'|'id'|'version'>;scopeToken:unknown;enabled:boolean;canAct:()=>boolean};
export type GalleryPhotoPosition={index:number;count:number};
const RESOURCES=new Set(['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report']);
function sameAuthority(expected:GalleryOrderAuthority,current:GalleryOrderAuthority):boolean{
 return current.enabled===true && expected.enabled===true && Object.is(expected.scopeToken,current.scopeToken)
  && expected.owner.id===current.owner.id && expected.owner.resource===current.owner.resource && expected.owner.version===current.owner.version;
}
/** Local selection proof only. The caller supplies current document and interaction authority. */
export function galleryPhotoPosition(editor:Editor,target:GalleryOrderTarget,authority:GalleryOrderAuthority,current:()=>GalleryOrderAuthority):GalleryPhotoPosition|null{
 try{
  const expected={...authority,owner:{...authority.owner}};
  const selected={pos:target.pos,node:target.node};
  const fresh=current();
  if(!sameAuthority(expected,fresh) || !fresh.canAct() || !sameAuthority(expected,current())
   || editor.isDestroyed || !editor.isEditable || editor.view.composing || editor.view.dom.closest('[inert]'))return null;
  const owner=expected.owner;
  if(!RESOURCES.has(owner.resource) || !/^wp:[1-9][0-9]*$/.test(owner.id) || !Number.isSafeInteger(Number(owner.id.slice(3)))
   || !/^sha256:[a-f0-9]{64}$/.test(owner.version))return null;
  const selection=editor.state.selection;
  if(!(selection instanceof NodeSelection) || selection.from!==selected.pos || selection.node!==selected.node
   || editor.state.doc.nodeAt(selected.pos)!==selected.node || selected.node.type.name!=='cmsPhoto'
   || selection.$from.depth!==1 || selection.$from.node(0).type.name!=='doc' || selection.$from.parent.type.name!=='cmsGallery')return null;
  const gallery=selection.$from.parent;
  if(gallery.childCount<2 || gallery.childCount>20)return null;
  let valid=true;
  gallery.forEach(node=>{
   if(node.type.name!=='cmsPhoto' || !isCmsPhotoAttrs(node.attrs as CmsPhotoAttrs)){valid=false;return;}
   const params=new URLSearchParams((node.attrs.src as string).split('?')[1]);
   if(params.get('resource')!==owner.resource || params.get('id')!==owner.id)valid=false;
  });
  return valid?{index:selection.$from.index(),count:gallery.childCount}:null;
 }catch{return null;}
}
/** Adjacent swap of original nodes; one separate undo step, without upload/delete requests. */
export function moveSelectedGalleryPhoto(editor:Editor,target:GalleryOrderTarget,direction:-1|1,authority:GalleryOrderAuthority,current:()=>GalleryOrderAuthority):boolean{
 try{
  if(direction!==-1 && direction!==1)return false;
  const selected={pos:target.pos,node:target.node};
  const position=galleryPhotoPosition(editor,selected,authority,current);
  if(!position || position.index+direction<0 || position.index+direction>=position.count)return false;
  const selection=editor.state.selection as NodeSelection,neighbor=selection.$from.parent.child(position.index+direction);
  const start=direction===-1?selection.from-neighbor.nodeSize:selection.from;
  const end=direction===-1?selection.to:selection.to+neighbor.nodeSize;
  const tr=closeHistory(editor.state.tr).replaceWith(start,end,direction===-1?[selection.node,neighbor]:[neighbor,selection.node]);
  tr.setSelection(NodeSelection.create(tr.doc,direction===-1?start:start+neighbor.nodeSize));
  tr.setStoredMarks(editor.state.storedMarks);
  // Do not focus the editor: keyboard focus remains on the ordering controls.
  editor.view.dispatch(tr);
  const moved=editor.state.selection;
  if(!(moved instanceof NodeSelection) || moved.node!==selected.node || moved.from!==(direction===-1?start:start+neighbor.nodeSize))return false;
  // Isolate subsequent typing/ALT edits from this move as well as preceding edits.
  editor.view.dispatch(closeHistory(editor.state.tr));
  return true;
 }catch{return false;}
}
/** Move the selected original node to a gallery boundary in one isolated undo step. */
export function moveSelectedGalleryPhotoToBoundary(editor:Editor,target:GalleryOrderTarget,destination:'first'|'last',authority:GalleryOrderAuthority,current:()=>GalleryOrderAuthority):boolean{
 try{
  if(destination!=='first' && destination!=='last')return false;
  const selected={pos:target.pos,node:target.node};
  const position=galleryPhotoPosition(editor,selected,authority,current);
  if(!position || position.index===(destination==='first'?0:position.count-1))return false;
  const selection=editor.state.selection as NodeSelection,gallery=selection.$from.parent;
  const remaining:ProseMirrorNode[]=[];
  gallery.forEach((node,_offset,index)=>{if(index!==position.index)remaining.push(node);});
  const reordered=destination==='first'?[selected.node,...remaining]:[...remaining,selected.node];
  const start=selection.$from.start(1);
  const movedPos=destination==='first'?start:start+remaining.reduce((size,node)=>size+node.nodeSize,0);
  const tr=closeHistory(editor.state.tr).replaceWith(start,start+gallery.content.size,reordered);
  tr.setSelection(NodeSelection.create(tr.doc,movedPos));
  tr.setStoredMarks(editor.state.storedMarks);
  // Keep keyboard focus on the ordering controls, as with adjacent moves.
  editor.view.dispatch(tr);
  const moved=editor.state.selection;
  if(!(moved instanceof NodeSelection) || moved.node!==selected.node || moved.from!==movedPos)return false;
  editor.view.dispatch(closeHistory(editor.state.tr));
  return true;
 }catch{return false;}
}
