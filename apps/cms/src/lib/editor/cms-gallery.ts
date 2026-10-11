import {Node,type Editor,type JSONContent} from '@tiptap/core';
import {NodeSelection,Plugin} from '@tiptap/pm/state';
import type {CmsMediaLibraryItem} from '@/contracts/media-library';
import {cmsPhotoAttrsFromAsset,isCmsPhotoAttrs,parseCmsPhoto,type CmsPhotoAttrs} from './cms-photo';

export function cmsGalleryFromAssets(assets:CmsMediaLibraryItem[],owner:{resource:string;id:string}):JSONContent {
  if (!Array.isArray(assets) || assets.length<2 || assets.length>20) throw new Error('갤러리는 다른 사진 2~20장을 선택해 주세요.');
  return {type:'cmsGallery',content:assets.map(asset=>({type:'cmsPhoto',attrs:cmsPhotoAttrsFromAsset(asset,owner)}))};
}
function validElement(element:HTMLElement):boolean {
  return element.attributes.length===1 && element.getAttribute('data-weact-gallery')==='1'
    && element.children.length>=2 && element.children.length<=20
    && !element.parentElement?.closest('[data-weact-gallery],li,td,th,blockquote')
    && element.childNodes.length===element.children.length
    && [...element.children].every(child=>child.tagName==='FIGURE' && parseCmsPhoto(child as HTMLElement)!==false);
}
export const CmsGallery=Node.create({
  name:'cmsGallery',group:'block',content:'cmsPhoto{2,20}',isolating:true,draggable:true,
  parseHTML(){return [
    {tag:'div[data-weact-gallery]',getAttrs:element=>validElement(element as HTMLElement)?null:false},
    {tag:'div[data-weact-gallery]',ignore:true},
  ];},
  renderHTML(){return ['div',{'data-weact-gallery':'1'},0];},
  addProseMirrorPlugins(){const editor=this.editor;return [new Plugin({
    filterTransaction(tr){
      if (!tr.docChanged) return true;
      let valid=true;
      tr.doc.descendants((node,_pos,parent)=>{
        if(node.type.name==='cmsGallery') {
          if(parent?.type.name!=='doc' || node.childCount<2 || node.childCount>20)valid=false;
          node.forEach(child=>{
            if(child.type.name!=='cmsPhoto' || !isCmsPhotoAttrs(child.attrs as CmsPhotoAttrs))valid=false;
          });
        }
      });
      return valid;
    },
    props:{handleKeyDown(view,event){return handleCmsGalleryKeyDown(editor,view,event);}},
  })];},
});
export function handleCmsGalleryKeyDown(editor:Editor,view:Editor['view'],event:KeyboardEvent):boolean {
  if(view.composing || event.isComposing || event.keyCode===229)return false;
  const selection=editor.state.selection;
  if((event.key==='Delete'||event.key==='Backspace') && selection instanceof NodeSelection && selection.node.type.name==='cmsPhoto' && selection.$from.parent.type.name==='cmsGallery')return removeSelectedCmsPhoto(editor);
  return false;
}
export function moveGalleryPhoto(editor:Editor,direction:-1|1):boolean {
  const {selection}=editor.state;
  if(!(selection instanceof NodeSelection) || selection.node.type.name!=='cmsPhoto' || selection.$from.parent.type.name!=='cmsGallery')return false;
  const index=selection.$from.index(),neighbor=selection.$from.parent.maybeChild(index+direction);
  if(!neighbor)return false;
  const start=direction===-1?selection.from-neighbor.nodeSize:selection.from;
  const end=direction===-1?selection.to:selection.to+neighbor.nodeSize;
  const tr=editor.state.tr.replaceWith(start,end,direction===-1?[selection.node,neighbor]:[neighbor,selection.node]);
  editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc,direction===-1?start:start+neighbor.nodeSize)));
  return true;
}
export function removeSelectedCmsPhoto(editor:Editor):boolean {
  const {selection}=editor.state;
  if(!(selection instanceof NodeSelection) || selection.node.type.name!=='cmsPhoto')return false;
  if(selection.$from.parent.type.name!=='cmsGallery')return editor.commands.deleteSelection();
  const parent=selection.$from.parent;
  if(parent.childCount>2){editor.view.dispatch(editor.state.tr.delete(selection.from,selection.to));return true;}
  const start=selection.$from.before(1),remaining=parent.child(selection.$from.index()===0?1:0);
  const tr=editor.state.tr.replaceWith(start,start+parent.nodeSize,remaining);
  editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc,start)));return true;
}
