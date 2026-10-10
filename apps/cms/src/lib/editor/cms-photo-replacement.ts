import type {Editor} from '@tiptap/core';
import type {Node as ProseMirrorNode} from '@tiptap/pm/model';
import {NodeSelection} from '@tiptap/pm/state';
import {closeHistory} from '@tiptap/pm/history';
import type {CmsMediaLibraryItem} from '@/contracts/media-library';
import {cmsPhotoAttrsFromAsset,isCmsPhotoAttrs,type CmsPhotoAttrs} from './cms-photo';

export type CmsPhotoReplacementTarget={pos:number;node:ProseMirrorNode};
/** Replace one current canonical atom; never import URLs, prose or attachment metadata. */
export function replaceSelectedCmsPhoto(editor:Editor,target:CmsPhotoReplacementTarget,asset:CmsMediaLibraryItem,owner:{resource:string;id:string}):boolean{
 try{
  if(editor.isDestroyed || !editor.isEditable || editor.view.composing || editor.view.dom.closest('[inert]'))return false;
  const {selection,doc}=editor.state;
  if(!(selection instanceof NodeSelection) || selection.from!==target.pos || selection.node!==target.node
   || doc.nodeAt(target.pos)!==target.node || target.node.type.name!=='cmsPhoto'
   || (selection.$from.depth!==0 && selection.$from.parent.type.name!=='cmsGallery'))return false;
  const before=target.node.attrs as CmsPhotoAttrs;
  if(!isCmsPhotoAttrs(before))return false;
  const params=new URLSearchParams(before.src.split('?')[1]);
  if(params.get('resource')!==owner.resource || params.get('id')!==owner.id)return false;
  const next={...cmsPhotoAttrsFromAsset(asset,owner),alt:before.alt,caption:before.caption};
  if(!isCmsPhotoAttrs(next) || Object.keys(next).every(key=>next[key as keyof CmsPhotoAttrs]===before[key as keyof CmsPhotoAttrs]))return false;
  const tr=closeHistory(editor.state.tr).setNodeMarkup(target.pos,undefined,next);
  editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc,target.pos)));
  const saved=editor.state.doc.nodeAt(target.pos);
  return saved?.type.name==='cmsPhoto' && Object.keys(next).every(key=>saved.attrs[key]===next[key as keyof CmsPhotoAttrs]);
 }catch{return false;}
}
